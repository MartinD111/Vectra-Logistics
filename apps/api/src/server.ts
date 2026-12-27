import express from "express";
import http from "http";
import cors from "cors";
import { Server } from "socket.io";
import fs from "fs";
import path from "path";
import dotenv from "dotenv";
import { db } from "./core/db";
import { redisClient } from "./core/db/redis";
import shipmentRoutes from "./routes/shipmentRoutes";
import capacityRoutes from "./routes/capacityRoutes";
import authRoutes from "./routes/authRoutes";
import profileRoutes from "./routes/profileRoutes";
import domainRouter from "./domains/index";
import { errorHandler } from "./core/errors/errorHandler";
import documentsRoutes from "./routes/documentsRoutes";
import { startMatchingWorker } from "./workers/matchingJob";
import { startEmailWorker, scheduleEmailSync } from "./workers/email.worker";
import { startEventOutboxWorker, scheduleEventOutboxDispatch } from "./workers/eventOutbox.worker";
import { startConnectorHealthCheckWorker, scheduleConnectorHealthCheckDispatch } from "./workers/connectorHealthCheck.worker";
import { startTenderingTimeoutWorker } from "./workers/tenderingTimeout.worker";
import { startProcessAutomationWorker, scheduleProcessAutomation } from "./workers/processAutomation.worker";
import gatePublicRoutes from "./domains/yard/gate.public.routes";
import podPublicRoutes from "./domains/pod/pod.public.routes";
import ratingsRoutes from "./routes/ratingsRoutes";
import companyRoutes from "./routes/companyRoutes";
import { configureSocket } from "./core/realtime/socket";
import { validateSecretsOrExit, validateDeploymentModeOrExit } from "./core/config/secrets";
import { getVersion } from "./core/config/version";
import { getAllowedOrigins } from "./core/config/cors";
import { checkDependencyHealth } from "./core/health/health.service";

dotenv.config();

const app = express();

// Trust proxy hops (HRD-02 follow-up). Required whenever the API sits behind
// a reverse proxy (see docs/DEPLOYMENT.md "Recommended posture") — without
// this, express-rate-limit throws ERR_ERL_UNEXPECTED_X_FORWARDED_FOR on every
// request carrying an X-Forwarded-For header, and req.ip resolves to the
// proxy's own address instead of the real client. Defaults to 0 (no proxy
// trusted) so a misconfigured deployment fails closed rather than trusting
// an arbitrary number of forwarded-for hops.
const trustProxyHops = Number.parseInt(process.env.TRUST_PROXY_HOPS ?? "0", 10);
if (Number.isFinite(trustProxyHops) && trustProxyHops > 0) {
  app.set("trust proxy", trustProxyHops);
}

const server = http.createServer(app);
const allowedOrigins = getAllowedOrigins();
const io = new Server(server, {
  cors: {
    origin: allowedOrigins,
    methods: ["GET", "POST"],
  },
});

app.use(
  cors({
    origin: (origin, callback) => {
      if (!origin || allowedOrigins.includes(origin)) {
        callback(null, true);
      } else {
        callback(new Error("Not allowed by CORS"));
      }
    },
  }),
);
// Capture the raw request body during express.json()'s own parsing pass via
// its standard `verify` hook (the same pattern Stripe/GitHub-style webhook
// verifiers use). This runs globally, ahead of route dispatch, for every
// request under /api/v1 — cheap, and it does not change req.body's parsed
// JSON shape or express.json()'s behavior for any other route. Samsara's
// webhook HMAC verification (webhook.controller.ts) reads req.rawBody set
// here. This replaces the previous route-local `captureRawBody` middleware
// in integrations.routes.ts, which attached req.on('data')/req.on('end')
// listeners *after* this same global parser had already fully consumed the
// stream — those listeners could never fire, so the webhook route hung
// forever on real HTTP traffic (CR-01, 41-VERIFICATION.md).
// Only execution snapshots accept larger bodies; other ingress keeps its existing limit.
app.use('/api/v1/projects/programs/:programId/snapshots', express.json({ limit: '12mb' }));
app.use('/api/v1/workflows/:id/runs/:runId/program/complete', express.json({ limit: '12mb' }));
app.use('/api/v1/processes', express.json({ limit: '1mb' }));

