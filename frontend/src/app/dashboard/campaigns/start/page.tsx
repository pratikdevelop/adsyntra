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
    .filter(([, draft]) => draft && draft.status !== "NOT_SELECTED" && draft.status !== "NOT_RECOMMENDED" && draft.status !== "BLOCKED");
  const continueWithAiDraft = () => {
    if (!latestDraft?.runId) return;
    router.push(`/dashboard/campaigns/new?aiDraftRunId=${encodeURIComponent(latestDraft.runId)}`);
  };

  return (
      <Box
        className="campaign-start-page min-h-full w-full px-3 py-5 sm:px-5 lg:px-7"
        sx={{
          width: "100%",
          maxWidth: 1800,
          mx: "auto",
          boxSizing: "border-box",
          background:
            "radial-gradient(circle at 88% 0%, rgba(99,102,241,.07), transparent 25%), var(--mui-palette-background-default)",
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

        <Card
          className="campaign-start-hero"
          variant="outlined"
          sx={{
            position: "relative",
            overflow: "hidden",
            borderRadius: { xs: 3, md: 4 },
            borderColor: "var(--adsyntra-border)",
            background:
              "linear-gradient(120deg, rgba(79,70,229,.08), var(--mui-palette-background-paper) 68%)",
            boxShadow: "var(--adsyntra-shadow-hover)",
          }}
        >
          <Box
            sx={{
              position: "absolute",
              width: 260,
              height: 260,
              right: -150,
              top: -170,
              borderRadius: "50%",
              border: "1px solid",
              borderColor: "rgba(99,102,241,.18)",
              boxShadow:
                "0 0 0 34px rgba(99,102,241,.035), 0 0 0 68px rgba(99,102,241,.025)",
              pointerEvents: "none",
            }}
          />
          <CardContent sx={{ position: "relative", p: { xs: 2.5, sm: 3.25, md: 4 } }}>
            <Chip
              size="small"
              label="CAMPAIGN SETUP"
              sx={{
                mb: 1.5,
                height: 24,
                fontSize: 10,
                fontWeight: 800,
                letterSpacing: "0.11em",
                color: "var(--adsyntra-accent-strong)",
                bgcolor: "rgba(79,70,229,.08)",
                border: "1px solid",
                borderColor: "rgba(79,70,229,.16)",
              }}
            />
            <Typography
              className="campaign-start-title"
              component="h1"
              variant="h4"
              sx={{
                maxWidth: 720,
                fontSize: { xs: "1.65rem", md: "2.15rem" },
                fontWeight: 850,
                letterSpacing: "-0.04em",
                color: "text.primary",
              }}
            >
              Create a campaign
            </Typography>
            <Typography
              className="campaign-start-muted"
              color="text.secondary"
              sx={{ mt: 1, maxWidth: 660, fontSize: { xs: 13.5, md: 14.5 }, lineHeight: 1.75 }}
            >
              Choose a guided workflow or take full control. You can review every
              campaign detail before anything goes live.
            </Typography>
          </CardContent>
        </Card>

        {!latestDraftLoading && latestDraft && (
          <Box sx={{ width: "100%", maxWidth: 1120, mx: "auto" }}>
            <Card
              className="campaign-start-draft"
              variant="outlined"
              sx={{
                borderRadius: 3,
                borderColor: "rgba(79,70,229,.22)",
                background:
                  "linear-gradient(120deg, rgba(79,70,229,.065), var(--mui-palette-background-paper) 72%)",
                boxShadow: "var(--adsyntra-shadow-soft)",
              }}
            >
              <CardContent sx={{ p: { xs: 2.5, md: 3 } }}>
                <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                  <Box sx={{ minWidth: 0 }}>
                    <Chip size="small" icon={<AutoAwesomeRounded />} color="primary" label="Saved AI campaign draft" sx={{ mb: 1 }} />
                    <Typography className="campaign-start-card-title" variant="h6" sx={{ fontWeight: 800 }}>
                      {aiBlueprint?.campaignDefaults?.campaignName || aiBlueprint?.businessProfile?.businessName || "Your AI campaign plan"}
                    </Typography>
                    <Typography className="campaign-start-muted" color="text.secondary" sx={{ mt: 0.5, fontSize: 13, lineHeight: 1.6 }}>
                      {aiBlueprint?.businessProfile?.businessName || "Your business"} · {aiBlueprint?.strategy?.primaryGoal?.replaceAll("_", " ") || "Campaign objective not specified"}
                      {providerDrafts.length ? ` · ${providerDrafts.map(([provider]) => provider === "googleAds" ? "Google Ads" : "Meta Ads").join(" + ")}` : ""}
                    </Typography>
                    <Typography className="campaign-start-muted" color="text.secondary" sx={{ mt: 0.75, fontSize: 12 }}>
                      {aiBlueprint?.strategy?.summary || "Continue with your saved AI planning draft, or start a separate campaign from scratch."}
                    </Typography>
                  </Box>
                  <Stack  className="flex-shrink-0 flex-wrap gap-2" direction="row" spacing={1}>
                    <Button variant="contained" onClick={continueWithAiDraft} endIcon={<ArrowForwardRounded />} sx={{ textTransform: "none", fontWeight: 750, borderRadius: 2 }}>
                      Continue with AI draft
                    </Button>
                    <Button variant="outlined" color="inherit" onClick={() => router.push("/dashboard/campaigns/new")} sx={{ textTransform: "none", fontWeight: 700, borderRadius: 2 }}>
                      Start a new campaign
                    </Button>
                  </Stack>
                </div>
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
            <Typography className="campaign-start-card-title" variant="h6" sx={{ fontWeight: 750, fontSize: 17 }}>
              Choose a starting point
            </Typography>
            <Typography className="campaign-start-muted" color="text.secondary" sx={{ mt: 0.5, fontSize: 13 }}>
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
                  className="campaign-start-option"
                  variant="outlined"
                  sx={{
                    display: "flex",
                    height: "100%",
                    minHeight: { xs: 0, md: 340 },
                    position: "relative",
                    overflow: "hidden",
                    borderRadius: 3.5,
                    borderColor: "var(--adsyntra-border)",
                    bgcolor: "background.paper",
                    boxShadow: "var(--adsyntra-shadow-soft)",
                    transition:
                      "border-color 180ms ease, box-shadow 180ms ease, transform 180ms ease",
                    "&:hover": {
                      borderColor: option.accent === "primary"
                        ? "var(--adsyntra-accent)"
                        : "var(--adsyntra-border)",
                      boxShadow: "var(--adsyntra-shadow-hover)",
                      transform: "translateY(-4px)",
                    },
                    "&::before":
                      option.accent === "primary"
                        ? {
                            content: '""',
                            position: "absolute",
                            left: 0,
                            top: 0,
                            width: "100%",
                            height: 3,
                            bgcolor: "primary.main",
                          }
                        : {},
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
                      className="campaign-start-card-title"
                      component="h2"
                      variant="h6"
                      sx={{ fontSize: 18, fontWeight: 800, color: "text.primary" }}
                    >
                      {option.title}
                    </Typography>
                    <Typography
                      className="campaign-start-muted"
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
                            className="campaign-start-muted"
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
            className="campaign-start-muted"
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
