"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useAuth } from "@clerk/nextjs";
import { useEffect, useState } from "react";
import {
  Box,
  Button,
  Card,
  Container,
  GlobalStyles,
  Skeleton,
  Typography,
} from "@mui/material";
import ArrowForwardRoundedIcon from "@mui/icons-material/ArrowForwardRounded";
import AutoAwesomeRoundedIcon from "@mui/icons-material/AutoAwesomeRounded";
import ArrowBackRoundedIcon from "@mui/icons-material/ArrowBackRounded";
import InsightsRoundedIcon from "@mui/icons-material/InsightsRounded";
import VerifiedRoundedIcon from "@mui/icons-material/VerifiedRounded";
import AutoFixHighRoundedIcon from "@mui/icons-material/AutoFixHighRounded";

const API_BASE_URL =
  process.env.NEXT_PUBLIC_API_BASE_URL || "http://localhost:5000";

type LatestAiCampaignDraft = {
  runId: string;
  status?: string;
  selectedProviders?: string[];
  aiCampaignDraftConsumption?: {
    expectedProviders?: string[];
    completedAt?: string | null;
    providers?: Partial<Record<"googleAds" | "metaAds", { status?: string }>>;
  };
  aiCampaignDraft?: {
    blueprint?: {
      businessProfile?: { businessName?: string };
      strategy?: { primaryGoal?: string; summary?: string };
      campaignDefaults?: { campaignName?: string };
    };
    providerDrafts?: {
      providers?: Record<
        string,
        { status?: string; label?: string | null; readiness?: { state?: string } }
      >;
    };
  };
};

type LatestAiCampaignDraftResponse = {
  success?: boolean;
  message?: string;
  run?: LatestAiCampaignDraft | null;
};

/* ========================================================================== */
/*  Animations                                                                */
/* ========================================================================== */

const GLOBAL_ANIMATIONS = {
  "@keyframes csFadeUp": {
    from: { opacity: 0, transform: "translateY(14px)" },
    to: { opacity: 1, transform: "translateY(0)" },
  },
  "@keyframes csFadeIn": {
    from: { opacity: 0 },
    to: { opacity: 1 },
  },
  "@keyframes csPulse": {
    "0%, 100%": { opacity: 1 },
    "50%": { opacity: 0.55 },
  },
  "@keyframes csBlink": {
    "0%, 50%": { opacity: 1 },
    "51%, 100%": { opacity: 0 },
  },
  "@media (prefers-reduced-motion: reduce)": {
    "*, *::before, *::after": {
      animationDuration: "0.01ms !important",
      animationIterationCount: "1 !important",
      transitionDuration: "0.01ms !important",
    },
  },
};

const reveal = (delay = 0) => ({
  animation: "csFadeUp 0.55s cubic-bezier(0.16, 1, 0.3, 1) both",
  animationDelay: `${delay}ms`,
});

/* ========================================================================== */
/*  Template option card — the card IS a mini ad preview                      */
/* ========================================================================== */

