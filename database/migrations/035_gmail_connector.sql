-- Migration: Gmail Connector Catalog Seed. Apply after 034. Idempotent.
--
-- Per D-02 the real OAuth2 connect/refresh lives in the generic `connectors` domain,
-- not a dedicated `gmail.*` domain, so this migration is pure catalog seed data — no new
-- columns/tables (schema from 033 already supports `auth_type='oauth2'`/`demo_only=false`).

INSERT INTO connector_definitions (id, name, description, auth_type, declared_action_kinds, demo_only)
VALUES ('gmail', 'Gmail', 'Google Gmail — OAuth2 connector lifecycle proof (no email sync/CRM feature this phase).', 'oauth2', '{}', FALSE)
ON CONFLICT (id) DO NOTHING;