app.use(
  express.json({
    verify: (req, _res, buf) => {
      (req as typeof req & { rawBody?: Buffer }).rawBody = Buffer.from(buf);
    },
  }),
);

// Domain routes (DDD) — new canonical URLs
// app.use('/api/v1/intake', intakeRoutes) via domainRouter
app.use("/api/v1", domainRouter);

// Legacy aliases — kept for zero-downtime; remove after frontend migrates
app.use("/api/fleet", domainRouter);

// Legacy monolithic routes (migrate domain-by-domain; remove when done)
app.use("/api/auth", authRoutes);
app.use("/api/profile", profileRoutes);
app.use("/api/documents", documentsRoutes);
app.use("/api/shipments", shipmentRoutes);
app.use("/api/capacity", capacityRoutes);
app.use("/api/webhooks", gatePublicRoutes); // public, gate-JWT-scoped ANPR/OCR camera reads
app.use("/api/pod", podPublicRoutes); // public, token-scoped driver POD uploads
app.use("/api/ratings", ratingsRoutes);
app.use("/api/companies", companyRoutes);
fs.mkdirSync(path.resolve(process.cwd(), "uploads"), { recursive: true });
app.use("/uploads/private-cmr", (_req, res) => res.status(403).json({ error: "Forbidden" }));
app.use(
  "/uploads",
  (req, res, next) => {
    let decodedPath = req.path;
    try {
      decodedPath = decodeURIComponent(req.path);
    } catch {
      return res.status(400).json({ error: "Bad Request" });
    }
    const normalized = path.posix.normalize(decodedPath.replace(/\\/g, "/")).toLowerCase();
    if (normalized === "/private-cmr" || normalized.startsWith("/private-cmr/")) {
      return res.status(403).json({ error: "Forbidden" });
    }
    next();
  },
  express.static("uploads"),
);

// Health check — live per-request Postgres/Redis reachability probe (HRD-03,
// D-01/D-02/D-03). No caching: every request re-checks both dependencies.
app.get("/health", async (req, res) => {
  const dependencies = await checkDependencyHealth({
    queryPostgres: () => db.query("SELECT 1"),
    pingRedis: () => redisClient.ping(),
  });
  const allOk = dependencies.postgres === "ok" && dependencies.redis === "ok";
  res.status(allOk ? 200 : 503).json({
    status: allOk ? "OK" : "unhealthy",
    message: "VECTRA backend running",
    version: getVersion(),
    dependencies,
  });
});

// Global error handler — must be last
app.use(errorHandler);

// WebSocket: auth + room management. The bus module exposes emitToUser/emitToRoom
// to services so they can publish without importing the Server directly.
configureSocket(io);

const PORT = process.env.PORT || 8080;

async function bootstrap() {
  try {
    // Fail fast on missing/default secrets before any DB/Redis I/O (SEC-01/SEC-02)
    validateSecretsOrExit();

    // Fail fast on missing/invalid DEPLOYMENT_MODE before any DB/Redis I/O (DEP-02)
    validateDeploymentModeOrExit();

    // Connect to database
    await db.query("SELECT 1");
    console.log("PostgreSQL connected");

    // Connect to Redis
    await redisClient.connect();
    console.log("Redis connected");

    // Start background worker
    startMatchingWorker();
    startEmailWorker();
    startEventOutboxWorker();
    await scheduleEmailSync();
    await scheduleEventOutboxDispatch();
    startConnectorHealthCheckWorker();
    await scheduleConnectorHealthCheckDispatch();
    startTenderingTimeoutWorker();
    startProcessAutomationWorker();
    void scheduleProcessAutomation().catch(() => {
      console.error('[ProcessAutomation] Queue scheduling unavailable; SQL sweep remains enabled.');
    });

    server.listen(PORT, () => {
      console.log(`Backend server running on port ${PORT}`);
    });
  } catch (err) {
    console.error("Failed to start server:", err);
    process.exit(1);
  }
}

if (require.main === module) {
  bootstrap();
}

export { app };