function TemplateOptionCard({
  isRecommended,
  delay,
  onClick,
}: {
  isRecommended: boolean;
  delay: number;
  onClick: () => void;
}) {
  return (
    <Box
      onClick={onClick}
      role="button"
      tabIndex={0}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          onClick();
        }
      }}
      sx={{
        ...reveal(delay),
        position: "relative",
        display: "flex",
        flexDirection: "column",
        borderRadius: 3,
        overflow: "hidden",
        border: "1px solid",
        borderColor: isRecommended ? "#C7D2FE" : "#E2E8F0",
        bgcolor: "#FFFFFF",
        cursor: "pointer",
        transition:
          "transform .35s cubic-bezier(0.16, 1, 0.3, 1), box-shadow .35s, border-color .35s",
        boxShadow: isRecommended
          ? "0 8px 28px -10px rgba(79,70,229,.15)"
          : "0 2px 10px rgba(15,23,42,.04)",
        "&:hover": {
          transform: "translateY(-6px)",
          borderColor: isRecommended ? "#A5B4FC" : "#CBD5E1",
          boxShadow: isRecommended
            ? "0 24px 48px -12px rgba(79,70,229,.22)"
            : "0 24px 48px -12px rgba(15,23,42,.12)",
        },
      }}
    >
      {/* ── Preview: mock ad ─────────────────────────── */}
      <Box
        sx={{
          position: "relative",
          minHeight: 280,
          p: 3,
          bgcolor: "#EEF2FF",
          background:
            "linear-gradient(160deg, #EEF2FF 0%, #F5F3FF 100%)",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          overflow: "hidden",
        }}
      >
        {/* Recommended badge */}
        {isRecommended && (
          <Box
            sx={{
              position: "absolute",
              top: 16,
              left: 16,
              display: "inline-flex",
              alignItems: "center",
              gap: 0.5,
              px: 1.25,
              py: 0.4,
              borderRadius: 999,
              bgcolor: "#4F46E5",
              color: "#FFFFFF",
              fontSize: 10,
              fontWeight: 800,
              letterSpacing: "0.08em",
              textTransform: "uppercase",
              boxShadow: "0 2px 6px rgba(79,70,229,.35)",
              zIndex: 2,
            }}
          >
            <AutoFixHighRoundedIcon sx={{ fontSize: 11 }} />
            Recommended
          </Box>
        )}

        {/* Mock ad card */}
        <Box
          sx={{
            width: "72%",
            maxWidth: 260,
            borderRadius: 2,
            overflow: "hidden",
            bgcolor: "#FFFFFF",
            boxShadow:
              "0 8px 24px rgba(79,70,229,.15), 0 2px 6px rgba(15,23,42,.06)",
            transition: "transform .35s",
            ".MuiBox-root:hover > &": {
              transform: "scale(1.03) rotate(-1deg)",
            },
          }}
        >
          {/* Mock ad image */}
          <Box
            sx={{
              height: 100,
              background:
                "linear-gradient(135deg, #6366F1 0%, #8B5CF6 55%, #A78BFA 100%)",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              position: "relative",
            }}
          >
            <Box
              sx={{
                position: "absolute",
                inset: 0,
                background:
                  "radial-gradient(circle at 75% 30%, rgba(255,255,255,.25) 0%, transparent 55%)",
              }}
            />
            <Typography
              sx={{
                color: "rgba(255,255,255,.85)",
                fontSize: 10,
                fontWeight: 800,
                letterSpacing: "0.15em",
                textTransform: "uppercase",
                position: "relative",
                zIndex: 1,
              }}
            >
              Ad Image
            </Typography>
          </Box>

          {/* Mock ad copy */}
          <Box sx={{ p: 1.75 }}>
            <Typography
              sx={{
                fontSize: 12,
                fontWeight: 800,
                color: "#0F172A",
                lineHeight: 1.3,
              }}
            >
              Summer Sale — 30% Off
            </Typography>
            <Typography
              sx={{
                mt: 0.5,
                fontSize: 10.5,
                color: "#64748B",
                lineHeight: 1.4,
              }}
            >
              Shop our biggest sale of the year.
            </Typography>
            <Box
              sx={{
                mt: 1.5,
                display: "inline-flex",
                alignItems: "center",
                gap: 0.5,
                px: 1.25,
                py: 0.35,
                borderRadius: 1,
                bgcolor: "#EEF2FF",
                color: "#4338CA",
                fontSize: 9.5,
                fontWeight: 800,
                letterSpacing: "0.04em",
                textTransform: "uppercase",
              }}
            >
              Learn more
              <ArrowForwardRoundedIcon sx={{ fontSize: 11 }} />
            </Box>
          </Box>
        </Box>
      </Box>

      {/* ── Content ──────────────────────────────────── */}
      <Box
        sx={{
          p: 3,
          pt: 2.75,
          display: "flex",
          flexDirection: "column",
          flex: 1,
        }}
      >
        <Typography
          sx={{
            fontSize: 10.5,
            fontWeight: 800,
            letterSpacing: "0.1em",
            textTransform: "uppercase",
            color: "#4F46E5",
            mb: 1,
          }}
        >
          Guided setup
        </Typography>
        <Typography
          component="h3"
          sx={{
            fontSize: 20,
            fontWeight: 800,
            letterSpacing: "-0.02em",
            color: "#0F172A",
            lineHeight: 1.25,
          }}
        >
          Start with a template
        </Typography>
        <Typography
          sx={{
            mt: 1.25,
            fontSize: 13,
            color: "#64748B",
            lineHeight: 1.65,
          }}
        >
          Answer 3 quick questions about your business. Get a complete campaign
          blueprint you can review and edit.
        </Typography>
        <Typography
          sx={{
            mt: 2,
            fontSize: 11.5,
            color: "#94A3B8",
            fontStyle: "italic",
            lineHeight: 1.5,
          }}
        >
          Best if you want AI suggestions for structure, copy, and creative.
        </Typography>

        <Box sx={{ flex: 1 }} />

        <Button
          fullWidth
          variant="contained"
          disableElevation
          endIcon={
            <ArrowForwardRoundedIcon
              sx={{
                fontSize: 16,
                transition: "transform .25s",
                ".MuiButton-root:hover &": { transform: "translateX(3px)" },
              }}
            />
          }
          onClick={(e) => {
            e.stopPropagation();
            onClick();
          }}
          sx={{
            mt: 3,
            minHeight: 46,
            borderRadius: 1.5,
            textTransform: "none",
            fontWeight: 700,
            fontSize: 13.5,
            bgcolor: "#4F46E5",
            boxShadow: "0 1px 2px rgba(15,23,42,.08)",
            "&:hover": {
              bgcolor: "#4338CA",
              boxShadow: "0 4px 12px rgba(79,70,229,.3)",
            },
          }}
        >
          Browse templates
        </Button>
      </Box>
    </Box>
  );
}

