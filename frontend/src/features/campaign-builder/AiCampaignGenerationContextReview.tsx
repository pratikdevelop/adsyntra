"use client";

import { useState } from "react";
import {
  Alert,
  Box,
  Button,
  Chip,
  Divider,
  Link as MuiLink,
  Paper,
  Stack,
  Typography,
} from "@mui/material";

export interface AiCampaignGenerationEvidenceItem {
  id: string;
  source: string;
  url: string | null;
  retrievedAt: string;
  status: "SAVED" | "ADVERTISER_SUPPLIED" | "CATALOG" | "RESEARCHED";
  trustLevel: "HIGH" | "MEDIUM" | "LOW";
}

export interface AiCampaignGenerationHypothesis {
  fieldPath: string;
  summary: string;
  evidenceIds: string[];
  confidence: number | null;
  requiresAdvertiserConfirmation: true;
}

export interface AiCampaignGenerationContextReviewSnapshot {
  businessProfile?: {
    source?: "SAVED_BUSINESS_PROFILE" | "CAMPAIGN_INTAKE";
    businessName?: string;
    industry?: { label?: string };
    businessModel?: string | null;
    websiteUrl?: string | null;
    countryCode?: string | null;
    lastUpdatedAt?: string | null;
    address?: { locality?: string | null; administrativeArea?: string | null; countryCode?: string | null } | null;
    serviceAreas?: string[];
    description?: string | null;
    timezone?: string | null;
    currency?: string | null;
  };
  resolvedBusinessIdentity?: {
    businessName?: string;
    businessNameSource?: string;
    industry?: string;
    industrySource?: string;
    websiteUrl?: string | null;
    websiteUrlSource?: string;
  };
  template?: {
    id?: string;
    requestedVersion?: string;
    resolvedVersion?: string | null;
    catalogVersion?: string;
    name?: string | null;
    lifecycleStatus?: string | null;
    objective?: string | null;
    providers?: string[];
    googleCampaignType?: string | null;
    googlePerformanceGoal?: string | null;
    metaOptimizationGoal?: string | null;
    status?: "RESOLVED" | "VERSION_MISMATCH" | "NOT_FOUND";
  };
  campaignBrief?: Record<string, string>;
  evidenceProvenance?: AiCampaignGenerationEvidenceItem[];
  modelHypotheses?: AiCampaignGenerationHypothesis[];
  warnings?: string[];
}

export interface AiCampaignGenerationResearchReview {
  status?: "NOT_PROVIDED" | "COMPLETE" | "PARTIAL" | "UNAVAILABLE" | "DISALLOWED";
  limitations?: string[];
  conflicts?: string[];
}

interface AiCampaignGenerationContextReviewProps {
  snapshot: AiCampaignGenerationContextReviewSnapshot;
  research?: AiCampaignGenerationResearchReview;
  onRefreshResearch?: () => Promise<void>;
}

const sourceLabels: Record<AiCampaignGenerationEvidenceItem["status"], string> = {
  SAVED: "Saved profile",
  ADVERTISER_SUPPLIED: "Your campaign input",
  CATALOG: "Selected template",
  RESEARCHED: "Website research",
};

const trustColors: Record<AiCampaignGenerationEvidenceItem["trustLevel"], "success" | "warning" | "default"> = {
  HIGH: "success",
  MEDIUM: "warning",
  LOW: "default",
};

function formatRetrievedAt(value: string): string {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleString();
}

function researchStatusLabel(status?: AiCampaignGenerationResearchReview["status"]): string {
  switch (status) {
    case "COMPLETE": return "Research complete";
    case "PARTIAL": return "Research partial";
    case "DISALLOWED": return "Research disallowed by site policy";
    case "NOT_PROVIDED": return "No website provided";
    case "UNAVAILABLE": return "Research unavailable";
    default: return "Research status unavailable";
  }
}

/**
 * Read-only provenance panel for the AI campaign setup review step.
 * Hypotheses are explicitly separated from saved/advertiser-supplied facts.
 */
