import { Router, type Request, type Response } from "express";
import { getAuth } from "@clerk/express";
import {
  AiCampaignSetupValidationError,
} from "../ai-campaign-setup/ai-campaign-setup.validation.js";
import {
  GenerationJobConflictError,
  GenerationJobNotFoundError,
  getGenerationJobForOwner,
  parseStartGenerationJobInput,
  startOrResumeGenerationJob,
} from "../services/ai-campaign-generation-job.service.js";

const router = Router();

router.post("/jobs", async (req: Request, res: Response) => {
  const { userId } = getAuth(req);
  if (!userId) {
    return res.status(401).json({ success: false, message: "Authentication required." });
  }

  try {
    const input = parseStartGenerationJobInput(req.body);
    const result = await startOrResumeGenerationJob(userId, input);
    res.setHeader("Cache-Control", "private, no-store");
    return res.status(result.reused ? 200 : 202).json({
      success: true,
      reused: result.reused,
      job: result.job,
      notice: "Generation is queued. No provider campaign or ad has been created, published or activated.",
    });
  } catch (error) {
    if (error instanceof AiCampaignSetupValidationError) {
      return res.status(400).json({
        success: false,
        message: error.message,
        issues: error.issues,
      });
    }
    if (error instanceof GenerationJobConflictError) {
      return res.status(409).json({ success: false, message: error.message });
    }
    console.error("[AI Campaign Generation] Unable to start job:", error);
    return res.status(500).json({ success: false, message: "Unable to start campaign generation right now." });
  }
});

router.get("/jobs/:jobId", async (req: Request, res: Response) => {
  const { userId } = getAuth(req);
  if (!userId) {
    return res.status(401).json({ success: false, message: "Authentication required." });
  }

  try {
    const job = await getGenerationJobForOwner(userId, req.params.jobId);
    res.setHeader("Cache-Control", "private, no-store");
    return res.status(200).json({ success: true, job });
  } catch (error) {
    if (error instanceof GenerationJobNotFoundError) {
      return res.status(404).json({ success: false, message: error.message });
    }
    console.error("[AI Campaign Generation] Unable to retrieve job:", error);
    return res.status(500).json({ success: false, message: "Unable to retrieve campaign generation right now." });
  }
});

export default router;
