"use client";

import { Alert, Box, Chip, Stack, Typography } from "@mui/material";
import type { CampaignTemplateMarketingPlaybook } from "./campaign-template-picker.types";

interface CampaignTemplateBuilderGuidanceProps {
  playbook: CampaignTemplateMarketingPlaybook;
}

export default function CampaignTemplateBuilderGuidance({
  playbook,
}: CampaignTemplateBuilderGuidanceProps) {
  const google = playbook.providerPlans.googleAds;
  const meta = playbook.providerPlans.metaAds;

  return (
    <Box
      component="section"
      aria-label="Selected campaign playbook guidance"
      sx={{
        mt: 2.5,
        p: { xs: 2, sm: 2.5 },
        border: 1,
        borderColor: "primary.200",
        borderRadius: 3,
        bgcolor: "background.paper",
      }}
    >
      <Stack spacing={1.5}>
        <Stack direction="row" spacing={1} useFlexGap flexWrap="wrap" alignItems="center">
          <Chip size="small" color="primary" label={playbook.useCaseLabel} />
          <Chip size="small" variant="outlined" label={playbook.strategy.funnelStage.toLowerCase() + " stage"} />
          {playbook.version && <Chip size="small" variant="outlined" label={"Playbook v" + playbook.version} />}
          <Typography variant="caption" color="text.secondary">Strategy guidance</Typography>
        </Stack>

        <Typography variant="subtitle1" fontWeight={850}>{playbook.strategy.businessProblem}</Typography>
        <Typography variant="body2" color="text.secondary">{playbook.strategy.whyThisFits}</Typography>
        <Typography variant="body2"><strong>Primary action:</strong> {playbook.strategy.primaryAction}</Typography>

        <Box sx={{ p: 1.5, borderRadius: 2, bgcolor: "action.hover" }}>
          <Typography variant="body2" fontWeight={800}>Audience hypotheses — review, not active targeting</Typography>
          {playbook.audienceSegments.map(segment => (
            <Box key={segment.id} sx={{ mt: 0.9 }}>
              <Typography variant="body2" fontWeight={700}>{segment.label}</Typography>
              <Typography variant="caption" color="text.secondary" display="block">{segment.intent}</Typography>
              <Typography variant="caption" color="text.secondary" display="block">{segment.rationale}</Typography>
              {segment.exclusionsToConsider.length > 0 && (
                <Typography variant="caption" color="text.secondary" display="block">
                  Exclusions to consider: {segment.exclusionsToConsider.join(" · ")}
                </Typography>
              )}
            </Box>
          ))}
        </Box>

        {google && (
          <Box sx={{ p: 1.5, borderRadius: 2, bgcolor: "action.hover" }}>
            <Stack direction="row" spacing={1} alignItems="center" useFlexGap flexWrap="wrap">
              <Typography variant="body2" fontWeight={800}>Google Ads</Typography>
              <Chip size="small" color="success" label={google.availability} />
              <Chip size="small" variant="outlined" label={google.campaignType.replace(/_/g, " ")} />
              <Chip size="small" variant="outlined" label={google.performanceGoal.replace(/_/g, " ")} />
            </Stack>
            <Typography variant="caption" color="text.secondary" display="block" sx={{ mt: 0.75 }}>
              Destination: {google.destinationIntent}
            </Typography>
            {google.adGroups?.map(group => (
              <Box key={group.id} sx={{ mt: 1, p: 1.25, border: 1, borderColor: "divider", borderRadius: 2 }}>
                <Typography variant="body2" fontWeight={750}>{group.name}</Typography>
                <Typography variant="caption" color="text.secondary" display="block">{group.purpose} {group.rationale}</Typography>
                <Typography variant="caption" color="text.secondary" display="block" sx={{ mt: 0.5 }}>
                  Suggested keyword themes only: {group.keywordThemes.join(" · ")}
                </Typography>
                <Typography variant="caption" color="text.secondary" display="block">
                  Negative keyword themes: {group.negativeKeywordThemes?.length ? group.negativeKeywordThemes.join(" · ") : "None pre-filled."}
                </Typography>
                {group.negativeKeywordRationale && (
                  <Typography variant="caption" color="text.secondary" display="block">{group.negativeKeywordRationale}</Typography>
                )}
              </Box>
            ))}
            {google.assetGroup && (
              <Box sx={{ mt: 1, p: 1.25, border: 1, borderColor: "divider", borderRadius: 2 }}>
                <Typography variant="body2" fontWeight={750}>{google.assetGroup.name}</Typography>
                <Typography variant="caption" color="text.secondary" display="block">{google.assetGroup.rationale}</Typography>
                <Typography variant="caption" color="text.secondary" display="block">
                  Suggested search themes only: {google.assetGroup.searchThemeSuggestions.join(" · ")}
                </Typography>
              </Box>
            )}
            <Typography variant="caption" color="text.secondary" display="block" sx={{ mt: 0.75 }}>
              Prerequisites: {google.prerequisites.join(" · ")}
            </Typography>
          </Box>
        )}

        {meta && (
          <Alert severity={meta.availability === "SUPPORTED" ? "info" : "warning"} variant="outlined">
            <strong>Meta {meta.availability.toLowerCase().replace(/_/g, " ")}:</strong> {meta.limitation ?? meta.rationale}
            {meta.prerequisites.length > 0 && (
              <Typography variant="caption" display="block" sx={{ mt: 0.5 }}>
                Prerequisites: {meta.prerequisites.join(" · ")}
              </Typography>
            )}
          </Alert>
        )}

        <Box sx={{ p: 1.5, borderRadius: 2, bgcolor: "action.hover" }}>
          <Typography variant="body2" fontWeight={800}>Setup requirements</Typography>
          {playbook.setupRequirements.map(requirement => (
            <Box key={requirement.id} sx={{ mt: 0.9 }}>
              <Stack direction="row" spacing={1} useFlexGap flexWrap="wrap" alignItems="center">
                <Typography variant="body2" fontWeight={700}>{requirement.label}</Typography>
                <Chip size="small" variant="outlined" label={requirement.requiredBeforeLaunch ? "Required" : "Optional"} />
              </Stack>
              <Typography variant="caption" color="text.secondary" display="block">{requirement.whyNeeded}</Typography>
            </Box>
          ))}
        </Box>

        <Box sx={{ p: 1.5, borderRadius: 2, bgcolor: "action.hover" }}>
          <Typography variant="body2" fontWeight={800}>Measurement</Typography>
          <Typography variant="body2">{playbook.measurement.primaryOutcome}</Typography>
          <Typography variant="caption" color="text.secondary" display="block">
            Supporting metrics: {playbook.measurement.supportingMetrics.join(" · ")}
          </Typography>
          <Typography variant="caption" color="text.secondary" display="block">
            Tracking to verify: {playbook.measurement.trackingRequirements.join(" · ")}
          </Typography>
        </Box>

        <Alert severity="info" variant="outlined" sx={{ borderRadius: 2 }}>
          <Typography component="div" variant="body2">
            <strong>Prefilled:</strong> objective, supported provider campaign type, purposeful hierarchy, editable copy and creative requirements.
          </Typography>
          <Typography component="div" variant="body2" sx={{ mt: 0.75 }}>
            <strong>Still unset or requiring confirmation:</strong> budget, bids, schedule, account/resource IDs, conversion tracking, final destination, active locations/audiences and selected media. Recommendations are not provider settings. Nothing is launched by this panel.
          </Typography>
        </Alert>
      </Stack>
    </Box>
  );
}