/* ========================================================================== */
/*  Scratch option card — the card IS a mini form preview                     */
/* ========================================================================== */

function MockFormField({
  label,
  value,
  placeholder,
  withCursor = false,
}: {
  label: string;
  value?: string;
  placeholder?: string;
  withCursor?: boolean;
}) {
  return (
    <Box>
      <Typography
        sx={{
          fontSize: 9,
          fontWeight: 700,
          letterSpacing: "0.08em",
          textTransform: "uppercase",
          color: "#94A3B8",
          mb: 0.5,
        }}
      >
        {label}
      </Typography>
      <Box
        sx={{
          px: 1.25,
          py: 1,
          borderRadius: 1,
          bgcolor: "#FFFFFF",
          border: withCursor ? "1px solid #A5B4FC" : "1px solid #E2E8F0",
          fontSize: 11.5,
          color: value ? "#0F172A" : "#94A3B8",
          fontWeight: value ? 600 : 500,
          display: "flex",
          alignItems: "center",
          gap: 0.5,
          boxShadow: withCursor ? "0 0 0 3px rgba(79,70,229,.08)" : "none",
        }}
      >
        {value || placeholder}
        {withCursor && (
          <Box
            component="span"
            sx={{
              display: "inline-block",
              width: "1px",
              height: 12,
              bgcolor: "#4F46E5",
              animation: "csBlink 1.1s steps(1) infinite",
            }}
          />
        )}
      </Box>
    </Box>
  );
}

