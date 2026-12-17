"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Alert,
  Box,
  Button,
  CircularProgress,
  Stack,
  Typography,
} from "@mui/material";
import {
  getAiCampaignGenerationJob,
  retryAiCampaignGenerationJob,
  startOrResumeAiCampaignGeneration,
  type AiCampaignGenerationJobResponse,
  type StartAiCampaignGenerationInput,
} from "@/lib/ai-campaign-generation-api";
import {
  templateHandoffKey,
  type CampaignStart,
} from "@/features/campaign-template-picker/campaign-template-handoff";

type Provider = "googleAds" | "metaAds";

interface Props {
  start: Exclude<CampaignStart, { kind: "invalid" }>;
  ownerUserId: string;
  getToken: () => Promise<string | null>;
  selectedProviders: Provider[];
  businessName: string;
  websiteUrl: string;
  industry: string;
  businessDescription: string;
  onApplyGeneratedOutputs?: (
    job: NonNullable<AiCampaignGenerationJobResponse["job"]>,
  ) => Promise<{ applied: string[]; skipped: string[]; assetCount: number }>;
  onReady: () => void;
}

function toGoal(value: string | null): StartAiCampaignGenerationInput["intake"]["primaryGoal"] {
  switch (value?.toUpperCase()) {
    case "LEADS": return "LEADS";
    case "WEBSITE_TRAFFIC": return "WEBSITE_TRAFFIC";
    case "AWARENESS": return "AWARENESS";
    case "ENGAGEMENT": return "ENGAGEMENT";
    case "APP_PROMOTION":
    case "APP_INSTALLS": return "APP_INSTALLS";
    default: return "SALES";
  }
}

function isTerminal(status?: string): boolean {
  return status === "completed" || status === "failed" ||
    status === "cancelled" || status === "partially_completed";
}

function getProgressMessage(job?: NonNullable<AiCampaignGenerationJobResponse["job"]>): string {
  if (!job) return "Preparing your campaign workspace";
  if (job.status === "preparing_context") return "Researching your business and building campaign strategy";
  if (job.status === "generating") {
    const runningTask = Object.entries(job.tasks ?? {}).find(([, task]) => task.status === "running")?.[0];
    if (runningTask === "logo") return "Creating your shared brand logo";
    if (runningTask === "googleAds") return "Writing Google Ads campaign drafts";
    if (runningTask === "metaAds") return "Writing Meta Ads campaign drafts";
    return "Generating campaign copy and creative drafts";
  }
  if (job.status === "completed" || job.status === "partially_completed") {
    return "Saving your generated drafts into the campaign builder";
  }
  return "Researching your business and creating campaign drafts";
}