export default function AiCampaignGenerationContextReview({
  snapshot,
  research,
  onRefreshResearch,
}: AiCampaignGenerationContextReviewProps) {
  const [refreshing, setRefreshing] = useState(false);
  const [refreshError, setRefreshError] = useState<string | null>(null);
  const evidence = snapshot.evidenceProvenance ?? [];
  const hypotheses = snapshot.modelHypotheses ?? [];
  const warnings = snapshot.warnings ?? [];
  const limitations = research?.limitations ?? [];
  const conflicts = research?.conflicts ?? [];

  const handleRefresh = async () => {
    if (!onRefreshResearch || refreshing) return;
    setRefreshing(true);
    setRefreshError(null);
    try {
      await onRefreshResearch();
    } catch {
      setRefreshError("Website research could not be refreshed. Your existing context snapshot has been preserved.");
    } finally {
      setRefreshing(false);
    }
  };

  return (
    <Paper variant="outlined" sx={{ p: 2, borderRadius: 2 }}>
      <Stack spacing={2}>
        <Box>
          <Typography variant="h6" sx={{ fontWeight: 700 }}>Business context &amp; research</Typography>
          <Typography variant="body2" color="text.secondary">
            Review where the campaign context came from before using AI-generated recommendations.
          </Typography>
        </Box>

        <Stack direction="row" spacing={1} useFlexGap flexWrap="wrap">
          <Chip
            size="small"
            label={researchStatusLabel(research?.status)}
            color={research?.status === "COMPLETE" ? "success" : research?.status === "PARTIAL" ? "warning" : "default"}
            variant="outlined"
          />
          {snapshot.businessProfile?.source && (
            <Chip
              size="small"
              label={snapshot.businessProfile.source === "SAVED_BUSINESS_PROFILE" ? "Saved business profile" : "Campaign intake"}
              variant="outlined"
            />
          )}
          {snapshot.template?.status && snapshot.template.status !== "RESOLVED" && (
            <Chip size="small" color="warning" label={snapshot.template.status.replace(/_/g, " ")} />
          )}
        </Stack>

        {snapshot.resolvedBusinessIdentity && (
          <Box>
            <Typography variant="subtitle2" sx={{ fontWeight: 700 }} gutterBottom>Resolved business identity</Typography>
            <Typography variant="body2">
              <strong>{snapshot.resolvedBusinessIdentity.businessName || "Business name unavailable"}</strong>
              {snapshot.resolvedBusinessIdentity.businessNameSource
                ? ` · ${snapshot.resolvedBusinessIdentity.businessNameSource.replace(/_/g, " ").toLowerCase()}`
                : ""}
            </Typography>
            {snapshot.resolvedBusinessIdentity.industry && (
              <Typography variant="body2" color="text.secondary">
                {snapshot.resolvedBusinessIdentity.industry}
                {snapshot.resolvedBusinessIdentity.industrySource
                  ? ` · ${snapshot.resolvedBusinessIdentity.industrySource.replace(/_/g, " ").toLowerCase()}`
                  : ""}
              </Typography>
            )}
            {snapshot.resolvedBusinessIdentity.websiteUrl && (
              <MuiLink href={snapshot.resolvedBusinessIdentity.websiteUrl} target="_blank" rel="noopener noreferrer" variant="body2">
                {snapshot.resolvedBusinessIdentity.websiteUrl}
              </MuiLink>
            )}
            {snapshot.businessProfile && (
              <Stack spacing={0.25} sx={{ mt: 1 }}>
                {snapshot.businessProfile.businessModel && <Typography variant="body2">Business model: {snapshot.businessProfile.businessModel}</Typography>}
                {snapshot.businessProfile.address && (
                  <Typography variant="body2">Saved location: {[snapshot.businessProfile.address.locality, snapshot.businessProfile.address.administrativeArea, snapshot.businessProfile.address.countryCode].filter(Boolean).join(", ")}</Typography>
                )}
                {!!snapshot.businessProfile.serviceAreas?.length && <Typography variant="body2">Service areas: {snapshot.businessProfile.serviceAreas.join(", ")}</Typography>}
                {snapshot.businessProfile.description && <Typography variant="body2" color="text.secondary">{snapshot.businessProfile.description}</Typography>}
                {(snapshot.businessProfile.currency || snapshot.businessProfile.timezone) && (
                  <Typography variant="caption" color="text.secondary">
                    {[snapshot.businessProfile.currency, snapshot.businessProfile.timezone].filter(Boolean).join(" · ")}
                  </Typography>
                )}
                {snapshot.businessProfile.lastUpdatedAt && <Typography variant="caption" color="text.secondary">Profile updated {formatRetrievedAt(snapshot.businessProfile.lastUpdatedAt)}</Typography>}
              </Stack>
            )}
          </Box>
        )}

        {snapshot.campaignBrief && Object.keys(snapshot.campaignBrief).length > 0 && (
          <Box>
            <Typography variant="subtitle2" sx={{ fontWeight: 700 }} gutterBottom>Campaign-specific brief</Typography>
            <Stack spacing={0.5}>
              {Object.entries(snapshot.campaignBrief).map(([key, value]) => (
                <Typography key={key} variant="body2"><strong>{key.replace(/([A-Z])/g, " $1").replace(/^./, letter => letter.toUpperCase())}:</strong> {value}</Typography>
              ))}
            </Stack>
          </Box>
        )}

        {snapshot.template && (
          <Box>
            <Typography variant="body2" color="text.secondary">
              Template: <strong>{snapshot.template.id || "Unknown"}</strong>
              {snapshot.template.requestedVersion ? ` · selected v${snapshot.template.requestedVersion}` : ""}
              {snapshot.template.resolvedVersion ? ` · catalog v${snapshot.template.resolvedVersion}` : ""}
              {snapshot.template.name ? ` · ${snapshot.template.name}` : ""}
              {snapshot.template.objective ? ` · ${snapshot.template.objective}` : ""}
            </Typography>
            {snapshot.template.providers?.length ? <Typography variant="caption" color="text.secondary">Providers: {snapshot.template.providers.join(", ")}</Typography> : null}
          </Box>
        )}

        <Divider />

        <Box>
          <Typography variant="subtitle2" sx={{ fontWeight: 700 }} gutterBottom>
            Evidence sources ({evidence.length})
          </Typography>
          {evidence.length === 0 ? (
            <Typography variant="body2" color="text.secondary">No evidence provenance was returned.</Typography>
          ) : (
            <Stack spacing={1}>
              {evidence.map((item) => (
                <Box key={item.id} sx={{ p: 1.25, bgcolor: "action.hover", borderRadius: 1 }}>
                  <Stack direction="row" spacing={1} alignItems="center" useFlexGap flexWrap="wrap">
                    <Typography variant="body2" sx={{ fontWeight: 600 }}>{item.source.replace(/_/g, " ")}</Typography>
                    <Chip size="small" label={sourceLabels[item.status]} variant="outlined" />
                    <Chip size="small" label={`${item.trustLevel.toLowerCase()} trust`} color={trustColors[item.trustLevel]} variant="outlined" />
                  </Stack>
                  <Typography variant="caption" color="text.secondary" sx={{ display: "block" }}>
                    Retrieved {formatRetrievedAt(item.retrievedAt)}
                  </Typography>
                  {item.url && (
                    <MuiLink href={item.url} target="_blank" rel="noopener noreferrer" variant="body2" sx={{ overflowWrap: "anywhere" }}>
                      {item.url}
                    </MuiLink>
                  )}
                </Box>
              ))}
            </Stack>
          )}
        </Box>

        <Divider />

        <Box>
          <Typography variant="subtitle2" sx={{ fontWeight: 700 }} gutterBottom>
            AI strategy hypotheses ({hypotheses.length})
          </Typography>
          <Alert severity="info" sx={{ mb: 1 }}>
            These are AI recommendations, not verified business facts or active provider targeting. Review and confirm them.
          </Alert>
          {hypotheses.length === 0 ? (
            <Typography variant="body2" color="text.secondary">No strategy hypotheses were returned.</Typography>
          ) : (
            <Stack spacing={1}>
              {hypotheses.map((item) => (
                <Box key={item.fieldPath} sx={{ p: 1.25, border: 1, borderColor: "divider", borderRadius: 1 }}>
                  <Typography variant="caption" color="text.secondary">{item.fieldPath}</Typography>
                  <Typography variant="body2">{item.summary || "No explanation supplied."}</Typography>
                  <Stack direction="row" spacing={1} alignItems="center" sx={{ mt: 0.75 }} useFlexGap flexWrap="wrap">
                    <Chip size="small" label="Advertiser confirmation required" color="warning" variant="outlined" />
                    {item.confidence !== null && Number.isFinite(item.confidence) && (
                      <Chip size="small" label={`Confidence ${Math.round(item.confidence * 100)}%`} variant="outlined" />
                    )}
                    {item.evidenceIds.length > 0 && (
                      <Typography variant="caption" color="text.secondary">
                        Evidence: {item.evidenceIds.join(", ")}
                      </Typography>
                    )}
                  </Stack>
                </Box>
              ))}
            </Stack>
          )}
        </Box>

        {(conflicts.length > 0 || limitations.length > 0 || warnings.length > 0) && <Divider />}

        {conflicts.length > 0 && (
          <Alert severity="warning">
            <Typography variant="subtitle2">Conflicting information needs review</Typography>
            <ul>{conflicts.map((item, index) => <li key={index}>{item}</li>)}</ul>
          </Alert>
        )}
        {limitations.length > 0 && (
          <Alert severity="info">
            <Typography variant="subtitle2">Research limitations</Typography>
            <ul>{limitations.map((item, index) => <li key={index}>{item}</li>)}</ul>
          </Alert>
        )}
        {warnings.length > 0 && (
          <Alert severity="warning">
            <Typography variant="subtitle2">Generation warnings</Typography>
            <ul>{warnings.map((item, index) => <li key={index}>{item}</li>)}</ul>
          </Alert>
        )}

        {refreshError && <Alert severity="error">{refreshError}</Alert>}

        {onRefreshResearch && (
          <Box>
            <Button variant="outlined" onClick={handleRefresh} disabled={refreshing}>
              {refreshing ? "Refreshing research…" : "Refresh website research"}
            </Button>
            <Typography variant="caption" color="text.secondary" sx={{ display: "block", mt: 0.75 }}>
              Refreshing creates a new context snapshot. It does not publish a campaign or change saved business-profile details.
            </Typography>
          </Box>
        )}
      </Stack>
    </Paper>
  );
}