function ScratchOptionCard({
  delay,
  onClick,
}: {
  delay: number;
  onClick: () => void;
}) {
  return (
    <Box
      onClick={onClick}
      role="button"
      tabIndex={0}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          onClick();
        }
      }}
      sx={{
        ...reveal(delay),
        position: "relative",
        display: "flex",
        flexDirection: "column",
        borderRadius: 3,
        overflow: "hidden",
        border: "1px solid #E2E8F0",
        bgcolor: "#FFFFFF",
        cursor: "pointer",
        transition:
          "transform .35s cubic-bezier(0.16, 1, 0.3, 1), box-shadow .35s, border-color .35s",
        boxShadow: "0 2px 10px rgba(15,23,42,.04)",
        "&:hover": {
          transform: "translateY(-6px)",
          borderColor: "#CBD5E1",
          boxShadow: "0 24px 48px -12px rgba(15,23,42,.12)",
        },
      }}
    >
      {/* ── Preview: mock form ───────────────────────── */}
      <Box
        sx={{
          position: "relative",
          minHeight: 280,
          p: 3,
          bgcolor: "#F8FAFC",
          background: "linear-gradient(160deg, #F8FAFC 0%, #F1F5F9 100%)",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          overflow: "hidden",
        }}
      >
        <Box
          sx={{
            width: "84%",
            maxWidth: 280,
            display: "flex",
            flexDirection: "column",
            gap: 1.5,
            p: 2.25,
            borderRadius: 2,
            bgcolor: "#FFFFFF",
            border: "1px solid #E2E8F0",
            boxShadow: "0 4px 16px rgba(15,23,42,.06)",
            transition: "transform .35s",
            ".MuiBox-root:hover > &": { transform: "scale(1.02)" },
          }}
        >
          <MockFormField
            label="Campaign name"
            placeholder="Summer Sale — Search"
            withCursor
          />

          <Box>
            <Typography
              sx={{
                fontSize: 9,
                fontWeight: 700,
                letterSpacing: "0.08em",
                textTransform: "uppercase",
                color: "#94A3B8",
                mb: 0.75,
              }}
            >
              Platforms
            </Typography>
            <Box sx={{ display: "flex", gap: 0.75, flexWrap: "wrap" }}>
              <Box
                component="span"
                sx={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 0.5,
                  px: 1,
                  py: 0.4,
                  borderRadius: 1,
                  bgcolor: "#EFF6FF",
                  color: "#1D4ED8",
                  fontSize: 10.5,
                  fontWeight: 700,
                }}
              >
                <Box
                  component="span"
                  sx={{
                    width: 5,
                    height: 5,
                    borderRadius: "50%",
                    bgcolor: "#3B82F6",
                  }}
                />
                Google Ads
              </Box>
              <Box
                component="span"
                sx={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 0.5,
                  px: 1,
                  py: 0.4,
                  borderRadius: 1,
                  bgcolor: "#F1F5F9",
                  color: "#64748B",
                  fontSize: 10.5,
                  fontWeight: 700,
                }}
              >
                <Box
                  component="span"
                  sx={{
                    width: 5,
                    height: 5,
                    borderRadius: "50%",
                    bgcolor: "#94A3B8",
                  }}
                />
                Meta Ads
              </Box>
            </Box>
          </Box>

          <Box sx={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 1 }}>
            <MockFormField label="Daily budget" value="$50" />
            <MockFormField label="Bid strategy" value="Max clicks" />
          </Box>
        </Box>
      </Box>

      {/* ── Content ──────────────────────────────────── */}
      <Box
        sx={{
          p: 3,
          pt: 2.75,
          display: "flex",
          flexDirection: "column",
          flex: 1,
        }}
      >
        <Typography
          sx={{
            fontSize: 10.5,
            fontWeight: 800,
            letterSpacing: "0.1em",
            textTransform: "uppercase",
            color: "#64748B",
            mb: 1,
          }}
        >
          Full manual control
        </Typography>
        <Typography
          component="h3"
          sx={{
            fontSize: 20,
            fontWeight: 800,
            letterSpacing: "-0.02em",
            color: "#0F172A",
            lineHeight: 1.25,
          }}
        >
          Build from scratch
        </Typography>
        <Typography
          sx={{
            mt: 1.25,
            fontSize: 13,
            color: "#64748B",
            lineHeight: 1.65,
          }}
        >
          Configure every field yourself — platform, budget, bidding, targeting,
          copy, and creative. Complete control from the first step.
        </Typography>
        <Typography
          sx={{
            mt: 2,
            fontSize: 11.5,
            color: "#94A3B8",
            fontStyle: "italic",
            lineHeight: 1.5,
          }}
        >
          Best if you already know the campaign structure you want to build.
        </Typography>

        <Box sx={{ flex: 1 }} />

        <Button
          fullWidth
          variant="outlined"
          endIcon={
            <ArrowForwardRoundedIcon
              sx={{
                fontSize: 16,
                transition: "transform .25s",
                ".MuiButton-root:hover &": { transform: "translateX(3px)" },
              }}
            />
          }
          onClick={(e) => {
            e.stopPropagation();
            onClick();
          }}
          sx={{
            mt: 3,
            minHeight: 46,
            borderRadius: 1.5,
            textTransform: "none",
            fontWeight: 700,
            fontSize: 13.5,
            borderColor: "#E2E8F0",
            color: "#334155",
            "&:hover": {
              borderColor: "#CBD5E1",
              bgcolor: "#F8FAFC",
            },
          }}
        >
          Open campaign builder
        </Button>
      </Box>
    </Box>
  );
}

