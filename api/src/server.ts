import "dotenv/config";

import express, { type ErrorRequestHandler } from "express";
import cors from "cors";
import helmet from "helmet";
import { rateLimit } from "express-rate-limit";
import { clerkMiddleware } from "@clerk/express";
import { connectToMongoDB, disconnectFromMongoDB } from "./config/db.js";

import providerAuthRoutes from "./routes/provider-auth.routes.js";
import googleAdsPlatformOAuthRoutes from "./routes/google-ads-platform-oauth.routes.js";
import connectionRouter from "./routes/connection.router.js";
import campaignRouter from "./routes/campaign.routes.js";
import adsRouter from "./routes/ads.routes.js";
import assetRouter from "./routes/asset.routes.js";
import aiCreativeRouter from "./routes/ai-creative.routes.js";
import aiCampaignGenerationRouter from "./routes/ai-campaign-generation.routes.js";
import { startGenerationWorker, readGenerationWorkerConfigFromEnv, type GenerationWorker } from "./services/ai-campaign-generation-worker.service.js";
import { createAiCampaignGenerationHandlers } from "./services/ai-campaign-generation-handlers.service.js";
import audiencesRouter from "./routes/audiences.routes.js";
import overviewRouter from './routes/overview.routes.js';
import conversionsRouter from './routes/conversions.routes.js';

import userSettingsRouter from "./routes/user-settings.routes.js";
import billingRouter from "./routes/billing.routes.js";
import campaignCapabilitiesRouter from "./routes/campaign-capabilities.routes.js";
import campaignTemplatesRouter from "./routes/campaign-templates.routes.js";
import onboardingRouter from "./routes/onboarding.routes.js";
import metaAssetReadinessRoutes from "./routes/meta-asset-readiness.routes.js";
import googleAssetReadinessRoutes from "./routes/google-asset-readiness.routes.js";

// --------------------------------------------------
// Runtime configuration
//
// New optional environment variables (all documented in .env.example):
//   PORT                     API port (default 5000)
//   CORS_ORIGINS             Comma-separated browser origins allowed to call
//                            this API. Falls back to FRONTEND_URL.
//   TRUST_PROXY              Number of reverse-proxy hops in front of the API
//                            (e.g. 1 on Render/Railway/Heroku/Nginx). Needed so
//                            rate limits see the real client IP.
//   JSON_BODY_LIMIT          Max JSON / form body size (default 2mb). File
//                            uploads go through multer and are not affected.
//   RATE_LIMIT_API_PER_MIN   Per-IP requests/minute for all /api routes (300)
//   RATE_LIMIT_AUTH_PER_MIN  Per-IP requests/minute for /api/auth (30)
//   RATE_LIMIT_AI_PER_MIN    Per-IP requests/minute for /api/ai-creative (15)
// --------------------------------------------------

const IS_PRODUCTION = process.env.NODE_ENV === "production";

