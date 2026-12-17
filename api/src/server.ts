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
// --------------------------------------------------

const IS_PRODUCTION = process.env.NODE_ENV === "production";

function readPositiveInteger(name: string, fallback: number): number {
  const parsed = Number.parseInt(String(process.env[name] ?? ""), 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

function resolveAllowedOrigins(): string[] {
  const raw = String(process.env.CORS_ORIGINS || process.env.FRONTEND_URL || "");
  const configured = raw.split(",").map((origin) => origin.trim().replace(/\/+$/, "")).filter(Boolean);
  if (configured.length > 0) return configured;
  if (IS_PRODUCTION) {
    throw new Error("Set FRONTEND_URL or CORS_ORIGINS so the API knows which browser origins may call it.");
  }
  return ["http://localhost:3000"];
}

function createLimiter(envName: string, fallbackPerMinute: number) {
  return rateLimit({
    windowMs: 60_000,
    limit: readPositiveInteger(envName, fallbackPerMinute),
    standardHeaders: true,
    legacyHeaders: false,
    message: { success: false, message: "Too many requests. Please wait a moment and try again." },
  });
}

const PORT = readPositiveInteger("PORT", 5000);
const JSON_BODY_LIMIT = String(process.env.JSON_BODY_LIMIT || "2mb");
const allowedOrigins = resolveAllowedOrigins();
const app = express();

app.disable("x-powered-by");
const trustProxyHops = readPositiveInteger("TRUST_PROXY", 0);
if (trustProxyHops > 0) app.set("trust proxy", trustProxyHops);

app.use(helmet({ crossOriginResourcePolicy: { policy: "cross-origin" } }));
app.use(cors({
  origin(origin, callback) {
    if (!origin || allowedOrigins.includes(origin)) return callback(null, true);
    return callback(null, false);
  },
  methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
  maxAge: 600,
}));

app.get("/", (_req, res) => res.status(200).json({ message: "Server is running" }));
app.get("/health", (_req, res) => res.status(200).json({ status: "ok" }));

app.use(clerkMiddleware());
app.use("/api", createLimiter("RATE_LIMIT_API_PER_MIN", 300));
app.use("/api/auth", createLimiter("RATE_LIMIT_AUTH_PER_MIN", 30));
app.use("/api/ai-creative", createLimiter("RATE_LIMIT_AI_PER_MIN", 15));
app.use("/api/ai-campaign-generation", createLimiter("RATE_LIMIT_AI_PER_MIN", 15));

app.use(express.json({ limit: JSON_BODY_LIMIT }));
app.use(express.urlencoded({ extended: true, limit: JSON_BODY_LIMIT }));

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

app.use((_req, res) => res.status(404).json({ message: "Route not found" }));

const errorHandler: ErrorRequestHandler = (error, _req, res, _next) => {
  if (res.headersSent) return;
  const status = typeof error?.status === "number" && error.status >= 400 && error.status < 500 ? error.status : 500;
  if (status === 413) return res.status(413).json({ message: "Request body is too large." });
  if (status < 500) return res.status(status).json({ message: "Invalid request." });
  console.error("Unhandled API error:", error);
  return res.status(500).json({ message: "Internal server error" });
};

app.use(errorHandler);

async function startServer(): Promise<void> {
  let server: ReturnType<typeof app.listen> | undefined;
  try {
    await connectToMongoDB();
    server = app.listen(PORT, () => console.log(`Server is running on http://localhost:${PORT}`));
    let isShuttingDown = false;
    const shutdown = (signal: string): void => {
      if (isShuttingDown) return;
      isShuttingDown = true;
      console.log(`${signal} received. Shutting down API server...`);
      server?.close(async (error) => {
        try {
          if (error) console.error("HTTP server shutdown error:", error);
          await disconnectFromMongoDB();
          console.log("API server shutdown completed.");
          if (error) process.exitCode = 1;
        } catch (shutdownError) {
          console.error("Failed to close MongoDB connection:", shutdownError);
          process.exitCode = 1;
        }
      });
    };
    process.once("SIGINT", () => shutdown("SIGINT"));
    process.once("SIGTERM", () => shutdown("SIGTERM"));
  } catch (error) {
    console.error("API startup failed:", error);
    if (server) server.close();
    await disconnectFromMongoDB().catch((disconnectError) => {
      console.error("Failed to disconnect MongoDB after startup failure:", disconnectError);
    });
    process.exitCode = 1;
  }
}
void startServer();
