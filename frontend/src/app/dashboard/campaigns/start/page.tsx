"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useAuth } from "@clerk/nextjs";
import { useEffect, useState } from "react";
import {
  ArrowForwardRounded,
  AutoAwesomeRounded,
  CheckCircleOutlineRounded,
  EditNoteRounded,
} from "@mui/icons-material";
import {
  Box,
  Breadcrumbs,
  Button,
  Card,
  CardContent,
  Chip,
  Stack,
  Typography,
} from "@mui/material";

const API_BASE_URL = process.env.NEXT_PUBLIC_API_BASE_URL || "http://localhost:5000";

type LatestAiCampaignDraft = {
  runId: string;
  status?: string;
  aiCampaignDraft?: {
    blueprint?: {
      businessProfile?: { businessName?: string };
      strategy?: { primaryGoal?: string; summary?: string };
      campaignDefaults?: { campaignName?: string };
    };
    providerDrafts?: { providers?: Record<string, { status?: string; label?: string | null; readiness?: { state?: string } }> };
  };
};

type LatestAiCampaignDraftResponse = { success?: boolean; message?: string; run?: LatestAiCampaignDraft | null };

const startOptions = [
  {
    title: "Start with a template",
    description:
      "Answer a few questions about your business and choose a campaign blueprint that fits your goal.",
    icon: AutoAwesomeRounded,
    accent: "primary" as const,
    badge: "Template-assisted setup",
    features: [
      "Business-personalized template suggestions",
      "Suggested campaign structure and ad copy",
      "Creative formats and targeting ideas",
    ],
    action: "Browse templates",
    onChoose: (router: ReturnType<typeof useRouter>) =>
      router.push("/dashboard/campaigns/template-picker"),
  },
  {
    title: "Build from scratch",
    description:
      "Create your campaign manually and choose the provider settings and details you want to use.",
    icon: EditNoteRounded,
    accent: "default" as const,
    badge: "Full manual control",
    features: [
      "Choose Google Ads, Meta Ads or both",
      "Configure budget, bidding and targeting",
      "Add your own ad copy and creative assets",
    ],
    action: "Open campaign builder",
    onChoose: (router: ReturnType<typeof useRouter>) =>
      router.push("/dashboard/campaigns/new"),
  },
];