function readPositiveInteger(name: string, fallback: number): number {
  const parsed = Number.parseInt(String(process.env[name] ?? ""), 10);

  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

function resolveAllowedOrigins(): string[] {
  const raw = String(
    process.env.CORS_ORIGINS || process.env.FRONTEND_URL || "",
  );

  const configured = raw
    .split(",")
    .map((origin) => origin.trim().replace(/\/+$/, ""))
    .filter(Boolean);

  if (configured.length > 0) {
    return configured;
  }

  if (IS_PRODUCTION) {
    // Fail fast instead of silently allowing every origin in production.
    throw new Error(
      "Set FRONTEND_URL or CORS_ORIGINS so the API knows which browser origins may call it.",
    );
  }

  return ["http://localhost:3000"];
}

function createLimiter(envName: string, fallbackPerMinute: number) {
  return rateLimit({
    windowMs: 60_000,
    limit: readPositiveInteger(envName, fallbackPerMinute),
    standardHeaders: true,
    legacyHeaders: false,
    message: {
      success: false,
      message: "Too many requests. Please wait a moment and try again.",
    },
  });
}

const PORT = readPositiveInteger("PORT", 5000);
const JSON_BODY_LIMIT = String(process.env.JSON_BODY_LIMIT || "2mb");
const allowedOrigins = resolveAllowedOrigins();

const app = express();

app.disable("x-powered-by");

// Behind a reverse proxy, trust it so req.ip is the real client address.
// Without this, every user shares the proxy's IP and hits the same rate limit.
const trustProxyHops = readPositiveInteger("TRUST_PROXY", 0);

if (trustProxyHops > 0) {
  app.set("trust proxy", trustProxyHops);
}

// --------------------------------------------------
// Global middleware
// --------------------------------------------------

app.use(
  helmet({
    // The frontend runs on a different origin and may load media streamed from
    // this API, so allow cross-origin resource loading.
    crossOriginResourcePolicy: { policy: "cross-origin" },
  }),
);

// CORS runs before auth and rate limiting so preflight (OPTIONS) requests are
// answered cheaply and 429 responses still carry CORS headers.
// Requests without an Origin header (server-to-server calls from the Next.js
// API routes, health checks, curl) are allowed through; they still need a
// valid Clerk token for every protected route.
app.use(
  cors({
    origin(origin, callback) {
      if (!origin || allowedOrigins.includes(origin)) {
        callback(null, true);
        return;
      }

      callback(null, false);
    },
    methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    maxAge: 600,
  }),
);

// --------------------------------------------------
// Health and home routes (no auth, no rate limit)
// --------------------------------------------------

app.get("/", (_req, res) => {
  res.status(200).json({
    message: "Server is running",
  });
});

app.get("/health", (_req, res) => {
  res.status(200).json({
    status: "ok",
  });
});

// --------------------------------------------------
// Authentication and rate limiting
// --------------------------------------------------

// Clerk authentication must run before protected routers.
app.use(clerkMiddleware());

// Rate limits run before body parsing so abusive requests are rejected cheaply.
app.use("/api", createLimiter("RATE_LIMIT_API_PER_MIN", 300));
app.use("/api/auth", createLimiter("RATE_LIMIT_AUTH_PER_MIN", 30));
app.use("/api/ai-creative", createLimiter("RATE_LIMIT_AI_PER_MIN", 15));
app.use("/api/ai-campaign-generation", createLimiter("RATE_LIMIT_AI_PER_MIN", 15));

// --------------------------------------------------
// Body parsing
// --------------------------------------------------

app.use(express.json({
  limit: JSON_BODY_LIMIT,
}));
app.use(express.urlencoded({ extended: true, limit: JSON_BODY_LIMIT }));

// --------------------------------------------------
// Common application routes
// --------------------------------------------------

// User connections and advertising account selection.
app.use("/api/connections", connectionRouter);
app.use("/api/campaigns", campaignRouter);
app.use("/api/campaign-capabilities", campaignCapabilitiesRouter);
app.use("/api/campaign-templates", campaignTemplatesRouter);
app.use("/api/ads", adsRouter);
app.use("/api/assets", assetRouter);
app.use("/api/auth/google/platform", googleAdsPlatformOAuthRoutes);
app.use("/api/auth", providerAuthRoutes);
app.use("/api/auth/meta-assets", metaAssetReadinessRoutes);
app.use("/api/auth/google-assets", googleAssetReadinessRoutes);
app.use("/api/ai-creative", aiCreativeRouter);
app.use("/api/ai-campaign-generation", aiCampaignGenerationRouter);
app.use("/api/audiences", audiencesRouter);
app.use("/api/overview", overviewRouter);
app.use("/api/conversions", conversionsRouter);
app.use("/api/user-settings", userSettingsRouter);
app.use("/api/billing", billingRouter);
app.use("/api/onboarding", onboardingRouter);

// --------------------------------------------------
// 404 handler
// --------------------------------------------------

app.use((_req, res) => {
  res.status(404).json({
    message: "Route not found",
  });
});


// --------------------------------------------------
// Global error handler
// --------------------------------------------------

const errorHandler: ErrorRequestHandler = (
  error,
  _req,
  res,
  _next,
) => {
  if (res.headersSent) {
    return;
  }

  // body-parser and similar middleware attach a 4xx status for client
  // mistakes (malformed JSON, body too large). Return those as 4xx instead of
  // reporting a server error.
  const status =
    typeof error?.status === "number" &&
    error.status >= 400 &&
    error.status < 500
      ? error.status
      : 500;

  if (status === 413) {
    res.status(413).json({
      message: "Request body is too large.",
    });
    return;
  }

  if (status < 500) {
    res.status(status).json({
      message: "Invalid request.",
    });
    return;
  }

  console.error("Unhandled API error:", error);

  res.status(500).json({
    message: "Internal server error",
  });
};

app.use(errorHandler);

// --------------------------------------------------
// Server startup and shutdown
// --------------------------------------------------

async function startServer(): Promise<void> {
  let server:
    | ReturnType<typeof app.listen>
    | undefined;
  let generationWorker: GenerationWorker | undefined;

  try {
    // Connect to MongoDB through the existing Mongoose configuration.
    await connectToMongoDB();

    if (process.env.AI_CAMPAIGN_GENERATION_WORKER_ENABLED?.toLowerCase() === "false") {
      console.log("[AI Campaign Generation Worker] Disabled by configuration.");
    } else {
      generationWorker = startGenerationWorker(
        createAiCampaignGenerationHandlers(),
        readGenerationWorkerConfigFromEnv(),
      );
      console.log("[AI Campaign Generation Worker] Started on the existing MongoDB connection.");
    }

    server = app.listen(PORT, () => {
      console.log(`Server is running on http://localhost:${PORT}`);
    });

    let isShuttingDown = false;

    const shutdown = (signal: string): void => {
      if (isShuttingDown) {
        return;
      }


      isShuttingDown = true;

      console.log(`${signal} received. Shutting down API server...`);

      server?.close(async (error) => {
        try {
          if (error) {
            console.error("HTTP server shutdown error:", error);
          }

          await generationWorker?.stop();
          await disconnectFromMongoDB();

          console.log("API server shutdown completed.");

          if (error) {
            process.exitCode = 1;
          }
        } catch (shutdownError) {
          console.error(
            "Failed to close MongoDB connection:",
            shutdownError,
          );

          process.exitCode = 1;
        }
      });
    };

    process.once("SIGINT", () => shutdown("SIGINT"));
    process.once("SIGTERM", () => shutdown("SIGTERM"));

  } catch (error) {
    console.error("API startup failed:", error);

    if (server) {
      server.close();
    }

    await disconnectFromMongoDB().catch((disconnectError) => {
      console.error(
        "Failed to disconnect MongoDB after startup failure:",
        disconnectError,
      );
    });

    process.exitCode = 1;
  }
}

void startServer();