/* ========================================================================== */
/*  AI draft resume bar                                                       */
/* ========================================================================== */

function AiDraftResumeBar({
  latestDraft,
  providerDrafts,
  onContinue,
}: {
  latestDraft: LatestAiCampaignDraft;
  providerDrafts: Array<[string, any]>;
  onContinue: () => void;
}) {
  const aiBlueprint = latestDraft.aiCampaignDraft?.blueprint;
  const campaignName =
    aiBlueprint?.campaignDefaults?.campaignName ||
    aiBlueprint?.businessProfile?.businessName ||
    "Your AI campaign plan";

  return (
    <Box
      sx={{
        position: "relative",
        borderRadius: 2.5,
        overflow: "hidden",
        p: "1px",
        background:
          "linear-gradient(135deg, #C7D2FE 0%, #DDD6FE 50%, #C7D2FE 100%)",
        mb: 3,
      }}
    >
      <Box
        sx={{
          borderRadius: 2.4,
          bgcolor: "#FFFFFF",
          background: "linear-gradient(135deg, #FFFFFF 0%, #FAFBFF 100%)",
          p: { xs: 2.25, md: 2.5 },
          position: "relative",
        }}
      >
        <Box
          sx={{
            position: "absolute",
            right: -50,
            top: -50,
            width: 140,
            height: 140,
            borderRadius: "50%",
            background:
              "radial-gradient(circle, rgba(79,70,229,.09) 0%, transparent 70%)",
            pointerEvents: "none",
          }}
        />

        <Box
          sx={{
            position: "relative",
            display: "flex",
            flexDirection: { xs: "column", md: "row" },
            alignItems: { md: "center" },
            gap: 2,
          }}
        >
          <Box sx={{ display: "flex", gap: 1.75, minWidth: 0, flex: 1 }}>
            <Box
              sx={{
                width: 44,
                height: 44,
                borderRadius: 1.5,
                flexShrink: 0,
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                bgcolor: "#4F46E5",
                color: "#FFFFFF",
                boxShadow: "0 3px 10px rgba(79,70,229,.3)",
                position: "relative",
                "&::after": {
                  content: '""',
                  position: "absolute",
                  inset: -3,
                  borderRadius: 2,
                  border: "2px solid rgba(79,70,229,.18)",
                  animation: "csPulse 2.2s ease-in-out infinite",
                },
              }}
            >
              <AutoAwesomeRoundedIcon sx={{ fontSize: 22 }} />
            </Box>

            <Box sx={{ minWidth: 0, flex: 1 }}>
              <Box
                sx={{
                  display: "flex",
                  alignItems: "center",
                  gap: 0.75,
                  mb: 0.5,
                }}
              >
                <Typography
                  sx={{
                    fontSize: 10,
                    fontWeight: 800,
                    letterSpacing: "0.1em",
                    textTransform: "uppercase",
                    color: "#4F46E5",
                  }}
                >
                  Resume saved draft
                </Typography>
                <VerifiedRoundedIcon sx={{ fontSize: 11, color: "#4F46E5" }} />
              </Box>
              <Typography
                sx={{
                  fontSize: 15,
                  fontWeight: 800,
                  color: "#0F172A",
                  letterSpacing: "-0.01em",
                  overflowWrap: "anywhere",
                  lineHeight: 1.3,
                }}
              >
                {campaignName}
              </Typography>
              <Box
                sx={{
                  mt: 1,
                  display: "flex",
                  flexWrap: "wrap",
                  gap: 0.6,
                }}
              >
                {aiBlueprint?.businessProfile?.businessName && (
                  <Box
                    component="span"
                    sx={{
                      px: 0.9,
                      py: 0.25,
                      borderRadius: 999,
                      bgcolor: "#F8FAFC",
                      border: "1px solid #E2E8F0",
                      fontSize: 10.5,
                      fontWeight: 600,
                      color: "#475569",
                    }}
                  >
                    {aiBlueprint.businessProfile.businessName}
                  </Box>
                )}
                {aiBlueprint?.strategy?.primaryGoal && (
                  <Box
                    component="span"
                    sx={{
                      display: "inline-flex",
                      alignItems: "center",
                      gap: 0.4,
                      px: 0.9,
                      py: 0.25,
                      borderRadius: 999,
                      bgcolor: "#F8FAFC",
                      border: "1px solid #E2E8F0",
                      fontSize: 10.5,
                      fontWeight: 600,
                      color: "#475569",
                    }}
                  >
                    <InsightsRoundedIcon sx={{ fontSize: 11 }} />
                    {aiBlueprint.strategy.primaryGoal.replaceAll("_", " ")}
                  </Box>
                )}
                {providerDrafts.map(([provider]) => (
                  <Box
                    key={provider}
                    component="span"
                    sx={{
                      px: 0.9,
                      py: 0.25,
                      borderRadius: 999,
                      bgcolor:
                        provider === "googleAds" ? "#EFF6FF" : "#EEF2FF",
                      color:
                        provider === "googleAds" ? "#1D4ED8" : "#4338CA",
                      fontSize: 10.5,
                      fontWeight: 700,
                    }}
                  >
                    {provider === "googleAds" ? "Google Ads" : "Meta Ads"}
                  </Box>
                ))}
              </Box>
            </Box>
          </Box>

          <Button
            variant="contained"
            disableElevation
            onClick={onContinue}
            endIcon={<ArrowForwardRoundedIcon sx={{ fontSize: 15 }} />}
            sx={{
              textTransform: "none",
              fontWeight: 700,
              fontSize: 13,
              borderRadius: 1.5,
              px: 2.25,
              py: 1,
              bgcolor: "#4F46E5",
              boxShadow: "0 2px 8px rgba(79,70,229,.25)",
              whiteSpace: "nowrap",
              flexShrink: 0,
              "&:hover": {
                bgcolor: "#4338CA",
                boxShadow: "0 4px 12px rgba(79,70,229,.35)",
              },
            }}
          >
            Continue draft
          </Button>
        </Box>
      </Box>
    </Box>
  );
}