export default function CampaignStartPage() {
  const router = useRouter();
  const { getToken, isLoaded, isSignedIn } = useAuth();
  const [latestDraft, setLatestDraft] = useState<LatestAiCampaignDraft | null>(null);
  const [latestDraftLoading, setLatestDraftLoading] = useState(true);
  const [latestDraftError, setLatestDraftError] = useState("");

  useEffect(() => {
    if (!isLoaded) return;
    let active = true;
    const loadLatestDraft = async () => {
      if (!isSignedIn) {
        setLatestDraftLoading(false);
        return;
      }
      try {
        const token = await getToken();
        if (!token) throw new Error("Sign in again to load your saved AI campaign draft.");
        const response = await fetch(`${API_BASE_URL}/api/onboarding/runs/latest-ai-campaign-draft`, {
          headers: { Authorization: `Bearer ${token}`, Accept: "application/json" },
          cache: "no-store",
        });
        const payload = await response.json().catch(() => ({})) as LatestAiCampaignDraftResponse;
        if (!response.ok || !payload.success) throw new Error(payload.message || "Unable to load the saved AI campaign draft.");
        if (active) setLatestDraft(payload.run ?? null);
      } catch (error) {
        if (active) setLatestDraftError(error instanceof Error ? error.message : "Unable to load the saved AI campaign draft.");
      } finally {
        if (active) setLatestDraftLoading(false);
      }
    };
    void loadLatestDraft();
    return () => { active = false; };
  }, [getToken, isLoaded, isSignedIn]);

  const aiDraft = latestDraft?.aiCampaignDraft;
  const aiBlueprint = aiDraft?.blueprint;
  const providerDrafts = Object.entries(aiDraft?.providerDrafts?.providers ?? {})
    .filter(([provider, draft]) => draft && draft.status !== "NOT_SELECTED" && draft.status !== "NOT_RECOMMENDED" && draft.status !== "BLOCKED");
  const continueWithAiDraft = () => {
    if (!latestDraft?.runId) return;
    router.push(`/dashboard/campaigns/new?aiDraftRunId=${encodeURIComponent(latestDraft.runId)}`);
  };

  return (
    <Box
      className="min-h-full w-full bg-slate-50/70 px-3 py-5 sm:px-5 lg:px-7"
      sx={{
        width: "100%",
        maxWidth: 1800,
        mx: "auto",
        boxSizing: "border-box",
      }}
    >
      <Stack spacing={{ xs: 3, md: 4 }}>
        <Breadcrumbs
          separator="›"
          aria-label="Breadcrumb"
          sx={{
            "& .MuiBreadcrumbs-separator": { color: "text.disabled", mx: 1 },
          }}
        >
          <Link
            href="/dashboard/campaigns"
            className="text-sm font-medium text-slate-500 no-underline hover:text-slate-800"
          >
            Campaigns
          </Link>
          <Typography color="text.primary" sx={{ fontSize: 13, fontWeight: 600 }}>
            New campaign
          </Typography>
        </Breadcrumbs>

        <Box
          sx={{
            display: "flex",
            flexDirection: { xs: "column", sm: "row" },
            alignItems: { xs: "flex-start", sm: "center" },
            justifyContent: "space-between",
            gap: 2,
            borderBottom: "1px solid",
            borderColor: "divider",
            pb: 3,
          }}
        >
          <Box>
            <Typography
              component="h1"
              variant="h4"
              sx={{
                fontSize: { xs: "1.65rem", md: "2rem" },
                fontWeight: 800,
                letterSpacing: "-0.035em",
                color: "text.primary",
              }}
            >
              Create a campaign
            </Typography>
            <Typography
              color="text.secondary"
              sx={{ mt: 0.75, maxWidth: 680, fontSize: 14, lineHeight: 1.7 }}
            >
              Choose how you want to get started. You can review your campaign
              settings before sending anything to an advertising platform.
            </Typography>
          </Box>
        </Box>

        {!latestDraftLoading && latestDraft && (
          <Box sx={{ width: "100%", maxWidth: 1120, mx: "auto" }}>
            <Card variant="outlined" sx={{ borderRadius: 3, borderColor: "primary.light", bgcolor: "background.paper", boxShadow: "0 6px 22px rgba(37,99,235,0.08)" }}>
              <CardContent sx={{ p: { xs: 2.5, md: 3 } }}>
                <Stack direction={{ xs: "column", sm: "row" }} alignItems={{ xs: "stretch", sm: "center" }} justifyContent="space-between" gap={2}>
                  <Box sx={{ minWidth: 0 }}>
                    <Chip size="small" icon={<AutoAwesomeRounded />} color="primary" label="Saved AI campaign draft" sx={{ mb: 1 }} />
                    <Typography variant="h6" sx={{ fontWeight: 800 }}>
                      {aiBlueprint?.campaignDefaults?.campaignName || aiBlueprint?.businessProfile?.businessName || "Your AI campaign plan"}
                    </Typography>
                    <Typography color="text.secondary" sx={{ mt: 0.5, fontSize: 13, lineHeight: 1.6 }}>
                      {aiBlueprint?.businessProfile?.businessName || "Your business"} · {aiBlueprint?.strategy?.primaryGoal?.replaceAll("_", " ") || "Campaign objective not specified"}
                      {providerDrafts.length ? ` · ${providerDrafts.map(([provider]) => provider === "googleAds" ? "Google Ads" : "Meta Ads").join(" + ")}` : ""}
                    </Typography>
                    <Typography color="text.secondary" sx={{ mt: 0.75, fontSize: 12 }}>
                      {aiBlueprint?.strategy?.summary || "Continue with your saved AI planning draft, or start a separate campaign from scratch."}
                    </Typography>
                  </Box>
                  <Stack direction={{ xs: "column", sm: "row" }} gap={1} sx={{ flexShrink: 0 }}>
                    <Button variant="contained" onClick={continueWithAiDraft} endIcon={<ArrowForwardRounded />} sx={{ textTransform: "none", fontWeight: 750, borderRadius: 2 }}>
                      Continue with AI draft
                    </Button>
                    <Button variant="outlined" color="inherit" onClick={() => router.push("/dashboard/campaigns/new")} sx={{ textTransform: "none", fontWeight: 700, borderRadius: 2 }}>
                      Start a new campaign
                    </Button>
                  </Stack>
                </Stack>
              </CardContent>
            </Card>
          </Box>
        )}
        {latestDraftError && (
          <Box sx={{ width: "100%", maxWidth: 1120, mx: "auto" }}>
            <Typography color="text.secondary" sx={{ fontSize: 12 }}>{latestDraftError}</Typography>
          </Box>
        )}

        <Box sx={{ width: "100%", maxWidth: 1120, mx: "auto" }}>
          <Box sx={{ mb: 2.5 }}>
            <Typography variant="h6" sx={{ fontWeight: 750, fontSize: 17 }}>
              Choose a starting point
            </Typography>
            <Typography color="text.secondary" sx={{ mt: 0.5, fontSize: 13 }}>
              Select the workflow that best matches how you want to create your campaign.
            </Typography>
          </Box>

          <Box
            sx={{
              display: "grid",
              gridTemplateColumns: {
                xs: "minmax(0, 1fr)",
                md: "repeat(2, minmax(0, 1fr))",
              },
              gap: 2.5,
              alignItems: "stretch",
            }}
          >
            {startOptions.map((option) => {
              const OptionIcon = option.icon;
              return (
                <Card
                  key={option.title}
                  variant="outlined"
                  sx={{
                    display: "flex",
                    height: "100%",
                    minHeight: { xs: 0, md: 340 },
                    borderRadius: 3,
                    borderColor: "divider",
                    bgcolor: "background.paper",
                    boxShadow: "0 1px 2px rgba(15, 23, 42, 0.04)",
                    transition:
                      "border-color 160ms ease, box-shadow 160ms ease, transform 160ms ease",
                    "&:hover": {
                      borderColor:
                        option.accent === "primary" ? "primary.main" : "text.secondary",
                      boxShadow: "0 10px 28px rgba(15, 23, 42, 0.08)",
                      transform: "translateY(-2px)",
                    },
                  }}
                >
                  <CardContent
                    sx={{
                      display: "flex",
                      flex: 1,
                      flexDirection: "column",
                      alignItems: "stretch",
                      p: { xs: 2.5, md: 3 },
                      "&:last-child": { pb: { xs: 2.5, md: 3 } },
                    }}
                  >
                    <Stack
                      direction="row"
                      alignItems="center"
                      justifyContent="space-between"
                      spacing={2}
                      sx={{ mb: 2.5 }}
                    >
                      <Box
                        sx={{
                          display: "grid",
                          placeItems: "center",
                          width: 46,
                          height: 46,
                          borderRadius: 2.5,
                          color:
                            option.accent === "primary"
                              ? "primary.main"
                              : "text.secondary",
                          bgcolor:
                            option.accent === "primary"
                              ? "action.selected"
                              : "action.hover",
                        }}
                      >
                        <OptionIcon sx={{ fontSize: 23 }} />
                      </Box>
                      <Chip
                        size="small"
                        label={option.badge}
                        variant="outlined"
                        color={option.accent === "primary" ? "primary" : "default"}
                        sx={{ fontWeight: 600, fontSize: 11 }}
                      />
                    </Stack>

                    <Typography
                      component="h2"
                      variant="h6"
                      sx={{ fontSize: 18, fontWeight: 800, color: "text.primary" }}
                    >
                      {option.title}
                    </Typography>
                    <Typography
                      color="text.secondary"
                      sx={{ mt: 1, minHeight: { md: 48 }, fontSize: 13.5, lineHeight: 1.7 }}
                    >
                      {option.description}
                    </Typography>

                    <Stack spacing={1.35} sx={{ mt: 2.5, mb: 3, flex: 1 }}>
                      {option.features.map((feature) => (
                        <Stack
                          key={feature}
                          direction="row"
                          spacing={1.1}
                          alignItems="flex-start"
                        >
                          <CheckCircleOutlineRounded
                            sx={{
                              mt: "2px",
                              flexShrink: 0,
                              fontSize: 17,
                              color:
                                option.accent === "primary"
                                  ? "primary.main"
                                  : "success.main",
                            }}
                          />
                          <Typography
                            color="text.secondary"
                            sx={{ fontSize: 13, lineHeight: 1.5 }}
                          >
                            {feature}
                          </Typography>
                        </Stack>
                      ))}
                    </Stack>

                    <Button
                      fullWidth
                      variant={option.accent === "primary" ? "contained" : "outlined"}
                      color={option.accent === "primary" ? "primary" : "inherit"}
                      endIcon={<ArrowForwardRounded />}
                      onClick={() => option.onChoose(router)}
                      disableElevation
                      sx={{
                        minHeight: 44,
                        borderRadius: 2,
                        textTransform: "none",
                        fontWeight: 700,
                      }}
                    >
                      {option.action}
                    </Button>
                  </CardContent>
                </Card>
              );
            })}
          </Box>

          <Typography
            color="text.secondary"
            sx={{ mt: 2.5, textAlign: "center", fontSize: 12 }}
          >
            Both options let you review campaign details before launch.
          </Typography>
        </Box>
      </Stack>
    </Box>
  );
}
