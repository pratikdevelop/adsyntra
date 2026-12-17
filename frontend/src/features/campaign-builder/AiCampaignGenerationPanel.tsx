"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Alert,
  Box,
  Button,
  Chip,
  CircularProgress,
  Divider,
  Paper,
  Stack,
  TextField,
  Typography,
} from "@mui/material";
import {
  getAiCampaignGenerationJob,
  refreshAiCampaignGenerationContext,
  startOrResumeAiCampaignGeneration,
  type AiCampaignGenerationJobResponse,
  type StartAiCampaignGenerationInput,
} from "@/lib/ai-campaign-generation-api";
import { templateHandoffKey, type CampaignStart } from "@/features/campaign-template-picker/campaign-template-handoff";
import AiCampaignGenerationContextReview, {
  type AiCampaignGenerationContextReviewSnapshot,
  type AiCampaignGenerationResearchReview,
} from "./AiCampaignGenerationContextReview";

type Provider = "googleAds" | "metaAds";

interface Props {
  start: Extract<CampaignStart, { kind: "restored" }>;
  ownerUserId: string;
  getToken: () => Promise<string | null>;
  selectedProviders: Provider[];
  businessName: string;
  websiteUrl: string;
  businessDescription: string;
  onApplyGeneratedOutputs?: (job: NonNullable<AiCampaignGenerationJobResponse["job"]>) => Promise<{
    applied: string[];
    skipped: string[];
    assetCount: number;
  }>;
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

function terminal(status?: string): boolean {
  return status === "completed" || status === "failed" ||
    status === "cancelled" || status === "partially_completed";
}

function responseReview(response: AiCampaignGenerationJobResponse): {
  snapshot: AiCampaignGenerationContextReviewSnapshot;
  research: AiCampaignGenerationResearchReview;
} {
  const context = response.job?.normalizedContext;
  const rawSnapshot = context?.contextSnapshot;
  return {
    snapshot: {
      ...(rawSnapshot ?? {}),
      warnings: rawSnapshot?.warnings ?? [],
    },
    research: {
      status: context?.research?.status as AiCampaignGenerationResearchReview["status"],
      limitations: context?.research?.limitations ?? [],
      conflicts: context?.blueprint?.research?.conflicts ?? [],
    },
  };
}

export default function AiCampaignGenerationPanel({
  start,
  ownerUserId,
  getToken,
  selectedProviders,
  businessName,
  websiteUrl,
  businessDescription,
  onApplyGeneratedOutputs,
}: Props) {
  const personalization = start.personalization;
  const [productOrService, setProductOrService] = useState(personalization?.campaign?.productOrService ?? "");
  const [targetCustomer, setTargetCustomer] = useState(personalization?.campaign?.targetCustomer ?? "");
  const [locationOverride, setLocationOverride] = useState(personalization?.campaign?.locationOverride ?? "");
  const [offer, setOffer] = useState(personalization?.campaign?.offer ?? "");
  const [industry, setIndustry] = useState(start.params.get("industry") ?? personalization?.profile?.industry ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [response, setResponse] = useState<AiCampaignGenerationJobResponse | null>(null);
  const [sessionId, setSessionId] = useState(start.generationSessionId ?? "");
  const [lastUpdatedAt, setLastUpdatedAt] = useState<string | null>(null);
  const [applyingOutputs, setApplyingOutputs] = useState(false);
  const [applyError, setApplyError] = useState("");
  const [applyResult, setApplyResult] = useState<{
    applied: string[];
    skipped: string[];
    assetCount: number;
  } | null>(null);

  const handoffStorageKey = useMemo(() => {
    const id = start.params.get("templateHandoffId");
    return id ? templateHandoffKey(id) : undefined;
  }, [start.params]);

  const input = useMemo<StartAiCampaignGenerationInput>(() => ({
    draftId: `campaign-builder:${start.params.get("templateHandoffId") ?? start.params.get("templateId") ?? "template"}`,
    templateId: start.params.get("templateId") ?? "",
    templateVersion: start.templateVersion || start.marketingPlaybook?.version || "1.0.0",
    intake: {
      businessName: businessName.trim(),
      websiteUrl: websiteUrl.trim() || null,
      industry: industry.trim(),
      primaryGoal: toGoal(start.params.get("objective")),
      selectedProviders,
    },
    campaignContext: {
      ...(personalization?.campaign?.businessNameOverride ? { businessNameOverride: personalization.campaign.businessNameOverride } : {}),
      ...(businessDescription.trim() ? { businessContext: businessDescription.trim() } : {}),
      ...(locationOverride.trim() ? { locationOverride: locationOverride.trim() } : {}),
      ...(productOrService.trim() ? { productOrService: productOrService.trim() } : {}),
      ...(targetCustomer.trim() ? { targetCustomer: targetCustomer.trim() } : {}),
      ...(personalization?.campaign?.differentiator ? { differentiator: personalization.campaign.differentiator } : {}),
      ...(personalization?.campaign?.workflow ? { workflow: personalization.campaign.workflow } : {}),
      ...(offer.trim() ? { offer: offer.trim() } : {}),
    },
    ...(handoffStorageKey ? { handoffStorageKey } : {}),
  }), [
    start, businessName, websiteUrl, industry, selectedProviders, personalization,
    businessDescription, locationOverride, productOrService, targetCustomer, offer, handoffStorageKey,
  ]);

  const updateFromResponse = useCallback((next: AiCampaignGenerationJobResponse) => {
    setResponse(next);
    const id = next.job?.generationSessionId ?? next.job?._id;
    if (id) setSessionId(id);
    setLastUpdatedAt(new Date().toISOString());
  }, []);

  useEffect(() => {
    if (!start.generationSessionId || response) return;
    let active = true;
    void (async () => {
      try {
        const token = await getToken();
        if (!token || !active) return;
        const next = await getAiCampaignGenerationJob(token, start.generationSessionId!);
        if (active) updateFromResponse(next);
      } catch {
        if (active) setError("The saved generation session could not be restored. You can retry using the same template and brief.");
      }
    })();
    return () => { active = false; };
  }, [start.generationSessionId, getToken, response, updateFromResponse]);

  useEffect(() => {
    if (!sessionId || !response || terminal(response.job?.status)) return;
    let active = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const poll = async () => {
      try {
        const token = await getToken();
        if (!token || !active) return;
        const next = await getAiCampaignGenerationJob(token, sessionId);
        if (!active) return;
        updateFromResponse(next);
        if (!terminal(next.job?.status)) timer = setTimeout(poll, 2000);
      } catch {
        if (active) timer = setTimeout(poll, 5000);
      }
    };
    timer = setTimeout(poll, 1500);
    return () => {
      active = false;
      if (timer) clearTimeout(timer);
    };
  }, [sessionId, response?.job?.status, getToken, updateFromResponse]);

  const startGeneration = async (refresh: boolean) => {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      const token = await getToken();
      if (!token) throw new Error("Your sign-in session has expired. Sign in again to generate campaign drafts.");
      const next = refresh
        ? await refreshAiCampaignGenerationContext(ownerUserId, token, input)
        : sessionId
          ? await getAiCampaignGenerationJob(token, sessionId)
          : await startOrResumeAiCampaignGeneration(ownerUserId, token, input);
      updateFromResponse(next);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Campaign context generation could not be started.");
    } finally {
      setBusy(false);
    }
  };

  const review = response ? responseReview(response) : null;
  const job = response?.job;
  const tasks = job?.tasks ? Object.entries(job.tasks) : [];
  const generatedAssetIds = [...new Set([
    ...Object.values(job?.tasks ?? {}).flatMap(task => task.assetIds ?? []),
    ...(job?.sharedLogoAssetId ? [job.sharedLogoAssetId] : []),
  ])];
  const hasContext = Boolean(job?.normalizedContext?.contextSnapshot);

  return (
    <Paper variant="outlined" sx={{ p: 2, borderRadius: 2, mb: 3 }}>
      <Stack spacing={2}>
        <Box>
          <Typography variant="h6" sx={{ fontWeight: 700 }}>AI campaign context &amp; draft generation</Typography>
          <Typography variant="body2" color="text.secondary">
            Build a versioned business context from your saved profile, this campaign brief, the selected template and secure website research. Outputs remain drafts; nothing is published or activated.
          </Typography>
        </Box>

        <Stack direction="row" spacing={1} useFlexGap flexWrap="wrap">
          <Chip size="small" label={start.params.get("templateName") ?? start.params.get("templateId") ?? "Selected template"} />
          <Chip size="small" variant="outlined" label={`Template v${input.templateVersion}`} />
          <Chip size="small" variant="outlined" label={selectedProviders.map(p => p === "googleAds" ? "Google Ads" : "Meta Ads").join(" + ") || "No provider selected"} />
        </Stack>

        <Typography variant="subtitle2" sx={{ fontWeight: 700 }}>Confirm campaign-specific details</Typography>
        <Alert severity="info">
          These values are used for this generation only. They do not update the saved Business Profile or overwrite the existing Campaign Builder fields.
        </Alert>
        <TextField size="small" label="Business industry" value={industry} onChange={e => setIndustry(e.target.value)} fullWidth />
        <TextField size="small" label="Product or service" value={productOrService} onChange={e => setProductOrService(e.target.value)} fullWidth />
        <TextField size="small" label="Target customer (optional)" value={targetCustomer} onChange={e => setTargetCustomer(e.target.value)} fullWidth />
        <TextField size="small" label="Campaign location (optional)" value={locationOverride} onChange={e => setLocationOverride(e.target.value)} fullWidth />
        <TextField size="small" label="Confirmed offer (optional)" value={offer} onChange={e => setOffer(e.target.value)} fullWidth />

        <Stack direction="row" spacing={1} alignItems="center" useFlexGap flexWrap="wrap">
          <Button variant="contained" disabled={busy || !businessName.trim() || !industry.trim() || !selectedProviders.length} onClick={() => void startGeneration(false)}>
            {busy && !sessionId ? <CircularProgress size={18} sx={{ mr: 1 }} /> : null}
            {sessionId ? "Resume generation" : "Generate campaign drafts"}
          </Button>
          {sessionId && (
            <Button variant="outlined" disabled={busy} onClick={() => void startGeneration(true)}>
              Refresh business research
            </Button>
          )}
          {job?.status && <Chip size="small" color={job.status === "completed" ? "success" : job.status === "failed" ? "error" : "default"} label={job.status.replace(/_/g, " ")} />}
        </Stack>

        {error && <Alert severity="error">{error}</Alert>}

        {generatedAssetIds.length > 0 && (
          <Box>
            <Stack direction="row" spacing={1} alignItems="center" useFlexGap flexWrap="wrap">
              <Chip size="small" color="success" variant="outlined" label={`${generatedAssetIds.length} saved draft asset(s)`} />
              <Typography variant="caption" color="text.secondary">
                Includes provider copy, creative media and the shared logo where generated. All assets remain drafts pending review.
              </Typography>
            </Stack>
            {onApplyGeneratedOutputs && (job?.status === "completed" || job?.status === "partially_completed" || job?.status === "failed") && (
              <Button
                sx={{ mt: 1 }}
                size="small"
                variant="outlined"
                disabled={applyingOutputs}
                onClick={() => {
                  if (!job || applyingOutputs) return;
                  setApplyingOutputs(true);
                  setApplyError("");
                  setApplyResult(null);
                  void onApplyGeneratedOutputs(job)
                    .then(setApplyResult)
                    .catch(cause => setApplyError(cause instanceof Error ? cause.message : "Generated outputs could not be added to the builder."))
                    .finally(() => setApplyingOutputs(false));
                }}
              >
                {applyingOutputs ? "Adding safe drafts…" : "Apply generated copy safely"}
              </Button>
            )}
            {applyError && <Alert severity="error" sx={{ mt: 1 }}>{applyError}</Alert>}
            {applyResult && (
              <Alert severity="success" sx={{ mt: 1 }}>
                Applied {applyResult.applied.length} draft item(s) to the builder and refreshed {applyResult.assetCount} saved asset(s).
                {applyResult.skipped.length > 0 ? ` Preserved ${applyResult.skipped.length} field(s) that were already edited or did not match the selected format.` : ""}
              </Alert>
            )}
          </Box>
        )}

        {tasks.length > 0 && (
          <Box>
            <Typography variant="subtitle2" sx={{ fontWeight: 700 }} gutterBottom>Generation tasks</Typography>
            <Stack direction="row" spacing={1} useFlexGap flexWrap="wrap">
              {tasks.map(([name, task]) => (
                <Chip key={name} size="small" variant="outlined" label={`${name}: ${task.status ?? "pending"}`} />
              ))}
            </Stack>
            {lastUpdatedAt && <Typography variant="caption" color="text.secondary">Updated {new Date(lastUpdatedAt).toLocaleTimeString()}</Typography>}
          </Box>
        )}

        {review && hasContext && (
          <>
            <Divider />
            <AiCampaignGenerationContextReview
              snapshot={review.snapshot}
              research={review.research}
              onRefreshResearch={sessionId ? async () => { await startGeneration(true); } : undefined}
            />
          </>
        )}
      </Stack>
    </Paper>
  );
}
