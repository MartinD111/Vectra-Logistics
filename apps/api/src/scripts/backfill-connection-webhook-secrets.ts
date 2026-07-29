import crypto from 'crypto';
import { db } from '../core/db';
import { decryptSecret, encryptSecret } from '../core/crypto/secretBox';

// One-time, idempotent D-08 backfill: every pre-existing Samsara/Geotab
// `connections` row gets a fresh, per-connection `webhook_secret` merged
// into its decrypted `credentials_json`, closing the cross-tenant webhook
// gap for connections that already existed before this phase's webhook
// verification (Plan 41-06) shipped — not deferred until each company
// happens to reconnect.
//
// Safe to re-run: rows that already have a truthy `webhook_secret` are
// skipped, never overwritten.
//
// Never logs the generated plaintext secret, the decrypted credentials
// object, or the raw encrypted envelope — only row ids and short status
// words, matching migrate.ts's ".message-only, never the raw object"
// logging convention.

interface ConnectionRow {
  id: string;
  credentials_json: string;
}

async function main() {
  try {
    const { rows } = await db.query<ConnectionRow>(
      `SELECT id, credentials_json FROM connections
       WHERE connector_id IN ('samsara', 'geotab') AND credentials_json IS NOT NULL`,
    );

    let backfilledCount = 0;
    let skipCount = 0;
    let failedCount = 0;

    for (const row of rows) {
      try {
        const parsed = JSON.parse(decryptSecret(row.credentials_json)) as { webhook_secret?: string };

        if (parsed.webhook_secret) {
          console.log(`skip ${row.id}: already has webhook_secret`);
          skipCount++;
          continue;
        }

        const generated = crypto.randomBytes(32).toString('hex');
        const merged = { ...parsed, webhook_secret: generated };
        const reencrypted = encryptSecret(JSON.stringify(merged), 'default', 1);

        await db.query(
          `UPDATE connections SET credentials_json = $1, updated_at = NOW() WHERE id = $2`,
          [reencrypted, row.id],
        );

        console.log(`backfilled ${row.id}`);
        backfilledCount++;
      } catch (err) {
        console.error(`failed ${row.id}: ${(err as Error).message}`);
        failedCount++;
      }
    }

    console.log(`Done. backfilled=${backfilledCount} skip=${skipCount} failed=${failedCount}`);

    await db.end();
    process.exit(0);
  } catch (err) {
    console.error(`FATAL: ${(err as Error).message}`);
    process.exit(1);
  }
}

main();