/* ========================================================================== */
/*  Main page                                                                 */
/* ========================================================================== */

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
        if (!token)
          throw new Error("Sign in again to load your saved AI campaign draft.");
        const response = await fetch(
          `${API_BASE_URL}/api/onboarding/runs/latest-ai-campaign-draft`,
          {
            headers: {
              Authorization: `Bearer ${token}`,
              Accept: "application/json",
            },
            cache: "no-store",
          },
        );
        const payload = (await response
          .json()
          .catch(() => ({}))) as LatestAiCampaignDraftResponse;
        if (!response.ok || !payload.success)
          throw new Error(
            payload.message || "Unable to load the saved AI campaign draft.",
          );
        if (active) setLatestDraft(payload.run ?? null);
      } catch (error) {
        if (active)
          setLatestDraftError(
            error instanceof Error
              ? error.message
              : "Unable to load the saved AI campaign draft.",
          );
      } finally {
        if (active) setLatestDraftLoading(false);
      }
    };
    void loadLatestDraft();
    return () => {
      active = false;
    };
  }, [getToken, isLoaded, isSignedIn]);

  const aiDraft = latestDraft?.aiCampaignDraft;
  const normalizeStartProvider = (value: string): "googleAds" | "metaAds" | null => {
    if (value === "google" || value === "googleAds") return "googleAds";
    if (value === "meta" || value === "metaAds") return "metaAds";
    return null;
  };
  const draftCompleted = Boolean(latestDraft?.aiCampaignDraftConsumption?.completedAt);
  const rawExpectedProviders = latestDraft?.aiCampaignDraftConsumption?.expectedProviders?.length
    ? latestDraft.aiCampaignDraftConsumption.expectedProviders
    : latestDraft?.selectedProviders ?? [];
  const expectedAiProviders = Array.from(
    new Set(
      rawExpectedProviders
        .map(normalizeStartProvider)
        .filter((provider): provider is "googleAds" | "metaAds" => provider !== null),
    ),
  );
  const providerDrafts = draftCompleted
    ? []
    : Object.entries(aiDraft?.providerDrafts?.providers ?? {}).filter(([provider, draft]) => {
      const normalized = normalizeStartProvider(provider);
      if (!normalized || !draft) return false;
      if (expectedAiProviders.length > 0 && !expectedAiProviders.includes(normalized)) return false;
      if (["NOT_SELECTED", "NOT_RECOMMENDED", "BLOCKED", "PREVIEW_ONLY"].includes(String(draft.status ?? "").toUpperCase())) return false;
      const consumptionStatus = latestDraft?.aiCampaignDraftConsumption?.providers?.[normalized]?.status;
      return !consumptionStatus || consumptionStatus === "AVAILABLE";
    });
  const hasAiDraft = !latestDraftLoading && Boolean(latestDraft && providerDrafts.length > 0);

  const continueWithAiDraft = () => {
    if (!latestDraft?.runId) return;
    router.push(
      `/dashboard/campaigns/new?aiDraftRunId=${encodeURIComponent(latestDraft.runId)}`,
    );
  };

  return (
    <>
      <GlobalStyles styles={GLOBAL_ANIMATIONS} />
      <Container
        maxWidth="md"
        sx={{
          px: { xs: 2, sm: 3 },
          py: { xs: 3, sm: 4, md: 5 },
        }}
      >
        {/* ── Back link ────────────────────────────────── */}
        <Box sx={{ ...reveal(0), mb: 3 }}>
          <Box
            component={Link}
            href="/dashboard/campaigns"
            sx={{
              display: "inline-flex",
              alignItems: "center",
              gap: 0.75,
              px: 1,
              py: 0.5,
              ml: -1,
              borderRadius: 1,
              fontSize: 12,
              fontWeight: 600,
              color: "#64748B",
              textDecoration: "none",
              transition: "background-color .15s, color .15s",
              "&:hover": { bgcolor: "#F1F5F9", color: "#0F172A" },
            }}
          >
            <ArrowBackRoundedIcon sx={{ fontSize: 15 }} />
            All campaigns
          </Box>
        </Box>

        {/* ── Compact hero ─────────────────────────────── */}
        <Box
          sx={{
            ...reveal(60),
            textAlign: "center",
            mb: 4,
            maxWidth: 560,
            mx: "auto",
          }}
        >
          <Typography
            component="h1"
            sx={{
              fontSize: { xs: 24, sm: 30 },
              fontWeight: 800,
              letterSpacing: "-0.035em",
              color: "#0F172A",
              lineHeight: 1.15,
            }}
          >
            Create a campaign
          </Typography>
          <Typography
            sx={{
              mt: 1.25,
              fontSize: 14,
              color: "#64748B",
              lineHeight: 1.65,
            }}
          >
            Two ways to build. Pick the one that matches how you work — you can
            review everything before launch.
          </Typography>
        </Box>

        {/* ── AI draft loading ─────────────────────────── */}
        {latestDraftLoading && (
          <Box
            sx={{
              ...reveal(120),
              mb: 3,
              p: 2.5,
              borderRadius: 2.5,
              border: "1px solid #E2E8F0",
              bgcolor: "#FFFFFF",
              display: "flex",
              alignItems: "center",
              gap: 2,
            }}
          >
            <Skeleton variant="rounded" width={44} height={44} />
            <Box sx={{ flex: 1 }}>
              <Skeleton variant="text" width={140} height={12} />
              <Skeleton
                variant="text"
                width="45%"
                height={20}
                sx={{ mt: 0.5 }}
              />
            </Box>
            <Skeleton variant="rounded" width={140} height={40} />
          </Box>
        )}

        {/* ── AI draft resume bar ──────────────────────── */}
        {hasAiDraft && latestDraft && (
          <Box sx={reveal(120)}>
            <AiDraftResumeBar
              latestDraft={latestDraft}
              providerDrafts={providerDrafts}
              onContinue={continueWithAiDraft}
            />
          </Box>
        )}

        {latestDraftError && (
          <Typography
            sx={{
              ...reveal(120),
              fontSize: 12,
              color: "#64748B",
              textAlign: "center",
              mb: 3,
            }}
          >
            {latestDraftError}
          </Typography>
        )}

        {/* ── Divider between draft and new ────────────── */}
        {hasAiDraft && (
          <Box
            sx={{
              ...reveal(160),
              display: "flex",
              alignItems: "center",
              gap: 2,
              mb: 3,
            }}
          >
            <Box sx={{ flex: 1, height: "1px", bgcolor: "#E2E8F0" }} />
            <Typography
              sx={{
                fontSize: 10.5,
                fontWeight: 700,
                letterSpacing: "0.14em",
                textTransform: "uppercase",
                color: "#64748B",
              }}
            >
              Or start a new campaign
            </Typography>
            <Box sx={{ flex: 1, height: "1px", bgcolor: "#E2E8F0" }} />
          </Box>
        )}

        {/* ── Two option cards ─────────────────────────── */}
        <Box
          sx={{
            display: "grid",
            gridTemplateColumns: { xs: "1fr", md: "1fr 1fr" },
            gap: 3,
            alignItems: "stretch",
          }}
        >
          <TemplateOptionCard
            isRecommended
            delay={hasAiDraft ? 200 : 120}
            onClick={() => router.push("/dashboard/campaigns/template-picker")}
          />
          <ScratchOptionCard
            delay={hasAiDraft ? 260 : 180}
            onClick={() => router.push("/dashboard/campaigns/new")}
          />
        </Box>

        {/* ── Helper note ──────────────────────────────── */}
        <Box
          sx={{
            ...reveal(hasAiDraft ? 340 : 260),
            mt: 4,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            gap: 1.25,
          }}
        >
          <Box
            sx={{
              width: 24,
              height: 24,
              borderRadius: 1,
              bgcolor: "#EEF2FF",
              color: "#4F46E5",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              flexShrink: 0,
            }}
          >
            <AutoFixHighRoundedIcon sx={{ fontSize: 13 }} />
          </Box>
          <Typography sx={{ fontSize: 12.5, color: "#64748B" }}>
            Not sure? Start with a template — you can always switch to full
            manual control later.
          </Typography>
        </Box>
      </Container>
    </>
  );
}