export default function AiCampaignGenerationPanel({
  start,
  ownerUserId,
  getToken,
  selectedProviders,
  businessName,
  websiteUrl,
  industry,
  businessDescription,
  onApplyGeneratedOutputs,
  onReady,
}: Props) {
  const personalization = start.kind === "restored" ? start.personalization : null;
  const campaign = personalization?.campaign;
  const templateHandoffId = start.params.get("templateHandoffId");
  const draftId = useMemo(
    () => "campaign-builder:" + (templateHandoffId ?? start.params.get("draftId") ?? start.params.get("templateId") ?? "manual"),
    [start.params, templateHandoffId],
  );
  const handoffStorageKey = useMemo(
    () => templateHandoffId ? templateHandoffKey(templateHandoffId) : undefined,
    [templateHandoffId],
  );
  const selectedProviderKey = selectedProviders.join(",");
  const input = useMemo<StartAiCampaignGenerationInput>(() => ({
    draftId,
    templateId: start.params.get("templateId") || "manual",
    templateVersion: start.kind === "restored"
      ? start.templateVersion || start.marketingPlaybook?.version || "1.0.0"
      : start.params.get("templateVersion") || "1.0.0",
    intake: {
      businessName: businessName.trim(),
      websiteUrl: websiteUrl.trim() || null,
      industry: industry.trim() || "Not sure",
      primaryGoal: toGoal(start.params.get("objective")),
      selectedProviders,
    },
    campaignContext: {
      ...(campaign?.businessNameOverride ? { businessNameOverride: campaign.businessNameOverride } : {}),
      ...(businessDescription.trim() ? { businessContext: businessDescription.trim() } : {}),
      ...(campaign?.locationOverride?.trim() ? { locationOverride: campaign.locationOverride.trim() } : {}),
      ...(campaign?.productOrService?.trim() ? { productOrService: campaign.productOrService.trim() } : {}),
      ...(campaign?.targetCustomer?.trim() ? { targetCustomer: campaign.targetCustomer.trim() } : {}),
      ...(campaign?.differentiator?.trim() ? { differentiator: campaign.differentiator.trim() } : {}),
      ...(campaign?.workflow?.trim() ? { workflow: campaign.workflow.trim() } : {}),
      ...(campaign?.offer?.trim() ? { offer: campaign.offer.trim() } : {}),
    },
    ...(handoffStorageKey ? { handoffStorageKey } : {}),
  }), [
    draftId, start, businessName, websiteUrl, industry, selectedProviderKey,
    selectedProviders, campaign, businessDescription, handoffStorageKey,
  ]);

  const [response, setResponse] = useState<AiCampaignGenerationJobResponse | null>(null);
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState("");
  const [applyFailed, setApplyFailed] = useState(false);
  const startRequestRef = useRef<{ key: string; promise: Promise<AiCampaignGenerationJobResponse> } | null>(null);
  const automaticRetryPromiseRef = useRef<{ jobId: string; promise: Promise<AiCampaignGenerationJobResponse> } | null>(null);
  const automaticallyRetriedJobIdRef = useRef("");
  const appliedJobIdRef = useRef("");
  const applyOutputsPromiseRef = useRef<{ jobId: string; promise: Promise<void> } | null>(null);
  const applyCallbackRef = useRef(onApplyGeneratedOutputs);
  const readyCallbackRef = useRef(onReady);

  useEffect(() => {
    applyCallbackRef.current = onApplyGeneratedOutputs;
    readyCallbackRef.current = onReady;
  }, [onApplyGeneratedOutputs, onReady]);

  const updateFromResponse = useCallback((next: AiCampaignGenerationJobResponse) => {
    setResponse(next);
  }, []);

  // Start immediately on entry. The stored idempotency key makes this safe
  // across reloads and React Strict Mode effect replay.
  useEffect(() => {
    let active = true;
    const requestKey = JSON.stringify({
      ownerUserId,
      draftId: input.draftId,
      templateId: input.templateId,
      templateVersion: input.templateVersion,
      intake: input.intake,
      campaignContext: input.campaignContext,
    });

    if (!startRequestRef.current || startRequestRef.current.key !== requestKey) {
      startRequestRef.current = {
        key: requestKey,
        promise: (async () => {
          const token = await getToken();
          if (!token) throw new Error("Your sign-in session has expired. Sign in again to prepare this campaign.");
          if (start.kind === "restored" && start.generationSessionId) {
            return getAiCampaignGenerationJob(token, start.generationSessionId);
          }
          return startOrResumeAiCampaignGeneration(ownerUserId, token, input);
        })(),
      };
    }

    setBusy(true);
    setError("");
    startRequestRef.current.promise
      .then((next) => {
        if (!active) return;
        updateFromResponse(next);
        setBusy(false);
      })
      .catch((cause: unknown) => {
        if (!active) return;
        setError(cause instanceof Error ? cause.message : "Campaign preparation could not be started.");
        setBusy(false);
      });

    return () => { active = false; };
  }, [ownerUserId, draftId, input, start, getToken, updateFromResponse]);

  const job = response?.job;
  const jobId = job?.generationSessionId ?? job?._id ?? "";
  const jobStatus = job?.status;

  // Poll the server-owned job until every generation branch reaches a terminal state.
  useEffect(() => {
    if (!jobId || isTerminal(jobStatus)) return;
    let active = true;
    let timer: ReturnType<typeof setTimeout> | undefined;

    const poll = async () => {
      try {
        const token = await getToken();
        if (!token || !active) return;
        const next = await getAiCampaignGenerationJob(token, jobId);
        if (!active) return;
        updateFromResponse(next);
        if (!isTerminal(next.job?.status)) timer = setTimeout(poll, 2000);
      } catch {
        if (active) timer = setTimeout(poll, 5000);
      }
    };

    timer = setTimeout(poll, 1500);
    return () => {
      active = false;
      if (timer) clearTimeout(timer);
    };
  }, [jobId, jobStatus, getToken, updateFromResponse]);

  // Recover once automatically from a failed queue attempt. A per-session
  // marker prevents repeated page visits from retrying a permanently failing job forever.
  useEffect(() => {
    if (!jobId || jobStatus !== "failed" || typeof window === "undefined") return;
    let active = true;

    const attachRetryResult = (promise: Promise<AiCampaignGenerationJobResponse>) => {
      setBusy(true);
      setError("");
      promise
        .then((next) => {
          automaticallyRetriedJobIdRef.current = jobId;
          if (automaticRetryPromiseRef.current?.jobId === jobId) automaticRetryPromiseRef.current = null;
          if (active) {
            updateFromResponse(next);
            setBusy(false);
          }
        })
        .catch((cause: unknown) => {
          automaticallyRetriedJobIdRef.current = jobId;
          if (automaticRetryPromiseRef.current?.jobId === jobId) automaticRetryPromiseRef.current = null;
          if (active) {
            setError(cause instanceof Error ? cause.message : "The automatic generation retry could not be started.");
            setBusy(false);
          }
        });
    };

    // React Strict Mode replays effects. Reattach to the in-flight request
    // rather than starting a duplicate or treating the first setup as a failure.
    if (automaticRetryPromiseRef.current?.jobId === jobId) {
      attachRetryResult(automaticRetryPromiseRef.current.promise);
      return () => { active = false; };
    }

    const marker = "adsyntra:ai-campaign-generation:auto-retry:" + jobId;
    let alreadyRetried = automaticallyRetriedJobIdRef.current === jobId;
    try {
      alreadyRetried = alreadyRetried || window.sessionStorage.getItem(marker) === "1";
    } catch {
      alreadyRetried = true;
    }
    if (alreadyRetried) {
      setError("Campaign generation could not finish. Retry the failed generation tasks to continue.");
      return () => { active = false; };
    }

    try {
      window.sessionStorage.setItem(marker, "1");
    } catch {
      // The in-memory job ID guard still limits this automatic retry to once.
    }

    const promise = (async () => {
      const token = await getToken();
      if (!token) throw new Error("Your sign-in session has expired. Sign in again to retry generation.");
      return retryAiCampaignGenerationJob(token, jobId);
    })();
    automaticRetryPromiseRef.current = { jobId, promise };
    attachRetryResult(promise);

    return () => { active = false; };
  }, [jobId, jobStatus, getToken, updateFromResponse]);

  // Generated copy and assets are imported before the normal builder becomes visible.
  useEffect(() => {
    if (!jobId || !job || (jobStatus !== "completed" && jobStatus !== "partially_completed")) return;
    let active = true;
    const attachApplyResult = (promise: Promise<void>) => {
      promise
        .then(() => {
          if (active) readyCallbackRef.current();
        })
        .catch((cause: unknown) => {
          appliedJobIdRef.current = "";
          applyOutputsPromiseRef.current = null;
          if (active) {
            setApplyFailed(true);
            setError(cause instanceof Error ? cause.message : "Generated drafts could not be added to the campaign builder.");
            setBusy(false);
          }
        });
    };

    // Reattach to the same import promise during Strict Mode effect replay.
    if (applyOutputsPromiseRef.current?.jobId === jobId) {
      attachApplyResult(applyOutputsPromiseRef.current.promise);
      return () => { active = false; };
    }
    if (appliedJobIdRef.current === jobId) return;
    appliedJobIdRef.current = jobId;

    const promise = (async () => {
      await applyCallbackRef.current?.(job);
    })();
    applyOutputsPromiseRef.current = { jobId, promise };
    setBusy(true);
    setError("");
    setApplyFailed(false);
    attachApplyResult(promise);

    return () => { active = false; };
  }, [jobId, jobStatus, job]);

  useEffect(() => {
    if (jobStatus === "cancelled") {
      setError("Campaign generation was cancelled. Retry to prepare a new set of drafts.");
      setBusy(false);
    }
  }, [jobStatus]);

  const retry = async () => {
    setBusy(true);
    setError("");
    try {
      const token = await getToken();
      if (!token) throw new Error("Your sign-in session has expired. Sign in again to retry.");
      if (applyFailed && job) {
        await applyCallbackRef.current?.(job);
        readyCallbackRef.current();
        return;
      }
      const next = jobId
        ? await retryAiCampaignGenerationJob(token, jobId)
        : await startOrResumeAiCampaignGeneration(ownerUserId, token, input);
      updateFromResponse(next);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Campaign generation could not be retried.");
      setBusy(false);
    }
  };

  return (
    <Box
      sx={{
        minHeight: "calc(100dvh - 104px)",
        width: "100%",
        display: "grid",
        placeItems: "center",
        px: 3,
        py: 6,
        bgcolor: "background.paper",
      }}
    >
      <Stack spacing={2.5} alignItems="center" sx={{ width: "100%", maxWidth: 460, textAlign: "center" }}>
        {error ? (
          <>
            <Typography variant="h5" sx={{ fontWeight: 750 }}>We couldn&apos;t finish preparing your campaign</Typography>
            <Alert severity="error" sx={{ width: "100%", textAlign: "left" }}>{error}</Alert>
            <Button variant="contained" onClick={() => void retry()} disabled={busy}>
              {busy ? <CircularProgress size={18} sx={{ mr: 1 }} /> : null}
              Retry generation
            </Button>
          </>
        ) : (
          <>
            <CircularProgress size={42} thickness={4} />
            <Box>
              <Typography variant="h5" sx={{ fontWeight: 750 }}>Preparing your campaign</Typography>
              <Typography color="text.secondary" sx={{ mt: 1, fontSize: 14, lineHeight: 1.7 }}>
                {getProgressMessage(job)}
              </Typography>
            </Box>
            <Typography variant="caption" color="text.secondary">
              Your campaign and creative outputs stay in draft. Nothing is published or activated.
            </Typography>
          </>
        )}
      </Stack>
    </Box>
  );
}
