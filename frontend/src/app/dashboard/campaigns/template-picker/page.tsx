"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useAuth } from "@clerk/nextjs";
import { useRouter } from "next/navigation";
import AiProcessingDisclosure from "@/components/ai-processing-disclosure";
import {
  loadAiDecisionEvents,
  recordAiDecisionEvent,
  type AiDecisionEventPayload,
} from "@/lib/ai-decision-events";
import {
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  Chip,
  CircularProgress,
  Collapse,
  Container,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Divider,
  IconButton,
  InputAdornment,
  Skeleton,
  Snackbar,
  Stack,
  Tab,
  Tabs,
  TextField,
  Tooltip,
  Typography,
  ThemeProvider,
} from "@mui/material";
import { alpha, createTheme, useTheme } from "@mui/material/styles";
import useMediaQuery from "@mui/material/useMediaQuery";
import SearchRoundedIcon from "@mui/icons-material/SearchRounded";
import ArrowForwardRoundedIcon from "@mui/icons-material/ArrowForwardRounded";
import ArrowBackRoundedIcon from "@mui/icons-material/ArrowBackRounded";
import AutoAwesomeRoundedIcon from "@mui/icons-material/AutoAwesomeRounded";
import BusinessRoundedIcon from "@mui/icons-material/BusinessRounded";
import GoogleIcon from "@mui/icons-material/Google";
import FacebookRoundedIcon from "@mui/icons-material/FacebookRounded";
import LanguageRoundedIcon from "@mui/icons-material/LanguageRounded";
import TuneRoundedIcon from "@mui/icons-material/TuneRounded";
import VisibilityRoundedIcon from "@mui/icons-material/VisibilityRounded";
import CloseRoundedIcon from "@mui/icons-material/CloseRounded";
import CheckCircleRoundedIcon from "@mui/icons-material/CheckCircleRounded";
import ContentCopyRoundedIcon from "@mui/icons-material/ContentCopyRounded";
import CheckRoundedIcon from "@mui/icons-material/CheckRounded";
import ExpandMoreRoundedIcon from "@mui/icons-material/ExpandMoreRounded";
import RefreshRoundedIcon from "@mui/icons-material/RefreshRounded";
import * as personalizers from "@/features/campaign-template-picker/campaign-template-personalization";
import { saveTemplateHandoff, prepareTemplateHandoff, truncateSafe, getTemplateCreativeFormats } from "@/features/campaign-template-picker/campaign-template-handoff";
import { assessTemplateBusinessFit, type TemplateBusinessFitAssessment, type TemplateFitProfileInput } from "@/features/campaign-template-picker/campaign-template-fit";
import { fetchCampaignTemplates } from "@/lib/campaign-template-api";
import {
  CAMPAIGN_TEMPLATE_INDUSTRY_LABELS,
  type CampaignStarterTemplate,
  type CampaignTemplateIndustry,
  type CampaignTemplateObjective,
  type CampaignTemplateProvider,
  type CampaignTemplatePersonalizationData,
  type CampaignTemplateMarketingPlaybook,
  type CampaignTemplateRecommendation,
  type CampaignTemplatePersonalizationField,
  type CampaignTemplatePersonalizationProvenance,
  type CampaignTemplatePersonalizationSuggestion,
  type CampaignTemplatePersonalizationSuggestionsResponse,
} from "@/features/campaign-template-picker/campaign-template-picker.types";

import { TemplateAdPreviewGallery } from "@/features/campaign-template-picker/template-ad-preview-gallery";

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

const GOAL_OPTIONS: Array<{ value: CampaignTemplateObjective | "ALL"; label: string }> = [
  { value: "ALL", label: "All goals" },
  { value: "LEADS", label: "Leads" },
  { value: "SALES", label: "Sales" },
  { value: "WEBSITE_TRAFFIC", label: "Website traffic" },
  { value: "AWARENESS", label: "Awareness" },
  { value: "ENGAGEMENT", label: "Engagement" },
  { value: "APP_PROMOTION", label: "App promotion" },
];

const OBJECTIVE_LABELS: Record<string, string> = {
  SALES: "Sales",
  LEADS: "Leads",
  WEBSITE_TRAFFIC: "Website traffic",
  AWARENESS: "Awareness",
  ENGAGEMENT: "Engagement",
  APP_PROMOTION: "App promotion",
};


// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

interface SavedBusinessProfile {
  businessName?: string;
  industry?: { code?: string; label?: string };
  businessModel?: "STORE_FRONT" | "SERVICE_AREA" | "HYBRID" | "ONLINE_ONLY";
  websiteUrl?: string;
  countryCode?: string;
  address?: { locality?: string; administrativeArea?: string; countryCode?: string };
  serviceAreas?: string[];
  description?: string;
  marketingContext?: {
    productOrService?: string;
    targetCustomer?: string;
    differentiator?: string;
    workflow?: string;
  };
}

interface BusinessProfileApiResponse {
  profile?: SavedBusinessProfile | null;
}

interface SavedTemplateFinderContext {
  businessName: string;
  businessDescription: string;
  websiteUrl: string;
  personalization: {
    productOrService: string;
    targetCustomer: string;
    differentiator: string;
    workflow: string;
    offer: string;
    locationOverride: string;
  };
}

interface TemplateFinderContextApiResponse {
  success?: boolean;
  context?: SavedTemplateFinderContext | null;
  message?: string;
}

type ProfileStatus = "LOADING" | "LOADED" | "MISSING" | "ERROR";
type ToastState = { msg: string; severity: "success" | "error" | "info" | "warning" } | null;

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function withAlpha(hex: string, a: number): string {
  const h = (hex || "").replace("#", "");
  if (h.length !== 6) return hex;
  return `#${h}${Math.round(a * 255).toString(16).padStart(2, "0")}`;
}

function safeArray<T>(v: T[] | undefined | null): T[] {
  return Array.isArray(v) ? v : [];
}

function formatBusinessModel(v?: SavedBusinessProfile["businessModel"]): string {
  switch (v) {
    case "STORE_FRONT": return "physical storefront";
    case "SERVICE_AREA": return "service-area business";
    case "HYBRID": return "online and physical business";
    case "ONLINE_ONLY": return "online-only business";
    default: return "";
  }
}

function buildBusinessProfileContext(p: SavedBusinessProfile): string {
  const location = [
    p.address?.locality,
    p.address?.administrativeArea,
  ].filter(Boolean).join(", ");
  const model = formatBusinessModel(p.businessModel);
  const serviceAreas = safeArray(p.serviceAreas).filter(Boolean).slice(0, 8);
  return truncateSafe(
    [
      p.description?.trim() ? truncateSafe(p.description.trim(), 220) : "",
      p.marketingContext?.productOrService?.trim() ? `Products or services: ${p.marketingContext.productOrService.trim()}.` : "",
      p.marketingContext?.targetCustomer?.trim() ? `Target customers: ${p.marketingContext.targetCustomer.trim()}.` : "",
      p.marketingContext?.differentiator?.trim() ? `Differentiator: ${p.marketingContext.differentiator.trim()}.` : "",
      p.marketingContext?.workflow?.trim() ? `Customer workflow: ${p.marketingContext.workflow.trim()}.` : "",
      p.industry?.label ? `Industry: ${p.industry.label.trim()}.` : "",
      model ? `Business model: ${model}.` : "",
      location ? `Business location: ${location}.` : "",
      serviceAreas.length ? `Service areas: ${serviceAreas.join(", ")}.` : "",
    ].filter(Boolean).join(" "),
    500,
  );
}

function getSavedProfileLocation(profile: SavedBusinessProfile | null): string {
  if (!profile) return "";
  return [profile.address?.locality, profile.address?.administrativeArea]
    .filter(Boolean)
    .join(", ");
}

function getSavedProfileServiceAreas(profile: SavedBusinessProfile | null): string[] {
  return safeArray(profile?.serviceAreas)
    .map((value) => value.trim())
    .filter(Boolean)
    .slice(0, 8);
}

function personalizeTemplateCopy(value: string, businessName?: string): string {
  return personalizers.personalizeCampaignTemplateCopy(value, {
    profile: { businessName },
  });
}

function trackEvent(name: string, props?: Record<string, unknown>) {
  if (typeof window === "undefined") return;
  try {
    window.dispatchEvent(
      new CustomEvent("adsyntra:event", { detail: { name, props, ts: Date.now() } }),
    );
  } catch {
    /* noop */
  }
}

// ---------------------------------------------------------------------------
// Creative artwork (title-case labels, guarded)
// ---------------------------------------------------------------------------

function TemplateCreativeArtwork({
  template,
  businessName,
  compact = false,
  onClick,
}: {
  template: CampaignStarterTemplate;
  businessName?: string;
  compact?: boolean;
  onClick?: () => void;
}) {
  const c = template.creative;
  if (!c) {
    return (
      <Box className="template-artwork-empty" sx={{ p: 2, borderRadius: 3, border: "1px dashed", borderColor: "divider", textAlign: "center" }}>
        <Typography variant="caption" color="text.secondary">Preview unavailable for this template</Typography>
      </Box>
    );
  }

  const brand = businessName?.trim() || "[Brand Name]";
  const bg = c.backgroundColor || "#f5f6f8";
  const accent = c.accentColor || "#B8873B";
  const text = c.textColor || "#111827";
  const ratioCss = (c.aspectRatio || "4:5").replace(":", " / ");
  const conceptLabel = c.layout === "PRODUCT_HERO"
    ? "THE PRODUCT EDIT"
    : c.layout === "SERVICE_IN_ACTION"
      ? "SERVICE THAT SHOWS UP"
      : c.layout === "LEARNING_MOMENT"
        ? "MAKE ROOM TO GROW"
        : c.layout === "PROPERTY_SHOWCASE"
          ? "A PLACE TO BELONG"
          : c.layout === "SOFTWARE_WORKFLOW"
            ? "WORK SMARTER"
            : c.layout === "VENUE_EXPERIENCE"
              ? "THE EXPERIENCE"
              : "MADE FOR YOUR BRAND";

  return (
    <div
      className={`template-artwork relative overflow-hidden rounded-2xl border border-solid border-[color:var(--mui-palette-divider)] ${onClick ? "cursor-pointer transition duration-200 hover:-translate-y-0.5 hover:shadow-lg" : ""}`}
      onClick={onClick}
      role={onClick ? "button" : undefined}
      tabIndex={onClick ? 0 : undefined}
      onKeyDown={onClick ? (e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          onClick();
        }
      } : undefined}
      aria-label={onClick ? `Preview ${template.name} creative` : undefined}
    >
      <Box
        sx={{
          position: "relative",
          height: compact ? 176 : "auto",
          minHeight: compact ? 176 : 320,
          aspectRatio: compact ? "auto" : ratioCss,
          overflow: "hidden",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          p: compact ? { xs: 2, sm: 2.5 } : 3,
          background: `radial-gradient(circle at 78% 28%, ${withAlpha(accent, 0.19)}, transparent 34%), linear-gradient(135deg, ${bg} 0%, #ffffff 58%, ${withAlpha(accent, 0.08)} 100%)`,
          color: text,
        }}
      >
        <Box sx={{ position: "absolute", width: "58%", aspectRatio: "1", borderRadius: "50%", right: "-13%", top: "-36%", border: `1px solid ${withAlpha(accent, 0.18)}`, boxShadow: `0 0 0 16px ${withAlpha(accent, 0.035)}, 0 0 0 34px ${withAlpha(accent, 0.025)}` }} />
        <Box sx={{ position: "absolute", right: "7%", bottom: "13%", width: "49%", height: "12%", borderRadius: "50%", background: `linear-gradient(90deg, transparent, ${withAlpha(accent, 0.22)}, transparent)`, filter: "blur(8px)" }} />
        {c.layout === "PRODUCT_HERO" ? (
          <Box
            sx={{
              position: "absolute", right: "13%", top: "24%", width: "25%", height: "57%", minHeight: 104,
              borderRadius: "15px 15px 20px 20px", border: `1px solid ${withAlpha(accent, 0.28)}`,
              background: `linear-gradient(110deg, #ffffff 0%, ${withAlpha(accent, 0.10)} 100%)`,
              boxShadow: "0 22px 38px rgba(26,35,55,.14), inset 5px 0 12px rgba(255,255,255,.9)",
              transform: "rotate(5deg)", display: "flex", alignItems: "center", justifyContent: "center", zIndex: 1,
            }}
          >
            <Box sx={{ position: "absolute", top: -9, width: "42%", height: 12, borderRadius: "5px 5px 2px 2px", bgcolor: accent, boxShadow: "0 3px 6px rgba(20,30,50,.12)" }} />
            <Box sx={{ width: "72%", textAlign: "center", px: 0.5 }}>
              <Box sx={{ width: 25, height: 25, mx: "auto", mb: 1, borderRadius: "50%", background: `linear-gradient(135deg, ${accent}, ${withAlpha(accent, 0.45)})`, boxShadow: `0 4px 12px ${withAlpha(accent, 0.22)}` }} />
              <Typography sx={{ fontSize: compact ? 8 : 10, lineHeight: 1.1, fontWeight: 900, letterSpacing: ".11em", color: text }}>
                {brand.length > 14 ? brand.slice(0, 14).toUpperCase() : brand.toUpperCase()}
              </Typography>
              <Box sx={{ height: 2, width: "70%", mx: "auto", mt: 0.8, borderRadius: 2, bgcolor: withAlpha(accent, 0.48) }} />
              <Typography sx={{ mt: 0.7, fontSize: 7, letterSpacing: ".08em", color: withAlpha(text, 0.58) }}>PRODUCT STORY</Typography>
            </Box>
          </Box>
        ) : (
          <Box
            sx={{
              position: "absolute", right: "8%", top: "23%", width: "39%", height: "58%",
              borderRadius: "18px", border: `1px solid ${withAlpha(accent, 0.24)}`,
              background: `linear-gradient(145deg, #ffffff 0%, ${withAlpha(accent, 0.12)} 100%)`,
              boxShadow: "0 22px 38px rgba(26,35,55,.13)",
              transform: "rotate(3deg)", zIndex: 1, p: 1.25,
              display: "flex", flexDirection: "column", justifyContent: "space-between",
            }}
          >
            <div className="flex items-center gap-1.5">
              <Box sx={{ width: 7, height: 7, borderRadius: "50%", bgcolor: accent }} />
              <Box sx={{ height: 3, width: "42%", borderRadius: 3, bgcolor: withAlpha(text, 0.3) }} />
            </div>
            <Box sx={{ display: "flex", alignItems: "center", justifyContent: "center", flex: 1 }}>
              <Box sx={{ width: "58%", aspectRatio: "1", borderRadius: c.layout === "PROPERTY_SHOWCASE" ? "18% 18% 5% 5%" : "50%", background: `linear-gradient(135deg, ${withAlpha(accent, 0.62)}, ${withAlpha(accent, 0.16)})`, boxShadow: `0 12px 24px ${withAlpha(accent, 0.16)}` }} />
            </Box>
            <Box>
              <Box sx={{ height: 4, width: "82%", borderRadius: 3, bgcolor: withAlpha(text, 0.55), mb: 0.7 }} />
              <Box sx={{ height: 3, width: "57%", borderRadius: 3, bgcolor: withAlpha(text, 0.24) }} />
            </Box>
          </Box>
        )}
        <Box sx={{ position: "absolute", right: "35%", top: "38%", width: "16%", height: "39%", borderRadius: "12px 12px 15px 15px", border: `1px solid ${withAlpha(accent, 0.2)}`, background: `linear-gradient(125deg, #fff, ${withAlpha(accent, 0.16)})`, boxShadow: "0 15px 24px rgba(26,35,55,.10)", transform: "rotate(-8deg)", zIndex: 0 }} />
        <div className="relative z-10 flex max-w-[64%] flex-col">
          <Typography sx={{ fontSize: compact ? 8 : 10, fontWeight: 900, letterSpacing: ".18em", color: accent }}>{conceptLabel}</Typography>
          <Typography sx={{ mt: 0.8, fontSize: compact ? 9 : 12, fontWeight: 800, letterSpacing: ".02em", opacity: 0.8 }}>{brand}</Typography>
          <Typography sx={{ mt: compact ? 1.2 : 2.2, maxWidth: "100%", fontSize: compact ? 21 : 34, lineHeight: 1.02, fontWeight: 900, letterSpacing: "-.055em" }}>
            {personalizeTemplateCopy(c.overlayHeadline, businessName)}
          </Typography>
          <Typography sx={{ mt: 1, maxWidth: "94%", fontSize: compact ? 10 : 14, lineHeight: 1.45, opacity: 0.75 }}>
            {personalizeTemplateCopy(c.overlaySupport, businessName)}
          </Typography>
        </div>
        <div className="relative z-10 mt-auto flex items-center justify-between gap-2 pt-3">
          <span className="inline-flex items-center rounded-full px-3 py-1.5 text-[10px] font-extrabold text-white shadow-sm" style={{ backgroundColor: accent }}>{c.cta}</span>
          <span
            className="rounded-full border px-2.5 py-1 text-[9px] font-bold tracking-wide backdrop-blur"
            style={{
              borderColor: withAlpha(text, 0.16),
              backgroundColor: "rgba(255,255,255,0.72)",
              color: withAlpha(text, 0.78),
            }}
          >
            {compact ? c.aspectRatio : "CREATIVE CONCEPT"}
          </span>
        </div>
      </Box>
      <Box
        className="flex items-center justify-between gap-3"
        sx={{
          px: 1.75,
          py: 1,
          bgcolor: "background.paper",
          borderTop: "1px solid",
          borderColor: "divider",
        }}
      >
        <Typography variant="caption" fontWeight={750} color="text.secondary">
          {compact ? c.style : "Visual direction"}
        </Typography>
        <Typography variant="caption" color="text.secondary" sx={{ textAlign: "right", fontWeight: 600 }}>
          {compact ? "Click to preview" : `${c.aspectRatio} · ${c.style}`}
        </Typography>
      </Box>
    </div>
  );
}

function TemplateFinderSteps({ activeStep }: { activeStep: 1 | 2 }) {
  const steps = [
    { num: 1, label: "Business details" },
    { num: 2, label: "Choose template" },
    { num: 3, label: "Customize & launch" },
  ] as const;
  return (
    <Stack direction="row" spacing={1} useFlexGap flexWrap="wrap" alignItems="center" aria-label="Template Finder progress">
      {steps.map((step, index) => {
        const done = step.num < activeStep;
        const current = step.num === activeStep;
        return (
          <Stack key={step.num} direction="row" alignItems="center" spacing={0.75}>
            <Box
              sx={{
                display: "inline-flex",
                alignItems: "center",
                gap: 0.75,
                px: 1.15,
                py: 0.45,
                borderRadius: 99,
                border: "1px solid",
                borderColor: current ? "primary.main" : done ? "success.main" : "divider",
                bgcolor: (theme) => current
                  ? alpha(theme.palette.primary.main, theme.palette.mode === "dark" ? 0.18 : 0.1)
                  : done
                    ? alpha(theme.palette.success.main, theme.palette.mode === "dark" ? 0.14 : 0.08)
                    : "transparent",
              }}
            >
              <Box
                sx={{
                  width: 18,
                  height: 18,
                  borderRadius: "50%",
                  display: "grid",
                  placeItems: "center",
                  fontSize: 11,
                  fontWeight: 800,
                  bgcolor: current ? "primary.main" : done ? "success.main" : "action.selected",
                  color: current || done ? "#fff" : "text.secondary",
                }}
              >
                {done ? <CheckRoundedIcon sx={{ fontSize: 12 }} /> : step.num}
              </Box>
              <Typography
                variant="caption"
                fontWeight={current ? 800 : 650}
                color={current ? "text.primary" : done ? "success.main" : "text.secondary"}
              >
                {step.label}
              </Typography>
            </Box>
            {index < steps.length - 1 && (
              <Box sx={{ width: 12, height: 1, bgcolor: "divider", display: { xs: "none", sm: "block" } }} />
            )}
          </Stack>
        );
      })}
    </Stack>
  );
}

function TemplateCardSkeleton() {
  return (
    <Card variant="outlined" sx={{ borderRadius: 3, height: "100%" }}>
      <Skeleton variant="rectangular" sx={{ m: 1.5, mb: 0, borderRadius: 2, aspectRatio: "4/5", height: "auto" }} />
      <CardContent sx={{ p: 2.5 }}>
        <Stack direction="row" spacing={1} sx={{ mb: 1.5 }}>
          <Skeleton variant="rounded" width={60} height={24} />
          <Skeleton variant="rounded" width={80} height={24} />
        </Stack>
        <Skeleton variant="text" width="80%" height={32} />
        <Skeleton variant="text" width="100%" />
        <Skeleton variant="text" width="60%" />
        <Stack direction="row" spacing={1} sx={{ mt: 2 }}>
          <Skeleton variant="rounded" width={60} height={24} />
          <Skeleton variant="rounded" width={60} height={24} />
        </Stack>
        <Stack direction="row" spacing={1} sx={{ mt: 2.5 }}>
          <Skeleton variant="rounded" width={100} height={40} />
          <Skeleton variant="rounded" sx={{ flex: 1 }} height={40} />
        </Stack>
      </CardContent>
    </Card>
  );
}

// ---------------------------------------------------------------------------
// Copy block with clipboard
// ---------------------------------------------------------------------------

function CopyBlock({ label, value, multiline }: { label: string; value: string; multiline?: boolean }) {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    try {
      if (navigator?.clipboard?.writeText) {
        await navigator.clipboard.writeText(value);
      } else {
        // Fallback
        const ta = document.createElement("textarea");
        ta.value = value;
        document.body.appendChild(ta);
        ta.select();
        document.execCommand("copy");
        document.body.removeChild(ta);
      }
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      /* noop */
    }
  };

  return (
    <div className="rounded-lg border border-solid border-[color:var(--mui-palette-divider)] p-3">
      <div className="flex items-center justify-between gap-2 mb-1">
        <Typography variant="caption" color="text.secondary" fontWeight={700}>
          {label}
        </Typography>
        <Tooltip title={copied ? "Copied" : "Copy to clipboard"}>
          <IconButton size="small" onClick={handleCopy} aria-label={`Copy ${label}`}>
            {copied ? <CheckRoundedIcon fontSize="small" color="success" /> : <ContentCopyRoundedIcon fontSize="small" />}
          </IconButton>
        </Tooltip>
      </div>
      <Typography variant="body2" sx={{ whiteSpace: multiline ? "pre-line" : "normal", lineHeight: 1.65 }}>
        {value || "—"}
      </Typography>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Preview dialog
// ---------------------------------------------------------------------------

function MarketingPlaybookPreview({
  playbook,
  fitAssessment,
}: {
  playbook: CampaignTemplateMarketingPlaybook;
  fitAssessment?: TemplateBusinessFitAssessment;
}) {
  const providerRows = [
    ...(playbook.providerPlans.googleAds ? [{
      provider: "Google Ads",
      availability: playbook.providerPlans.googleAds.availability,
      summary: playbook.providerPlans.googleAds.campaignType.replace(/_/g, " "),
      limitation: "",
    }] : []),
    ...(playbook.providerPlans.metaAds ? [{
      provider: "Meta Ads",
      availability: playbook.providerPlans.metaAds.availability,
      summary: playbook.providerPlans.metaAds.objective.replace(/_/g, " "),
      limitation: playbook.providerPlans.metaAds.limitation ?? "",
    }] : []),
  ];
  const primaryAudience = playbook.audienceSegments[0];
  const limitedProviders = providerRows.filter((row) => row.availability !== "SUPPORTED" || row.limitation);

  return (
    <Stack spacing={2.25}>
      <Box
        sx={{
          p: { xs: 2, sm: 2.5 },
          border: 1,
          borderColor: "divider",
          borderRadius: 3,
          bgcolor: "background.paper",
          backgroundImage: (theme) => theme.palette.mode === "dark"
            ? `linear-gradient(145deg, ${alpha(theme.palette.primary.main, 0.10)}, transparent 58%)`
            : `linear-gradient(145deg, ${alpha(theme.palette.primary.main, 0.055)}, transparent 62%)`,
        }}
      >
        <Stack direction="row" spacing={0.8} useFlexGap flexWrap="wrap" alignItems="center">
          <Chip size="small" color="primary" label={playbook.useCaseLabel} />
          <Chip size="small" variant="outlined" label={playbook.strategy.funnelStage.toLowerCase()} />
        </Stack>
        <Typography variant="overline" color="text.secondary" fontWeight={800} sx={{ display: "block", mt: 2, letterSpacing: ".09em" }}>
          THE STRATEGY
        </Typography>
        <Typography variant="h5" fontWeight={850} sx={{ mt: 0.25, letterSpacing: "-.025em", lineHeight: 1.25 }}>
          {playbook.strategy.businessProblem}
        </Typography>
        <Typography variant="body2" color="text.secondary" sx={{ mt: 1, lineHeight: 1.75, maxWidth: 900 }}>
          {playbook.strategy.whyThisFits}
        </Typography>

        <Box sx={{ display: "grid", gridTemplateColumns: { xs: "1fr", sm: primaryAudience ? "repeat(2, minmax(0, 1fr))" : "1fr" }, gap: 1.25, mt: 2.25 }}>
          <Box sx={{ p: 1.75, borderRadius: 2.5, bgcolor: "background.default", border: 1, borderColor: "divider" }}>
            <Typography variant="caption" color="text.secondary" fontWeight={850} sx={{ letterSpacing: ".06em" }}>
              CAMPAIGN OUTCOME
            </Typography>
            <Typography variant="body2" fontWeight={700} sx={{ mt: 0.6, lineHeight: 1.55 }}>
              {playbook.strategy.primaryAction}
            </Typography>
          </Box>
          {primaryAudience && (
            <Box sx={{ p: 1.75, borderRadius: 2.5, bgcolor: "background.default", border: 1, borderColor: "divider" }}>
              <Typography variant="caption" color="text.secondary" fontWeight={850} sx={{ letterSpacing: ".06em" }}>
                AUDIENCE FOCUS
              </Typography>
              <Typography variant="body2" fontWeight={750} sx={{ mt: 0.6 }}>{primaryAudience.label}</Typography>
              <Typography variant="body2" color="text.secondary" sx={{ mt: 0.25, lineHeight: 1.5 }}>{primaryAudience.intent}</Typography>
            </Box>
          )}
        </Box>
        {playbook.businessFit.businessModels.length > 0 && (
          <Stack direction="row" spacing={0.75} useFlexGap flexWrap="wrap" alignItems="center" sx={{ mt: 1.75 }}>
            <Typography variant="caption" color="text.secondary" fontWeight={800}>
              BUILT FOR:
            </Typography>
            {playbook.businessFit.businessModels.map((model) => (
              <Chip
                key={model}
                size="small"
                variant="outlined"
                label={model.replace(/_/g, " ").toLowerCase()}
              />
            ))}
          </Stack>
        )}
      </Box>

      {fitAssessment?.domainMismatch && (
        <Alert severity="warning" variant="outlined" sx={{ borderRadius: 2.5 }}>
          <Typography variant="body2" fontWeight={800}>{fitAssessment.domainMismatch.title}</Typography>
          <Typography variant="body2" sx={{ mt: 0.35, lineHeight: 1.6 }}>{fitAssessment.domainMismatch.summary}</Typography>
        </Alert>
      )}

      {playbook.mustCustomize?.length ? (
        <Box sx={{ p: 1.75, borderRadius: 2.5, border: 1, borderColor: "divider", bgcolor: "background.paper" }}>
          <Typography variant="subtitle2" fontWeight={850}>Must customize before launch</Typography>
          <Stack spacing={0.5} sx={{ mt: 0.75 }}>
            {playbook.mustCustomize.slice(0, 6).map((item) => (
              <Typography key={item} variant="body2" color="text.secondary">• {item}</Typography>
            ))}
          </Stack>
        </Box>
      ) : null}

      {playbook.budgetAndBiddingStarter && (
        <Box sx={{ p: 1.75, borderRadius: 2.5, border: 1, borderColor: "divider", bgcolor: "background.paper" }}>
          <Typography variant="subtitle2" fontWeight={850}>Bidding &amp; budget starting guidance</Typography>
          <Typography variant="body2" color="text.secondary" sx={{ mt: 0.6 }}>
            <strong>Google Ads:</strong> {playbook.budgetAndBiddingStarter.googleBidding}
          </Typography>
          <Typography variant="body2" color="text.secondary" sx={{ mt: 0.4 }}>
            <strong>Meta Ads:</strong> {playbook.budgetAndBiddingStarter.metaBidStrategy}
          </Typography>
          <Typography variant="caption" color="text.secondary" sx={{ display: "block", mt: 0.6, lineHeight: 1.55 }}>
            {playbook.budgetAndBiddingStarter.budgetNote}
            {playbook.budgetAndBiddingStarter.policyNote ? ` ${playbook.budgetAndBiddingStarter.policyNote}` : ""}
          </Typography>
        </Box>
      )}

      {playbook.businessFit.notSuitableFor.length > 0 && (
        <Box sx={{ p: 1.75, borderRadius: 2.5, border: 1, borderColor: "divider", bgcolor: "background.paper" }}>
          <Typography variant="subtitle2" fontWeight={850}>Not intended for</Typography>
          <Stack spacing={0.5} sx={{ mt: 0.75 }}>
            {playbook.businessFit.notSuitableFor.slice(0, 4).map((item) => (
              <Typography key={item} variant="body2" color="text.secondary">• {item}</Typography>
            ))}
          </Stack>
        </Box>
      )}

      {limitedProviders.length > 0 && (
        <Alert severity="warning" variant="outlined" sx={{ borderRadius: 2.5, alignItems: "flex-start", "& .MuiAlert-message": { py: 0.25 } }}>
          <Typography variant="body2" fontWeight={800}>Provider availability</Typography>
          {limitedProviders.map((row) => (
            <Typography key={row.provider} variant="body2" sx={{ mt: 0.35, lineHeight: 1.6 }}>
              <strong>{row.provider}:</strong> {row.availability === "PREVIEW_ONLY" ? "Planning and creative preview only. " : ""}{row.limitation || "Campaign launch is not supported in this workflow."}
            </Typography>
          ))}
        </Alert>
      )}

      <details className="rounded-xl border border-solid border-[color:var(--mui-palette-divider)] bg-[var(--mui-palette-background-paper)] p-4">
        <summary className="cursor-pointer select-none font-semibold">Explore strategy details</summary>
        <Stack spacing={2.5} sx={{ mt: 2.25 }}>
          <Box>
            <Typography variant="subtitle2" fontWeight={850}>When this template is a good fit</Typography>
            <Stack spacing={0.6} sx={{ mt: 0.8 }}>
              {playbook.strategy.whenToUse.slice(0, 3).map((value) => (
                <Typography key={value} variant="body2" color="text.secondary">• {value}</Typography>
              ))}
            </Stack>
            {playbook.strategy.whenNotToUse.length > 0 && (
              <>
                <Typography variant="subtitle2" fontWeight={850} sx={{ mt: 1.75 }}>When it may not fit</Typography>
                <Stack spacing={0.6} sx={{ mt: 0.8 }}>
                  {playbook.strategy.whenNotToUse.slice(0, 3).map((value) => (
                    <Typography key={value} variant="body2" color="text.secondary">• {value}</Typography>
                  ))}
                </Stack>
              </>
            )}
          </Box>

          {playbook.strategy.messageAngles.length > 0 && (
            <Box>
              <Typography variant="subtitle2" fontWeight={850}>Suggested message angles</Typography>
              <Box sx={{ display: "grid", gridTemplateColumns: { xs: "1fr", sm: "repeat(2, minmax(0, 1fr))" }, gap: 1, mt: 1 }}>
                {playbook.strategy.messageAngles.slice(0, 4).map((angle) => (
                  <Box key={angle.id} sx={{ p: 1.5, borderRadius: 2.5, bgcolor: "background.default", border: 1, borderColor: "divider" }}>
                    <Typography variant="body2" fontWeight={800}>{angle.label}</Typography>
                    <Typography variant="body2" color="text.secondary" sx={{ mt: 0.35, lineHeight: 1.55 }}>{angle.angle}</Typography>
                    {angle.proofRequired.length > 0 && (
                      <Typography variant="caption" color="text.secondary" sx={{ display: "block", mt: 0.8 }}>
                        Proof to confirm: {angle.proofRequired.join(" · ")}
                      </Typography>
                    )}
                  </Box>
                ))}
              </Box>
            </Box>
          )}

          <Box>
            <Typography variant="subtitle2" fontWeight={850}>Provider compatibility</Typography>
            <Box sx={{ display: "grid", gridTemplateColumns: { xs: "1fr", sm: "repeat(2, minmax(0, 1fr))" }, gap: 1, mt: 1 }}>
              {providerRows.map((row) => (
                <Box key={row.provider} sx={{ p: 1.5, borderRadius: 2.5, bgcolor: "background.default", border: 1, borderColor: "divider" }}>
                  <Stack direction="row" justifyContent="space-between" alignItems="center" spacing={1}>
                    <Typography variant="body2" fontWeight={800}>{row.provider}</Typography>
                    <Chip size="small" color={row.availability === "SUPPORTED" ? "success" : "warning"} label={row.availability.replace(/_/g, " ")} />
                  </Stack>
                  <Typography variant="body2" color="text.secondary" sx={{ mt: 0.6 }}>{row.summary}</Typography>
                </Box>
              ))}
            </Box>
          </Box>

          <Box>
            <Typography variant="subtitle2" fontWeight={850}>Creative direction</Typography>
            <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5, lineHeight: 1.6 }}>{playbook.creativePlan.concept}</Typography>
            <Typography variant="body2" sx={{ mt: 0.75, lineHeight: 1.6 }}>{playbook.creativePlan.copyApproach}</Typography>
            {playbook.creativePlan.formatRecommendations.slice(0, 4).map((value) => (
              <Typography key={value} variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>• {value}</Typography>
            ))}
          </Box>

          <Box sx={{ p: 1.5, borderRadius: 2.5, bgcolor: "background.default", border: 1, borderColor: "divider" }}>
            <Typography variant="caption" color="text.secondary" fontWeight={850}>MEASUREMENT GOAL</Typography>
            <Typography variant="body2" fontWeight={700} sx={{ mt: 0.5 }}>{playbook.measurement.primaryOutcome}</Typography>
          </Box>
          <Alert severity="info" variant="outlined" sx={{ borderRadius: 2.5 }}>
            Strategy guidance only. Final account settings and launch checks happen in Campaign Builder.
          </Alert>
        </Stack>
      </details>
    </Stack>
  );
}
function PreviewDialog({
  open,
  template,
  businessName,
  fitProfile,
  onClose,
  onUse,
}: {
  open: boolean;
  template: CampaignStarterTemplate | null;
  businessName?: string;
  fitProfile?: TemplateFitProfileInput | null;
  onClose: () => void;
  onUse: (t: CampaignStarterTemplate) => void;
}) {
  const theme = useTheme();
  const fullScreen = useMediaQuery(theme.breakpoints.down("sm"));
  const [tab, setTab] = useState(0);
  const creativeFormats = template ? getTemplateCreativeFormats(template) : [];
  const fitAssessment = useMemo(
    () => (template ? assessTemplateBusinessFit({ template, profile: fitProfile }) : null),
    [template, fitProfile],
  );
  const contentRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (open) contentRef.current?.scrollTo({ top: 0, left: 0 });
  }, [open, tab, template?.id]);

  return (
    <Dialog
      open={open}
      onClose={onClose}
      fullWidth
      maxWidth="lg"
      fullScreen={fullScreen}
      sx={{ "& .MuiDialog-paper": { borderRadius: { xs: 0, sm: 4 }, overflow: "hidden", backgroundImage: "none", boxShadow: "0 28px 90px rgba(15,23,42,.24)" } }}
    >
      {template && (
        <>
          <DialogTitle sx={{ px: { xs: 2, sm: 3 }, py: { xs: 2, sm: 2.5 }, pr: 7, background: theme.palette.mode === "dark" ? `linear-gradient(120deg, ${alpha(theme.palette.primary.main, 0.17)}, ${theme.palette.background.paper} 62%, ${alpha(theme.palette.secondary.main, 0.12)})` : `linear-gradient(120deg, ${alpha(theme.palette.primary.main, 0.075)}, #ffffff 58%, ${alpha(theme.palette.secondary.main, 0.07)})`, borderBottom: 1, borderColor: "divider" }}>
            <div className="mb-2 flex flex-wrap items-center gap-2">
              {template.id.startsWith("ai-custom-") && (
                <Chip
                  size="small"
                  color="primary"
                  variant="outlined"
                  icon={<AutoAwesomeRoundedIcon />}
                  label="AI generated starter · Review before launch"
                />
              )}
              <Chip size="small" color="primary" label={OBJECTIVE_LABELS[template.objective] ?? template.objective} />
              <Chip size="small" variant="outlined" label={CAMPAIGN_TEMPLATE_INDUSTRY_LABELS[template.industry]} />
              {template.providers?.includes("googleAds") && <Chip size="small" icon={<GoogleIcon />} label="Google Ads" variant="outlined" />}
              {template.providers?.includes("metaAds") && (
                <Chip
                  size="small"
                  icon={<FacebookRoundedIcon />}
                  label={template.marketingPlaybook?.providerPlans.metaAds?.availability === "SUPPORTED" ? "Meta Ads · Single Image" : "Meta Ads"}
                  variant="outlined"
                />
              )}
              {!template.providers?.includes("metaAds") && template.marketingPlaybook?.providerPlans.metaAds && (
                <Chip
                  size="small"
                  icon={<FacebookRoundedIcon />}
                  label={
                    template.marketingPlaybook.providerPlans.metaAds.availability === "PREVIEW_ONLY"
                      ? "Meta · preview only"
                      : template.marketingPlaybook.providerPlans.metaAds.availability === "SUPPORTED"
                        ? "Meta · supported"
                        : "Meta · unavailable"
                  }
                  color={template.marketingPlaybook.providerPlans.metaAds.availability === "PREVIEW_ONLY" ? "warning" : "default"}
                  variant="outlined"
                />
              )}
              {fitAssessment?.domainMismatch && (
                <Chip
                  size="small"
                  color="warning"
                  label={fitAssessment.domainMismatch.badgeLabel}
                />
              )}

            </div>
            <Typography component="div" variant="h5" fontWeight={900} sx={{ letterSpacing: "-.045em", lineHeight: 1.15 }}>{template.name}</Typography>
            <Typography variant="body2" color="text.secondary" sx={{ mt: 0.75, maxWidth: 780, lineHeight: 1.6 }}>{template.description}</Typography>
            <IconButton
              onClick={onClose}
              sx={{
                position: "absolute",
                right: 12,
                top: 12,
                bgcolor: (muiTheme) => alpha(muiTheme.palette.background.paper, 0.85),
                border: 1,
                borderColor: "divider",
                backdropFilter: "blur(8px)",
                "&:hover": { bgcolor: "background.paper" },
              }}
              aria-label="Close preview"
            >
              <CloseRoundedIcon />
            </IconButton>
          </DialogTitle>
          <Box sx={{ px: { xs: 1, sm: 3 }, borderBottom: 1, borderColor: "divider", bgcolor: "background.paper" }}>
            <Tabs
              value={tab}
              onChange={(_, v) => setTab(v)}
              variant="scrollable"
              scrollButtons="auto"
              sx={{
                minHeight: 56,
                "& .MuiTabs-indicator": { height: 3, borderRadius: "3px 3px 0 0" },
                "& .MuiTab-root": {
                  minHeight: 56,
                  px: 2.25,
                  textTransform: "none",
                  fontWeight: 750,
                  fontSize: 13,
                  borderRadius: "10px 10px 0 0",
                  transition: "background .18s ease",
                  "&.Mui-selected": {
                    color: "primary.main",
                    bgcolor: (theme) =>
                      alpha(theme.palette.primary.main, theme.palette.mode === "dark" ? 0.12 : 0.055),
                  },
                },
              }}
            >
              <Tab label="Ad previews" /><Tab label="Copy & keywords" /><Tab label="Formats & specs" />
              {template.marketingPlaybook && (
                <Tab label={template.marketingPlaybook.mustCustomize?.length ? `Strategy & checklist (${template.marketingPlaybook.mustCustomize.length})` : "Strategy"} />
              )}
            </Tabs>
          </Box>
          <DialogContent ref={contentRef} dividers sx={{ minWidth: 0, overflowX: "hidden", minHeight: { xs: 320, sm: 360 }, maxHeight: { sm: "68vh" }, p: { xs: 2, sm: 3 }, bgcolor: "background.default" }}>
            {fitAssessment?.domainMismatch && (
              <Alert severity="warning" variant="outlined" sx={{ mb: 2.5, borderRadius: 2.5 }}>
                <Typography variant="body2" fontWeight={850}>
                  {fitAssessment.domainMismatch.title}
                </Typography>
                <Typography variant="body2" sx={{ mt: 0.4, lineHeight: 1.6 }}>
                  {fitAssessment.domainMismatch.summary}
                </Typography>
                <Stack spacing={0.35} sx={{ mt: 0.75 }}>
                  {fitAssessment.domainMismatch.cautions.slice(0, 3).map((caution) => (
                    <Typography key={caution} variant="caption" color="text.secondary">
                      • {caution}
                    </Typography>
                  ))}
                </Stack>
              </Alert>
            )}
            {tab === 0 && (
              <Stack spacing={2.5}>
                <Box>
                  <Typography variant="subtitle1" fontWeight={900}>Ad concept preview</Typography>
                  <Typography variant="body2" color="text.secondary">Explore the visual direction and sample layout for this campaign.</Typography>
                </Box>
                <TemplateAdPreviewGallery template={template} businessName={businessName} />
                {template.marketingPlaybook?.providerPlans.metaAds?.availability === "PREVIEW_ONLY" && (
                  <Card variant="outlined" sx={{ maxWidth: 760, mx: "auto", width: "100%", overflow: "hidden", borderRadius: 3, bgcolor: "background.paper" }}>
                    <Box sx={{ p: { xs: 1.75, sm: 2.25 } }}>
                      <Stack direction="row" alignItems="center" spacing={1} sx={{ mb: 1.5 }}>
                        <Box sx={{ width: 38, height: 38, borderRadius: "50%", display: "grid", placeItems: "center", color: "primary.contrastText", bgcolor: "primary.main", fontWeight: 900 }}>
                          {((businessName ?? "").trim() || "B").slice(0, 1).toUpperCase()}
                        </Box>
                        <Box sx={{ minWidth: 0, flex: 1 }}>
                          <Typography variant="body2" fontWeight={850} noWrap>{(businessName ?? "").trim() || "Your business"}</Typography>
                          <Typography variant="caption" color="text.secondary">Sponsored · Facebook Feed concept</Typography>
                        </Box>
                        <Chip size="small" color="warning" variant="outlined" label="Preview only" />
                      </Stack>
                      <Typography variant="body2" sx={{ lineHeight: 1.65, whiteSpace: "pre-wrap" }}>
                        {template.metaPrimaryText}
                      </Typography>
                    </Box>
                    <Box
                      sx={{
                        aspectRatio: (template.creative?.aspectRatio ?? "4:5").replace(":", " / "),
                        maxHeight: 440,
                        minHeight: 240,
                        display: "flex",
                        flexDirection: "column",
                        justifyContent: "space-between",
                        p: { xs: 2, sm: 3 },
                        color: template.creative?.textColor ?? "#30251f",
                        background: `radial-gradient(circle at 82% 22%, ${alpha(template.creative?.accentColor ?? "#A97932", 0.25)}, transparent 36%), ${template.creative?.backgroundColor ?? "#F3EEE7"}`,
                        borderTop: 1,
                        borderBottom: 1,
                        borderColor: "divider",
                      }}
                    >
                      <Stack direction="row" justifyContent="space-between" alignItems="center">
                        <Typography variant="overline" fontWeight={900} sx={{ color: template.creative?.accentColor ?? "primary.main", letterSpacing: ".12em" }}>
                          CREATIVE CONCEPT
                        </Typography>
                        <Typography variant="caption" fontWeight={800}> {template.creative?.style ?? "Editorial"} </Typography>
                      </Stack>
                      <Box sx={{ maxWidth: 520 }}>
                        <Typography variant="h4" fontWeight={900} sx={{ lineHeight: 1.08, letterSpacing: "-.04em", fontSize: { xs: "1.65rem", sm: "2.35rem" } }}>
                          {template.creative?.overlayHeadline ?? template.metaHeadline}
                        </Typography>
                        <Typography variant="body1" sx={{ mt: 1, lineHeight: 1.55, opacity: 0.82 }}>
                          {template.creative?.overlaySupport ?? template.metaDescription}
                        </Typography>
                      </Box>
                      <Chip size="small" label={template.creative?.cta ?? "Learn more"} sx={{ alignSelf: "flex-start", color: "#fff", bgcolor: template.creative?.accentColor ?? "primary.main", fontWeight: 850 }} />
                    </Box>
                    <Box sx={{ p: { xs: 1.75, sm: 2.25 } }}>
                      <Stack direction="row" alignItems="center" justifyContent="space-between" spacing={1}>
                        <Box sx={{ minWidth: 0 }}>
                          <Typography variant="body2" fontWeight={850}>{template.metaHeadline}</Typography>
                          {template.metaDescription?.trim() && <Typography variant="caption" color="text.secondary">{template.metaDescription}</Typography>}
                        </Box>
                        <Chip size="small" color="primary" label={template.creative?.cta ?? "Learn more"} />
                      </Stack>
                      <Divider sx={{ my: 1.5 }} />
                      <Stack direction="row" justifyContent="space-around" spacing={1}>
                        {["Like", "Comment", "Share"].map((action) => (
                          <Typography key={action} variant="caption" color="text.secondary" fontWeight={750}>{action}</Typography>
                        ))}
                      </Stack>
                      <Typography variant="caption" color="text.secondary" sx={{ display: "block", mt: 1.5 }}>
                        Illustrative Meta feed concept · {template.creative?.formatLabel ?? "Single image"} · {template.creative?.aspectRatio ?? "4:5"}
                      </Typography>
                    </Box>
                    {template.marketingPlaybook.providerPlans.metaAds.limitation && (
                      <Alert severity="warning" variant="outlined" sx={{ mx: { xs: 1.5, sm: 2 }, mb: 2, borderRadius: 2 }}>
                        {template.marketingPlaybook.providerPlans.metaAds.limitation}
                      </Alert>
                    )}
                  </Card>
                )}
                <Typography variant="caption" color="text.secondary" sx={{ display: "block", textAlign: "center", pt: 0.5 }}>
                  Concept mock-up. Final appearance can vary by account, placement and selected assets.
                </Typography>
              </Stack>
            )}
            {tab === 1 && (
              <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                {(template.providers?.includes("metaAds") || template.marketingPlaybook?.providerPlans.metaAds) && (
                  <>
                    {template.marketingPlaybook?.providerPlans.metaAds?.availability === "PREVIEW_ONLY" && (
                      <Alert severity="warning" variant="outlined" sx={{ gridColumn: "1 / -1", borderRadius: 2 }}>
                        Meta ad copy is available to review, but this template is not enabled for Meta campaign launch.
                      </Alert>
                    )}
                    {template.metaPrimaryText?.trim() && <CopyBlock label={template.marketingPlaybook?.providerPlans.metaAds?.availability === "PREVIEW_ONLY" ? "Meta primary text · preview only" : "Meta primary text"} value={template.metaPrimaryText} multiline />}
                    {template.metaHeadline?.trim() && <CopyBlock label={template.marketingPlaybook?.providerPlans.metaAds?.availability === "PREVIEW_ONLY" ? "Meta headline · preview only" : "Meta headline"} value={template.metaHeadline} />}
                    {template.metaDescription?.trim() && <CopyBlock label={template.marketingPlaybook?.providerPlans.metaAds?.availability === "PREVIEW_ONLY" ? "Meta description · preview only" : "Meta description"} value={template.metaDescription} />}
                  </>
                )}
                {template.providers?.includes("googleAds") && (
                  <>
                    {safeArray(template.googleHeadlines).length > 0 && <CopyBlock label="Google headlines" value={safeArray(template.googleHeadlines).join("\n")} multiline />}
                    {safeArray(template.googleDescriptions).length > 0 && <CopyBlock label="Google descriptions" value={safeArray(template.googleDescriptions).join("\n")} multiline />}
                  </>
                )}
                {template.marketingPlaybook?.metaCopyVariants?.length ? (
                  <CopyBlock
                    label="Meta copy variations"
                    value={template.marketingPlaybook.metaCopyVariants.map((variant) => `${variant.label}: ${variant.primaryText}`).join("\n\n")}
                    multiline
                  />
                ) : null}
                {template.marketingPlaybook?.googleAssetsStarter && (
                  <CopyBlock
                    label="Google sitelink & callout ideas"
                    value={[
                      `Callouts: ${template.marketingPlaybook.googleAssetsStarter.callouts.join(" | ")}`,
                      `Sitelinks: ${template.marketingPlaybook.googleAssetsStarter.sitelinks.map((s) => s.text).join(" | ")}`,
                    ].join("\n")}
                    multiline
                  />
                )}
              </div>
            )}
            {tab === 2 && (
              <Stack spacing={2.25}>
                <Box sx={{ p: { xs: 1.75, sm: 2.25 }, borderRadius: 3, border: 1, borderColor: "divider", bgcolor: "background.paper" }}>
                  <Stack direction={{ xs: "column", sm: "row" }} alignItems={{ xs: "flex-start", sm: "center" }} justifyContent="space-between" spacing={1}>
                    <Box>
                      <Typography variant="subtitle1" fontWeight={900}>Creative concept</Typography>
                      <Typography variant="caption" color="text.secondary">
                        The visual direction for this template, separate from each ad platform&apos;s launch format.
                      </Typography>
                    </Box>
                    <Chip size="small" color="secondary" variant="outlined" label={template.creative?.formatLabel ?? template.creative?.format ?? "Creative direction"} />
                  </Stack>
                  <Stack direction="row" useFlexGap flexWrap="wrap" spacing={0.75} sx={{ mt: 1.5 }}>
                    {template.creative?.aspectRatio && <Chip size="small" label={`${template.creative.aspectRatio} aspect ratio`} />}
                    {template.creative?.style && <Chip size="small" label={template.creative.style} />}
                    {template.creative?.layout && <Chip size="small" label={template.creative.layout.replace(/_/g, " ").toLowerCase()} />}
                  </Stack>
                  {template.creative?.visualDirection && (
                    <Typography variant="body2" color="text.secondary" sx={{ mt: 1.5, lineHeight: 1.7 }}>
                      {template.creative.visualDirection}
                    </Typography>
                  )}
                  {template.marketingPlaybook?.aspectRatioBriefs?.length ? (
                    <Stack spacing={0.75} sx={{ mt: 1.75 }}>
                      <Typography variant="caption" color="text.secondary" fontWeight={850}>ASPECT RATIO PRODUCTION BRIEFS</Typography>
                      {template.marketingPlaybook.aspectRatioBriefs.map((brief) => (
                        <Typography key={brief.ratio} variant="caption" color="text.secondary">
                          • <strong>{brief.ratio}</strong> ({brief.placements}): {brief.guidance}
                        </Typography>
                      ))}
                    </Stack>
                  ) : null}
                </Box>

                <Box>
                  <Typography variant="subtitle1" fontWeight={900}>Provider format availability</Typography>
                  <Typography variant="caption" color="text.secondary">
                    Launch formats and planning-only concepts are listed separately so a preview is not mistaken for launch support.
                  </Typography>
                  <Box sx={{ display: "grid", gridTemplateColumns: { xs: "minmax(0, 1fr)", md: "repeat(2, minmax(0, 1fr))" }, gap: 1.5, mt: 1.25 }}>
                    {template.providers?.includes("googleAds") && (
                      <Box sx={{ minWidth: 0, p: 1.75, border: 1, borderColor: "divider", borderRadius: 2.5, bgcolor: "background.paper" }}>
                        <Stack direction="row" alignItems="center" useFlexGap flexWrap="wrap" spacing={0.75}>
                          <Chip size="small" icon={<GoogleIcon />} label="Google Ads" />
                          <Chip size="small" color="success" variant="outlined" label="Supported" />
                        </Stack>
                        <Typography variant="subtitle2" fontWeight={850} sx={{ mt: 1.25 }}>
                          {template.hierarchy?.campaign.googleAds?.campaignType === "SEARCH"
                            ? "Responsive Search Ad"
                            : (template.hierarchy?.campaign.googleAds?.campaignType ?? template.googleCampaignType).replace(/_/g, " ")}
                        </Typography>
                        {template.hierarchy?.campaign.googleAds?.campaignType === "SEARCH" ? (
                          <Typography variant="body2" color="text.secondary" sx={{ mt: 0.6, lineHeight: 1.6 }}>
                            Text-only format: headlines and descriptions. Google Search does not use image, video or carousel assets in this template.
                          </Typography>
                        ) : (
                          <Stack spacing={0.75} sx={{ mt: 0.75 }}>
                            {creativeFormats.filter((format) => format.provider === "googleAds").map((format) => (
                              <Box key={format.id} sx={{ p: 1.1, borderRadius: 2, bgcolor: "background.default", border: 1, borderColor: "divider" }}>
                                <Typography variant="body2" fontWeight={800}>{format.format.replace(/_/g, " ")}</Typography>
                                <Typography variant="caption" color="text.secondary">
                                  {format.media.kind === "IMAGE"
                                    ? `${format.media.minAssets} image minimum · ${format.media.aspectRatios.join(", ")}`
                                    : format.media.kind === "VIDEO"
                                      ? `Video · ${format.media.aspectRatios.join(", ")}`
                                      : `Carousel · ${format.media.minCards}–${format.media.maxCards} cards`}
                                </Typography>
                              </Box>
                            ))}
                          </Stack>
                        )}
                        {template.hierarchy?.campaign.googleAds?.assetGroups?.[0]?.mediaRequirements?.length ? (
                          <Box sx={{ mt: 1.1 }}>
                            <Typography variant="caption" fontWeight={850} color="text.secondary">ASSET GROUP MEDIA</Typography>
                            <Stack direction="row" useFlexGap flexWrap="wrap" spacing={0.6} sx={{ mt: 0.6 }}>
                              {template.hierarchy.campaign.googleAds.assetGroups[0].mediaRequirements.map((requirement) => (
                                <Chip
                                  key={requirement.kind}
                                  size="small"
                                  variant="outlined"
                                  label={`${requirement.kind.replace(/_/g, " ")} · ${requirement.aspectRatio} · min ${requirement.minAssets}`}
                                />
                              ))}
                            </Stack>
                          </Box>
                        ) : null}
                      </Box>
                    )}

                    {template.marketingPlaybook?.providerPlans.metaAds && (
                      <Box sx={{ minWidth: 0, p: 1.75, border: 1, borderColor: template.marketingPlaybook.providerPlans.metaAds.availability === "SUPPORTED" ? "success.main" : "warning.main", borderRadius: 2.5, bgcolor: (theme) => alpha(template.marketingPlaybook!.providerPlans.metaAds!.availability === "SUPPORTED" ? theme.palette.success.main : theme.palette.warning.main, theme.palette.mode === "dark" ? 0.055 : 0.025) }}>
                        <Stack direction="row" alignItems="center" useFlexGap flexWrap="wrap" spacing={0.75}>
                          <Chip size="small" icon={<FacebookRoundedIcon />} label="Meta Ads" />
                          <Chip
                            size="small"
                            color={template.marketingPlaybook.providerPlans.metaAds.availability === "SUPPORTED" ? "success" : "warning"}
                            variant="outlined"
                            label={template.marketingPlaybook.providerPlans.metaAds.availability.replace(/_/g, " ")}
                          />
                        </Stack>
                        <Typography variant="subtitle2" fontWeight={850} sx={{ mt: 1.25 }}>
                          {template.creative?.formatLabel ?? "Social creative concept"}
                        </Typography>
                        <Typography variant="body2" color="text.secondary" sx={{ mt: 0.55, lineHeight: 1.6 }}>
                          {template.creative?.aspectRatio ?? "Advertiser-selected ratio"} aspect ratio · {template.creative?.style ?? "Creative style"}
                        </Typography>
                        <Typography variant="body2" sx={{ mt: 0.75 }}>
                          Launch-supported formats: {template.marketingPlaybook.providerPlans.metaAds.supportedCreativeFormats?.length
                            ? template.marketingPlaybook.providerPlans.metaAds.supportedCreativeFormats.map((format) => format.replace(/_/g, " ")).join(", ")
                            : "None"}
                        </Typography>
                        <Typography variant="body2" color="text.secondary" sx={{ mt: 0.4 }}>
                          Preview-only formats: {template.marketingPlaybook.providerPlans.metaAds.previewOnlyCreativeFormats?.length
                            ? template.marketingPlaybook.providerPlans.metaAds.previewOnlyCreativeFormats.map((format) => format.replace(/_/g, " ")).join(", ")
                            : "None"}
                        </Typography>
                        {template.marketingPlaybook.providerPlans.metaAds.destinationType && (
                          <Typography variant="caption" color="text.secondary" sx={{ display: "block", mt: 0.65 }}>
                            Destination · {template.marketingPlaybook.providerPlans.metaAds.destinationType.replace(/_/g, " ")}
                          </Typography>
                        )}
                        <Typography variant="caption" color="text.secondary" sx={{ display: "block", mt: 0.75 }}>
                          Objective · {template.marketingPlaybook.providerPlans.metaAds.objective.replace(/_/g, " ")}
                          {" · "}
                          Optimization · {template.marketingPlaybook.providerPlans.metaAds.optimizationGoal.replace(/_/g, " ")}
                        </Typography>
                        {[
                          ...(template.marketingPlaybook.providerPlans.metaAds.supportedCreativeFormatDetails ?? []).map((format) => ({ format, status: "SUPPORTED" as const })),
                          ...(template.marketingPlaybook.providerPlans.metaAds.previewOnlyCreativeFormatDetails ?? []).map((format) => ({ format, status: "PREVIEW_ONLY" as const })),
                        ].map(({ format, status }) => (
                          <Box key={format.id} sx={{ mt: 1.15, p: 1.25, borderRadius: 2, border: 1, borderColor: status === "SUPPORTED" ? "success.main" : "divider", bgcolor: "background.default" }}>
                            <Stack direction="row" alignItems="center" justifyContent="space-between" useFlexGap flexWrap="wrap" spacing={0.75}>
                              <Typography variant="body2" fontWeight={850}>
                                {format.format.replace(/_/g, " ").replace("SINGLE ", "")}
                              </Typography>
                              <Chip
                                size="small"
                                color={status === "SUPPORTED" ? "success" : "warning"}
                                variant="outlined"
                                label={status === "SUPPORTED" ? "Launch supported" : "Preview only"}
                              />
                            </Stack>
                            <Typography variant="caption" color="text.secondary" sx={{ display: "block", mt: 0.6, lineHeight: 1.55 }}>
                              {format.media.kind === "IMAGE"
                                ? `${format.media.minAssets} image minimum · ${format.media.aspectRatios.join(", ")}`
                                : format.media.kind === "VIDEO"
                                  ? `${format.media.minAssets} video minimum · ${format.media.aspectRatios.join(", ")}${format.media.audioRecommended ? " · audio recommended" : ""}`
                                  : `${format.media.minCards}–${format.media.maxCards} cards · ${format.media.cards.map((card) => card.media.aspectRatios.join("/")).filter((value, index, values) => values.indexOf(value) === index).join(", ")}${format.media.maxCardsWithMultiShareOptimization ? ` · up to ${format.media.maxCardsWithMultiShareOptimization} with multi-share optimization` : ""}`}
                            </Typography>
                            <Typography variant="caption" color="text.secondary" sx={{ display: "block", mt: 0.5 }}>
                              Placements · {format.placements.map((placement) => placement.replace(/_/g, " ")).join(" · ")}
                            </Typography>
                            <Typography variant="caption" color="text.secondary" sx={{ display: "block", mt: 0.5 }}>
                              Copy · {[
                                format.copyRequirements.primaryTextRequired ? "Primary text" : null,
                                format.copyRequirements.headlineRequired ? "Headline" : null,
                                format.copyRequirements.descriptionRequired ? "Description" : null,
                                format.copyRequirements.callToActionRequired ? "CTA" : null,
                                format.copyRequirements.destinationUrlRequired ? "Destination URL" : null,
                              ].filter(Boolean).join(" · ")} required
                            </Typography>
                          </Box>
                        ))}
                        <Typography variant="body2" sx={{ mt: 0.9, lineHeight: 1.6 }}>
                          {template.marketingPlaybook.providerPlans.metaAds.rationale}
                        </Typography>
                        {template.marketingPlaybook.providerPlans.metaAds.prerequisites.length > 0 && (
                          <Box sx={{ mt: 1 }}>
                            <Typography variant="caption" fontWeight={850} color="text.secondary">BEFORE LAUNCH</Typography>
                            <Stack spacing={0.45} sx={{ mt: 0.45 }}>
                              {template.marketingPlaybook.providerPlans.metaAds.prerequisites.slice(0, 4).map((item) => (
                                <Typography key={item} variant="caption" color="text.secondary">• {item}</Typography>
                              ))}
                            </Stack>
                          </Box>
                        )}
                        {template.marketingPlaybook.providerPlans.metaAds.limitation && (
                          <Alert severity="warning" variant="outlined" sx={{ mt: 1.25, borderRadius: 2 }}>
                            {template.marketingPlaybook.providerPlans.metaAds.limitation}
                          </Alert>
                        )}
                      </Box>
                    )}
                  </Box>
                </Box>

                {template.marketingPlaybook?.creativePlan.formatRecommendations?.length ? (
                  <Box>
                    <Typography variant="subtitle1" fontWeight={900}>Creative format recommendations</Typography>
                    <Typography variant="caption" color="text.secondary">
                      These are template suggestions; provider compatibility is shown above.
                    </Typography>
                    <Box sx={{ display: "grid", gridTemplateColumns: { xs: "minmax(0, 1fr)", sm: "repeat(2, minmax(0, 1fr))" }, gap: 1, mt: 1.1 }}>
                      {template.marketingPlaybook.creativePlan.formatRecommendations.map((recommendation, index) => (
                        <Box key={`${index}-${recommendation}`} sx={{ display: "flex", gap: 1, alignItems: "flex-start", p: 1.4, borderRadius: 2.25, bgcolor: "background.paper", border: 1, borderColor: "divider" }}>
                          <CheckCircleRoundedIcon color="secondary" fontSize="small" sx={{ mt: 0.2 }} />
                          <Typography variant="body2" sx={{ lineHeight: 1.55 }}>{recommendation}</Typography>
                        </Box>
                      ))}
                    </Box>
                  </Box>
                ) : null}

                <Alert severity="info" variant="outlined" sx={{ borderRadius: 2.5 }}>
                  Account, Page, destination, Pixel/Form, asset and placement eligibility is checked again in Campaign Builder. Meta Video and Carousel remain preview-only; only formats explicitly marked launch-supported can be submitted for live creation.
                </Alert>
              </Stack>
            )}
            {tab === 3 && template.marketingPlaybook && (
              <MarketingPlaybookPreview playbook={template.marketingPlaybook} fitAssessment={fitAssessment ?? undefined} />
            )}
          </DialogContent>
          <DialogActions
            sx={{
              p: { xs: 1.5, sm: 2.25 },
              px: { xs: 2, sm: 3 },
              justifyContent: "space-between",
              gap: 1.5,
              bgcolor: "background.paper",
              borderTop: 1,
              borderColor: "divider",
              boxShadow: (theme) => theme.palette.mode === "dark" ? "0 -8px 24px rgba(0,0,0,.18)" : "0 -8px 24px rgba(15,23,42,.035)",
            }}
          >
            <Typography variant="caption" color="text.secondary" sx={{ display: { xs: "none", sm: "block" } }}>
              {template.marketingPlaybook?.mustCustomize?.length
                ? `${template.marketingPlaybook.mustCustomize.length} items to customize (URL, location, offer, budget) in Campaign Builder`
                : "Customize destination, targeting, and budget in Campaign Builder"}
            </Typography>
            <Stack direction="row" spacing={1.25} sx={{ ml: "auto" }}>
              <Button color="inherit" onClick={onClose} sx={{ textTransform: "none", fontWeight: 700 }}>Close</Button>
              <Button variant="contained" endIcon={<ArrowForwardRoundedIcon />} onClick={() => onUse(template)} sx={{ textTransform: "none", fontWeight: 850, borderRadius: 2.5, px: 2.5, boxShadow: "0 10px 22px -10px rgba(143,105,48,.48)" }}>
                Use this template
              </Button>
            </Stack>
          </DialogActions>
        </>
      )}
    </Dialog>
  );
}

// ---------------------------------------------------------------------------
// Main page
// ---------------------------------------------------------------------------

const TEMPLATE_SEARCH_FILTER_DEBOUNCE_MS = 250;
const TEMPLATE_SEARCH_TEXT_DEBOUNCE_MS = 700;

export default function CampaignTemplatePickerPage() {
  const router = useRouter();
  const { isLoaded, isSignedIn, getToken } = useAuth();
  const [eventDraftId, setEventDraftId] = useState("");
  const [decisionHistory, setDecisionHistory] = useState<Record<string, unknown>[]>([]);
  const templateFinderStartedRef = useRef(false);

  useEffect(() => {
    try {
      const storageKey = "adsyntra:template-finder:draft-id";
      const existing = window.sessionStorage.getItem(storageKey);
      const id = existing || `template-finder:${window.crypto?.randomUUID?.() ?? Math.random().toString(36).slice(2)}`;
      if (!existing) window.sessionStorage.setItem(storageKey, id);
      setEventDraftId(id);
    } catch {
      setEventDraftId(`template-finder:${Date.now().toString(36)}`);
    }
  }, []);

  const refreshDecisionHistory = useCallback(async (token?: string | null) => {
    if (!eventDraftId || !isSignedIn) return;
    const sessionToken = token ?? await getToken();
    if (!sessionToken) return;
    const history = await loadAiDecisionEvents(sessionToken, {
      draftId: eventDraftId,
      draftType: "TEMPLATE_CAMPAIGN",
      limit: 40,
    });
    setDecisionHistory(history);
  }, [eventDraftId, getToken, isSignedIn]);

  const recordTemplateEvent = useCallback(async (
    event: Omit<AiDecisionEventPayload, "draftId" | "draftType" | "idempotencyKey">,
    options: { keepalive?: boolean } = {},
  ): Promise<boolean> => {
    if (!eventDraftId || !isSignedIn) return false;
    try {
      const token = await getToken();
      if (!token) return false;
      const unique = window.crypto?.randomUUID?.() ?? Math.random().toString(36).slice(2);
      const semanticKey = event.eventType === "DRAFT_CREATED"
        ? "initial"
        : event.eventType.startsWith("FUNNEL_STEP_")
          ? `${event.eventType}:${event.stepId ?? "step"}`
          : event.eventType.startsWith("SUGGESTION_")
            ? `${event.eventType}:${event.suggestionId ?? "suggestion"}`
            : event.correlationId
              ? `${event.eventType}:${event.correlationId}`
              : unique;
      const recorded = await recordAiDecisionEvent(token, {
        ...event,
        draftId: eventDraftId,
        draftType: "TEMPLATE_CAMPAIGN",
        idempotencyKey: `template-finder:${eventDraftId}:${semanticKey}`,
      }, options);
      if (recorded && !options.keepalive) await refreshDecisionHistory(token);
      return Boolean(recorded);
    } catch {
      return false;
    }
  }, [eventDraftId, getToken, isSignedIn, refreshDecisionHistory]);

  useEffect(() => {
    let cancelled = false;
    if (!isLoaded || !isSignedIn || !eventDraftId) return;
    void getToken().then(async (token) => {
      if (!token) return;
      const history = await loadAiDecisionEvents(token, {
        draftId: eventDraftId,
        draftType: "TEMPLATE_CAMPAIGN",
        limit: 40,
      });
      if (!cancelled) setDecisionHistory(history);
    }).catch(() => undefined);
    return () => { cancelled = true; };
  }, [eventDraftId, getToken, isLoaded, isSignedIn]);

  useEffect(() => {
    if (!isLoaded || !isSignedIn || !eventDraftId || templateFinderStartedRef.current) return;
    templateFinderStartedRef.current = true;
    recordTemplateEvent({
      eventType: "FUNNEL_STEP_STARTED",
      source: "TEMPLATE",
      stepId: "template_finder",
      stepIndex: 1,
    });
  }, [eventDraftId, isLoaded, isSignedIn, recordTemplateEvent]);
  const theme = useTheme();
  const templatePickerTheme = useMemo(
    () => createTheme(theme, {
      palette: {
        primary: {
          main: "#A97932",
          light: "#D6B875",
          dark: "#79521F",
          contrastText: "#FFFFFF",
        },
        secondary: {
          main: "#586653",
          light: "#84917A",
          dark: "#394536",
          contrastText: "#FFFFFF",
        },
      },
    }),
    [theme],
  );

  const [businessName, setBusinessName] = useState("");
  const [businessDescription, setBusinessDescription] = useState("");
  const [websiteUrl, setWebsiteUrl] = useState("");
  const [savedBusinessProfile, setSavedBusinessProfile] = useState<SavedBusinessProfile | null>(null);
  const [savedTemplateFinderContext, setSavedTemplateFinderContext] = useState<SavedTemplateFinderContext | null>(null);
  const [businessProfileStatus, setBusinessProfileStatus] = useState<ProfileStatus>("LOADING");
  const [businessProfileError, setBusinessProfileError] = useState("");
  const [profileLoadRetry, setProfileLoadRetry] = useState(0);
  const [loadingSavedContext, setLoadingSavedContext] = useState(true);
  const [templateFinderContextError, setTemplateFinderContextError] = useState("");
  const [profileAlertDismissed, setProfileAlertDismissed] = useState(false);
  const [savingBusinessDetails, setSavingBusinessDetails] = useState(false);
  const hasHydratedBusinessContext = useRef(false);

  const manuallyEditedFields = useRef({ businessName: false, businessDescription: false, websiteUrl: false });

  const [productOrService, setProductOrService] = useState("");
  const [targetCustomer, setTargetCustomer] = useState("");
  const [differentiator, setDifferentiator] = useState("");
  const [workflow, setWorkflow] = useState("");
  const [offer, setOffer] = useState("");
  const [locationOverride, setLocationOverride] = useState("");
  const [personalizationSuggestions, setPersonalizationSuggestions] = useState<CampaignTemplatePersonalizationSuggestionsResponse | null>(null);
  const [analyzingPersonalization, setAnalyzingPersonalization] = useState(false);
  const [personalizationAnalysisError, setPersonalizationAnalysisError] = useState("");
  const [dismissedSuggestionFields, setDismissedSuggestionFields] = useState<Set<CampaignTemplatePersonalizationField>>(new Set());
  const [appliedSuggestionFields, setAppliedSuggestionFields] = useState<Set<CampaignTemplatePersonalizationField>>(new Set());
  const [editingSuggestionFields, setEditingSuggestionFields] = useState<Set<CampaignTemplatePersonalizationField>>(new Set());
  const [editedSuggestionValues, setEditedSuggestionValues] = useState<Partial<Record<CampaignTemplatePersonalizationField, string>>>({});
  const personalizationAnalysisInFlight = useRef(false);
  const autoAnalysisAttempted = useRef(false);
  const manuallyEditedPersonalizationFields = useRef<Record<CampaignTemplatePersonalizationField, boolean>>({
    productOrService: false,
    targetCustomer: false,
    differentiator: false,
    workflow: false,
    offer: false,
    locationOverride: false,
  });

  const [descriptionError, setDescriptionError] = useState("");
  const [urlError, setUrlError] = useState("");
  const [showOptionalDetails, setShowOptionalDetails] = useState(false);
  const [showRecentActivity, setShowRecentActivity] = useState(false);
  const filledOptionalCount = [productOrService, targetCustomer, differentiator, workflow, offer, locationOverride]
    .filter((value) => value.trim().length > 0)
    .length;

  const [industry, setIndustry] = useState<CampaignTemplateIndustry | null>(null);
  const [industryLabel, setIndustryLabel] = useState("");
  const [objectiveFilter, setObjectiveFilter] = useState<CampaignTemplateObjective | "ALL">("ALL");
  const [providerFilter, setProviderFilter] = useState<CampaignTemplateProvider | "ALL">("ALL");
  const [browseAllCatalog, setBrowseAllCatalog] = useState(false);
  const [catalogRetryCount, setCatalogRetryCount] = useState(0);
  const [query, setQuery] = useState("");
  const [templates, setTemplates] = useState<CampaignStarterTemplate[]>([]);
  const [recommendations, setRecommendations] = useState<CampaignTemplateRecommendation[]>([]);
  const [aiCustomTemplate, setAiCustomTemplate] = useState<CampaignStarterTemplate | null>(null);
  const [aiCustomRecommendation, setAiCustomRecommendation] = useState<CampaignTemplateRecommendation | null>(null);
  const [generatingCustomTemplate, setGeneratingCustomTemplate] = useState(false);
  const [customTemplateError, setCustomTemplateError] = useState("");
  const displayedTemplates = useMemo(
    () => (aiCustomTemplate ? [aiCustomTemplate, ...templates.filter((t) => t.id !== aiCustomTemplate.id)] : templates),
    [aiCustomTemplate, templates],
  );
  const [, setMatchingExplanation] = useState("");
  const [loadingTemplates, setLoadingTemplates] = useState(false);
  const [catalogError, setCatalogError] = useState("");
  const [preview, setPreview] = useState<CampaignStarterTemplate | null>(null);
  const [toast, setToast] = useState<ToastState>(null);
  const [navigating, setNavigating] = useState(false);

  const fitProfile = useMemo<TemplateFitProfileInput | null>(() => {
    if (!savedBusinessProfile && !websiteUrl.trim() && !locationOverride.trim()) return null;
    return {
      businessModel: savedBusinessProfile?.businessModel ?? null,
      industryCode: savedBusinessProfile?.industry?.code ?? null,
      industryLabel: savedBusinessProfile?.industry?.label ?? null,
      hasWebsite: Boolean(websiteUrl.trim() || savedBusinessProfile?.websiteUrl?.trim()),
      hasAddress: Boolean(savedBusinessProfile?.address?.locality),
      serviceAreas: getSavedProfileServiceAreas(savedBusinessProfile),
    };
  }, [savedBusinessProfile, websiteUrl, locationOverride]);

  const lastLoadedQueryKey = useRef("");

  const lastSearchFilterKey = useRef("");
  // Provenance is recorded only for values that came from an accepted AI suggestion.
  // A value the advertiser rewrote afterwards is credited to them, and values typed
  // from scratch carry no AI provenance at all.
  function buildPersonalizationProvenance(): CampaignTemplatePersonalizationProvenance | undefined {
    if (!personalizationSuggestions) return undefined;
    const values: Record<CampaignTemplatePersonalizationField, string> = {
      productOrService, targetCustomer, differentiator, workflow, offer, locationOverride,
    };
    const result: CampaignTemplatePersonalizationProvenance = {};
    for (const suggestion of personalizationSuggestions.suggestions) {
      const current = values[suggestion.field]?.trim();
      if (!current || !appliedSuggestionFields.has(suggestion.field)) continue;
      const unchanged = suggestion.suggestedValue?.trim() === current;
      result[suggestion.field] = unchanged
        ? {
            status: suggestion.status,
            sources: suggestion.sources.map((source) => ({
              title: source.title,
              ...(source.url ? { url: source.url } : {}),
            })),
          }
        : { status: "USER_INPUT", sources: [] };
    }
    return Object.keys(result).length > 0 ? result : undefined;
  }

  const savedProfileLocation = getSavedProfileLocation(savedBusinessProfile);
  const currentPersonalization: CampaignTemplatePersonalizationData = {
    profile: savedBusinessProfile
      ? {
          businessName: savedBusinessProfile.businessName,
          industry: savedBusinessProfile?.industry?.label,
          businessModel: formatBusinessModel(savedBusinessProfile?.businessModel),
          websiteUrl: savedBusinessProfile.websiteUrl,
          location: savedProfileLocation,
          serviceAreas: getSavedProfileServiceAreas(savedBusinessProfile),
          description: savedBusinessProfile?.description?.trim(),
        }
      : undefined,
    campaign: {
      ...(businessName.trim() !== (savedBusinessProfile?.businessName ?? "").trim()
        ? { businessNameOverride: businessName.trim() }
        : {}),
      businessContext: businessDescription.trim(),
      locationOverride: locationOverride.trim(),
      productOrService: productOrService.trim(),
      targetCustomer: targetCustomer.trim(),
      differentiator: differentiator.trim(),
      workflow: workflow.trim(),
      offer: offer.trim(),
    },
    provenance: buildPersonalizationProvenance(),
  };

  const displayedBusinessProfileStatus: ProfileStatus =
    isLoaded && !isSignedIn ? "MISSING" : businessProfileStatus;
  const hasBusinessAnalysisContext = Boolean(
    savedBusinessProfile || savedTemplateFinderContext || businessDescription.trim() || websiteUrl.trim(),
  );

  const currentPersonalizationValue = (field: CampaignTemplatePersonalizationField): string => {
    switch (field) {
      case "productOrService": return productOrService;
      case "targetCustomer": return targetCustomer;
      case "differentiator": return differentiator;
      case "workflow": return workflow;
      case "offer": return offer;
      case "locationOverride": return locationOverride;
    }
  };

  const analyzeBusinessForPersonalization = async (options: { automatic?: boolean } = {}) => {
    if (personalizationAnalysisInFlight.current || analyzingPersonalization) return;
    personalizationAnalysisInFlight.current = true;
    setAnalyzingPersonalization(true);
    setPersonalizationAnalysisError("");
    try {
      const body: Record<string, unknown> = {
        businessName: businessName.trim(),
        websiteUrl: websiteUrl.trim() || null,
      };
      if (
        businessDescription.trim() &&
        (manuallyEditedFields.current.businessDescription || !savedBusinessProfile)
      ) {
        body.businessDescription = businessDescription.trim();
      }
      const response = await fetch("/api/campaign-templates", {
        method: "POST",
        cache: "no-store",
        headers: {
          Accept: "application/json",
          "Content-Type": "application/json",
        },
        body: JSON.stringify(body),
      });
      const payload = await response.json().catch(() => null) as {
        success?: boolean;
        data?: CampaignTemplatePersonalizationSuggestionsResponse;
        message?: string;
      } | null;
      if (!response.ok || !payload?.success || !payload.data || !Array.isArray(payload.data.suggestions)) {
        throw new Error(payload?.message || `Personalization analysis failed (${response.status}).`);
      }
      setPersonalizationSuggestions(payload.data);
      for (const suggestion of payload.data.suggestions) {
        const fieldPath = suggestion.field === "targetCustomer"
          ? "campaign.targetAudience"
          : suggestion.field === "locationOverride"
            ? "campaign.locations"
            : "campaign.description";
        recordTemplateEvent({
          eventType: "SUGGESTION_SHOWN",
          source: "AI",
          taskId: "campaign-template.personalization",
          promptId: "campaign-template.personalization",
          promptVersion: "v1",
          suggestionId: "template-personalization:" + suggestion.field,
          fieldPath,
        });
      }
      setDismissedSuggestionFields(new Set());
      setAppliedSuggestionFields(new Set());
      setEditingSuggestionFields(new Set());
      setEditedSuggestionValues({});
    } catch (error) {
      // An automatic run must never show an error the advertiser did not ask for.
      if (!options.automatic) {
        setPersonalizationAnalysisError(
          error instanceof Error ? error.message : "Unable to analyze your business right now.",
        );
      }
    } finally {
      personalizationAnalysisInFlight.current = false;
      setAnalyzingPersonalization(false);
    }
  };

  // Run the analysis once automatically when a saved profile already gives the
  // AI something to work with. Suggestions are only shown; nothing is applied
  // or overwritten until the advertiser chooses Use / Edit.
  useEffect(() => {
    if (autoAnalysisAttempted.current) return;
    if (!isLoaded || !isSignedIn || loadingSavedContext || displayedBusinessProfileStatus !== "LOADED") return;
    if (!savedBusinessProfile || (!savedBusinessProfile.websiteUrl && !savedBusinessProfile.description?.trim())) return;
    if (personalizationSuggestions || analyzingPersonalization) return;
    const allFieldsFilled = [productOrService, targetCustomer, differentiator, workflow, offer, locationOverride]
      .every((value) => value.trim());
    if (allFieldsFilled) return;

    autoAnalysisAttempted.current = true;
    const sessionKey = "adsyntra:template-finder:auto-analysis:v1";
    const fingerprint = [
      savedBusinessProfile.businessName,
      savedBusinessProfile.websiteUrl ?? "",
      savedBusinessProfile.description?.trim() ?? "",
    ].join("|");
    try {
      // Avoid paying for the same automatic analysis again when the advertiser
      // navigates back to this page within the same browser session.
      if (window.sessionStorage.getItem(sessionKey) === fingerprint) return;
      window.sessionStorage.setItem(sessionKey, fingerprint);
    } catch {
      // Storage can be unavailable; fall through and run once for this page view.
    }
    void analyzeBusinessForPersonalization({ automatic: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isLoaded, isSignedIn, loadingSavedContext, displayedBusinessProfileStatus, savedBusinessProfile]);

  const applyPersonalizationSuggestion = (suggestion: CampaignTemplatePersonalizationSuggestion) => {
    if (!suggestion.suggestedValue) return;
    switch (suggestion.field) {
      case "productOrService": setProductOrService(suggestion.suggestedValue); break;
      case "targetCustomer": setTargetCustomer(suggestion.suggestedValue); break;
      case "differentiator": setDifferentiator(suggestion.suggestedValue); break;
      case "workflow": setWorkflow(suggestion.suggestedValue); break;
      case "offer": setOffer(suggestion.suggestedValue); break;
      case "locationOverride": setLocationOverride(suggestion.suggestedValue); break;
    }
    manuallyEditedPersonalizationFields.current[suggestion.field] = true;
    recordTemplateEvent({
      eventType: "SUGGESTION_ACCEPTED",
      source: "AI",
      taskId: "campaign-template.personalization",
      promptId: "campaign-template.personalization",
      promptVersion: "v1",
      suggestionId: "template-personalization:" + suggestion.field,
      fieldPath: suggestion.field === "targetCustomer" ? "campaign.targetAudience" : suggestion.field === "locationOverride" ? "campaign.locations" : "campaign.description",
      decision: "ACCEPTED",
    });
    setAppliedSuggestionFields((current) => new Set(current).add(suggestion.field));
    setDismissedSuggestionFields((current) => {
      const next = new Set(current);
      next.delete(suggestion.field);
      return next;
    });
  };

  const startEditingPersonalizationSuggestion = (suggestion: CampaignTemplatePersonalizationSuggestion) => {
    if (!suggestion.suggestedValue) return;
    setEditedSuggestionValues((current) => ({
      ...current,
      [suggestion.field]: suggestion.suggestedValue ?? "",
    }));
    setEditingSuggestionFields((current) => new Set(current).add(suggestion.field));
  };

  const cancelEditingPersonalizationSuggestion = (field: CampaignTemplatePersonalizationField) => {
    setEditingSuggestionFields((current) => {
      const next = new Set(current);
      next.delete(field);
      return next;
    });
  };

  const applyEditedPersonalizationSuggestion = (suggestion: CampaignTemplatePersonalizationSuggestion) => {
    const value = editedSuggestionValues[suggestion.field]?.trim();
    if (!value) return;
    switch (suggestion.field) {
      case "productOrService": setProductOrService(value); break;
      case "targetCustomer": setTargetCustomer(value); break;
      case "differentiator": setDifferentiator(value); break;
      case "workflow": setWorkflow(value); break;
      case "offer": setOffer(value); break;
      case "locationOverride": setLocationOverride(value); break;
    }
    manuallyEditedPersonalizationFields.current[suggestion.field] = true;
    recordTemplateEvent({
      eventType: "SUGGESTION_EDITED",
      source: "AI",
      taskId: "campaign-template.personalization",
      promptId: "campaign-template.personalization",
      promptVersion: "v1",
      suggestionId: "template-personalization:" + suggestion.field,
      fieldPath: suggestion.field === "targetCustomer" ? "campaign.targetAudience" : suggestion.field === "locationOverride" ? "campaign.locations" : "campaign.description",
      decision: "EDITED",
    });
    setAppliedSuggestionFields((current) => new Set(current).add(suggestion.field));
    cancelEditingPersonalizationSuggestion(suggestion.field);
  };

  const dismissPersonalizationSuggestion = (field: CampaignTemplatePersonalizationField) => {
    recordTemplateEvent({
      eventType: "SUGGESTION_DISMISSED",
      source: "AI",
      taskId: "campaign-template.personalization",
      promptId: "campaign-template.personalization",
      promptVersion: "v1",
      suggestionId: "template-personalization:" + field,
      fieldPath: field === "targetCustomer" ? "campaign.targetAudience" : field === "locationOverride" ? "campaign.locations" : "campaign.description",
      decision: "DISMISSED",
    });
    setDismissedSuggestionFields((current) => new Set(current).add(field));
    cancelEditingPersonalizationSuggestion(field);
  };

  const markPersonalizationFieldEdited = (field: CampaignTemplatePersonalizationField) => {
    manuallyEditedPersonalizationFields.current[field] = true;
    setAppliedSuggestionFields((current) => {
      const next = new Set(current);
      next.delete(field);
      return next;
    });
  };

  useEffect(() => {
    if (!isLoaded) return;
    if (!isSignedIn) {
      setLoadingSavedContext(false);
      setBusinessProfileStatus("MISSING");
      return;
    }
    setLoadingSavedContext(true);
    let cancelled = false;

    const load = async () => {
      const profileRequest = fetch("/api/onboarding/business-profile", {
        cache: "no-store",
        headers: { Accept: "application/json" },
      }).then(async (response) => {
        const payload = await response.json().catch(() => null) as (BusinessProfileApiResponse & { success?: boolean; message?: string }) | null;
        if (!response.ok || !payload) {
          throw new Error(payload?.message || "Unable to load your saved business profile.");
        }
        return payload;
      });

      const contextRequest = fetch("/api/campaign-templates/context", {
        cache: "no-store",
        headers: { Accept: "application/json" },
      }).then(async (response) => {
        const payload = await response.json().catch(() => null) as TemplateFinderContextApiResponse | null;
        if (!response.ok || !payload?.success) {
          throw new Error(payload?.message || "Unable to load saved Template Finder details.");
        }
        return payload.context ?? null;
      });

      const [profileResult, contextResult] = await Promise.allSettled([profileRequest, contextRequest]);
      if (cancelled) return;
      const shouldHydrateSavedContext = !hasHydratedBusinessContext.current;

      let profile: SavedBusinessProfile | null = null;
      if (profileResult.status === "fulfilled") {
        profile = profileResult.value.profile ?? null;
        setSavedBusinessProfile(profile);
        setBusinessProfileError("");
        setBusinessProfileStatus(profile ? "LOADED" : "MISSING");
      } else {
        setBusinessProfileError(
          profileResult.reason instanceof Error
            ? profileResult.reason.message
            : "Your saved business profile could not be loaded.",
        );
        setBusinessProfileStatus("ERROR");
      }

      if (contextResult.status === "fulfilled") {
        const context = contextResult.value;
        setSavedTemplateFinderContext(context);
        setTemplateFinderContextError("");

        if (context) {
          if (shouldHydrateSavedContext && !manuallyEditedFields.current.businessName) {
            setBusinessName(context.businessName || profile?.businessName || "");
          }
          if (shouldHydrateSavedContext && !manuallyEditedFields.current.websiteUrl) {
            setWebsiteUrl(context.websiteUrl || profile?.websiteUrl || "");
          }
          if (shouldHydrateSavedContext && !manuallyEditedFields.current.businessDescription) {
            setBusinessDescription(context.businessDescription || (profile ? buildBusinessProfileContext(profile) : ""));
            manuallyEditedFields.current.businessDescription = Boolean(context.businessDescription);
          }

          const savedFields = context.personalization;
          if (shouldHydrateSavedContext && !manuallyEditedPersonalizationFields.current.productOrService) setProductOrService((savedFields?.productOrService ?? profile?.marketingContext?.productOrService ?? "").slice(0, 180));
          if (shouldHydrateSavedContext && !manuallyEditedPersonalizationFields.current.targetCustomer) setTargetCustomer((savedFields?.targetCustomer ?? profile?.marketingContext?.targetCustomer ?? "").slice(0, 180));
          if (shouldHydrateSavedContext && !manuallyEditedPersonalizationFields.current.differentiator) setDifferentiator((savedFields?.differentiator ?? profile?.marketingContext?.differentiator ?? "").slice(0, 180));
          if (shouldHydrateSavedContext && !manuallyEditedPersonalizationFields.current.workflow) setWorkflow((savedFields?.workflow ?? profile?.marketingContext?.workflow ?? "").slice(0, 180));
          if (shouldHydrateSavedContext && !manuallyEditedPersonalizationFields.current.offer) setOffer(savedFields?.offer ?? "");
          if (shouldHydrateSavedContext && !manuallyEditedPersonalizationFields.current.locationOverride) setLocationOverride(savedFields?.locationOverride ?? "");
        } else if (profile && shouldHydrateSavedContext) {
          if (!manuallyEditedFields.current.businessName) setBusinessName(profile.businessName ?? "");
          if (!manuallyEditedFields.current.websiteUrl) setWebsiteUrl(profile.websiteUrl ?? "");
          if (!manuallyEditedFields.current.businessDescription) setBusinessDescription(buildBusinessProfileContext(profile));
          if (!manuallyEditedPersonalizationFields.current.productOrService) setProductOrService((profile.marketingContext?.productOrService ?? "").slice(0, 180));
          if (!manuallyEditedPersonalizationFields.current.targetCustomer) setTargetCustomer((profile.marketingContext?.targetCustomer ?? "").slice(0, 180));
          if (!manuallyEditedPersonalizationFields.current.differentiator) setDifferentiator((profile.marketingContext?.differentiator ?? "").slice(0, 180));
          if (!manuallyEditedPersonalizationFields.current.workflow) setWorkflow((profile.marketingContext?.workflow ?? "").slice(0, 180));
        }
      } else {
        setTemplateFinderContextError(
          contextResult.reason instanceof Error
            ? contextResult.reason.message
            : "Saved Template Finder details could not be loaded.",
        );
        if (!profile && profileResult.status === "fulfilled") {
          setBusinessProfileStatus("MISSING");
        }
        if (profile && shouldHydrateSavedContext) {
          if (!manuallyEditedFields.current.businessName) setBusinessName(profile.businessName ?? "");
          if (!manuallyEditedFields.current.websiteUrl) setWebsiteUrl(profile.websiteUrl ?? "");
          if (!manuallyEditedFields.current.businessDescription) {
            setBusinessDescription(buildBusinessProfileContext(profile));
          }
          if (!manuallyEditedPersonalizationFields.current.productOrService) setProductOrService((profile.marketingContext?.productOrService ?? "").slice(0, 180));
          if (!manuallyEditedPersonalizationFields.current.targetCustomer) setTargetCustomer((profile.marketingContext?.targetCustomer ?? "").slice(0, 180));
          if (!manuallyEditedPersonalizationFields.current.differentiator) setDifferentiator((profile.marketingContext?.differentiator ?? "").slice(0, 180));
          if (!manuallyEditedPersonalizationFields.current.workflow) setWorkflow((profile.marketingContext?.workflow ?? "").slice(0, 180));
        }
      }

      if (contextResult.status === "fulfilled") {
        hasHydratedBusinessContext.current = true;
      }
      setLoadingSavedContext(false);
    };

    void load();
    return () => { cancelled = true; };
  }, [isLoaded, isSignedIn, profileLoadRetry]);

  const startBrowsing = async () => {
    setDescriptionError("");
    setUrlError("");
    setCatalogError("");

    if (businessDescription.trim().length < 20) {
      setDescriptionError("Add a short description of what your business offers and who it serves.");
      return;
    }
    if (websiteUrl.trim()) {
      try {
        const parsed = new URL(websiteUrl.trim());
        if (!["http:", "https:"].includes(parsed.protocol)) throw new Error("Invalid protocol");
        if (parsed.username || parsed.password) throw new Error("Embedded credentials are not allowed");
      } catch {
        setUrlError("Enter a valid public website URL, including https://.");
        return;
      }
    }

    trackEvent("template_browse_start", { hasName: Boolean(businessName.trim()) });
    setLoadingTemplates(true);
    setSavingBusinessDetails(true);

    const savedContext = {
      businessName: businessName.trim(),
      businessDescription: businessDescription.trim(),
      websiteUrl: websiteUrl.trim(),
      personalization: {
        productOrService: productOrService.trim(),
        targetCustomer: targetCustomer.trim(),
        differentiator: differentiator.trim(),
        workflow: workflow.trim(),
        offer: offer.trim(),
        locationOverride: locationOverride.trim(),
      },
    };

    const initialKey = JSON.stringify({
      businessName: savedContext.businessName,
      businessDescription: savedContext.businessDescription,
      productOrService: savedContext.personalization.productOrService,
      targetCustomer: savedContext.personalization.targetCustomer,
      differentiator: savedContext.personalization.differentiator,
      workflow: savedContext.personalization.workflow,
      offer: savedContext.personalization.offer,
      industry: savedBusinessProfile?.industry?.code || savedBusinessProfile?.industry?.label || "",
      businessModel: savedBusinessProfile?.businessModel || "",
      objective: "ALL",
      provider: providerFilter,
      browseAll: browseAllCatalog,
      search: "",
    });

    try {
      const saveResponse = await fetch("/api/campaign-templates/context", {
        method: "PUT",
        cache: "no-store",
        headers: {
          Accept: "application/json",
          "Content-Type": "application/json",
        },
        body: JSON.stringify(savedContext),
      });
      const savedPayload = await saveResponse.json().catch(() => null) as TemplateFinderContextApiResponse | null;
      if (!saveResponse.ok || !savedPayload?.success) {
        throw new Error(savedPayload?.message || "Unable to save your business details.");
      }
      setSavedTemplateFinderContext(savedPayload.context ?? savedContext);
      setTemplateFinderContextError("");

      const result = await fetchCampaignTemplates({
        businessName: savedContext.businessName,
        businessDescription: savedContext.businessDescription,
        productOrService: savedContext.personalization.productOrService,
        targetCustomer: savedContext.personalization.targetCustomer,
        differentiator: savedContext.personalization.differentiator,
        workflow: savedContext.personalization.workflow,
        offer: savedContext.personalization.offer,
        industry: savedBusinessProfile?.industry?.code || savedBusinessProfile?.industry?.label,
        businessModel: savedBusinessProfile?.businessModel,
        provider: providerFilter === "ALL" ? undefined : providerFilter,
        browseAll: browseAllCatalog,
      });
      lastLoadedQueryKey.current = initialKey;
      setIndustry(result.matching.industry);
      setIndustryLabel(result.matching.industryLabel);
      setMatchingExplanation(result.matching.explanation);
      setTemplates(safeArray(result.templates));
      setRecommendations(safeArray(result.recommendations));
    } catch (error) {
      lastLoadedQueryKey.current = "";
      setCatalogError(error instanceof Error ? error.message : "Unable to save your details or load campaign templates.");
    } finally {
      setSavingBusinessDetails(false);
      setLoadingTemplates(false);
    }
  };

  useEffect(() => {
    if (!industry) return;
    const requestKey = JSON.stringify({
      businessName: businessName.trim(),
      businessDescription: businessDescription.trim(),
      productOrService: productOrService.trim(),
      targetCustomer: targetCustomer.trim(),
      differentiator: differentiator.trim(),
      workflow: workflow.trim(),
      offer: offer.trim(),
      industry: savedBusinessProfile?.industry?.code || savedBusinessProfile?.industry?.label || "",
      businessModel: savedBusinessProfile?.businessModel || "",
      objective: objectiveFilter,
      provider: providerFilter,
      browseAll: browseAllCatalog,
      search: query.trim(),
      retry: catalogRetryCount,
    });
    if (lastLoadedQueryKey.current === requestKey) return;
    // Quick filter changes (objective/provider/search) refresh fast. Free-text
    // fields wait longer because each refresh can trigger an AI re-rank call.
    const filterKey = JSON.stringify({ industry, objectiveFilter, providerFilter, browseAllCatalog, search: query.trim(), catalogRetryCount });
    const searchDelayMs = lastSearchFilterKey.current === filterKey ? TEMPLATE_SEARCH_TEXT_DEBOUNCE_MS : TEMPLATE_SEARCH_FILTER_DEBOUNCE_MS;
    lastSearchFilterKey.current = filterKey;
    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      setLoadingTemplates(true);
      setCatalogError("");
      try {
        const result = await fetchCampaignTemplates(
          {
            businessName: businessName.trim(),
            businessDescription: businessDescription.trim(),
            productOrService: productOrService.trim(),
            targetCustomer: targetCustomer.trim(),
            differentiator: differentiator.trim(),
            workflow: workflow.trim(),
            offer: offer.trim(),
            industry: savedBusinessProfile?.industry?.code || savedBusinessProfile?.industry?.label,
            businessModel: savedBusinessProfile?.businessModel,
            objective: objectiveFilter,
            provider: providerFilter === "ALL" ? undefined : providerFilter,
            browseAll: browseAllCatalog,
            query,
          },
          controller.signal,
        );
        if (!controller.signal.aborted) {
          lastLoadedQueryKey.current = requestKey;
          setIndustry(result.matching.industry);
          setIndustryLabel(result.matching.industryLabel);
          setMatchingExplanation(result.matching.explanation);
          setTemplates(safeArray(result.templates));
          setRecommendations(safeArray(result.recommendations));
        }
      } catch (error) {
        if (!controller.signal.aborted) {
          setCatalogError(error instanceof Error ? error.message : "Unable to refresh campaign templates.");
          lastLoadedQueryKey.current = "";
        }
      } finally {
        if (!controller.signal.aborted) setLoadingTemplates(false);
      }
    }, searchDelayMs);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
      setLoadingTemplates(false);
    };
  }, [industry, businessName, businessDescription, productOrService, targetCustomer, differentiator, workflow, offer, objectiveFilter, providerFilter, browseAllCatalog, catalogRetryCount, query, savedBusinessProfile?.industry?.code, savedBusinessProfile?.industry?.label, savedBusinessProfile?.businessModel]);

  const openTemplate = async (item: CampaignStarterTemplate) => {
    if (navigating) return;

    const missing: string[] = [];
    if (!item.id) missing.push("id");
    if (!item.name) missing.push("name");
    if (!item.providers?.length) missing.push("providers");
    if (!item.hierarchy?.campaign) missing.push("campaign hierarchy");
    if (item.providers?.includes("googleAds") && safeArray(item.googleHeadlines).length === 0) missing.push("googleHeadlines");
    if (item.providers?.includes("metaAds") && !item.metaPrimaryText) missing.push("metaPrimaryText");
    if (missing.length) {
      setToast({ msg: `Template is missing: ${missing.join(", ")}. Try another template.`, severity: "error" });
      trackEvent("template_use_failed", { templateId: item.id, missing });
      return;
    }

    setNavigating(true);
    const handoffEventId = window.crypto?.randomUUID?.() ?? Math.random().toString(36).slice(2);
    trackEvent("template_use_clicked", { templateId: item.id, objective: item.objective, industry: item.industry });

    const handoff = prepareTemplateHandoff(item, currentPersonalization, {
      businessName, businessDescription, websiteUrl,
    }, personalizers);

    try {
      saveTemplateHandoff(handoff);
    } catch {
      setNavigating(false);
      setToast({
        msg: "Your browser could not prepare the template data. Enable session storage and try again.",
        severity: "error",
      });
      trackEvent("template_use_failed", { templateId: item.id, reason: "handoff_storage_unavailable" });
      return;
    }

    const priorRevisionEvents = decisionHistory
      .filter((event) =>
        (event.eventType === "DRAFT_CREATED" || event.eventType === "DRAFT_REVISED")
        && typeof event.revisionId === "string"
        && typeof event.revisionNumber === "number")
      .sort((a, b) => Number(a.revisionNumber) - Number(b.revisionNumber));
    const latestRevision = priorRevisionEvents[priorRevisionEvents.length - 1] ?? null;
    const previousValueFor = (fieldPath: string): string | number | boolean | null => {
      for (const revision of [...priorRevisionEvents].reverse()) {
        if (!Array.isArray(revision.changes)) continue;
        const change = revision.changes.find((entry) =>
          Boolean(entry) && typeof entry === "object"
          && (entry as Record<string, unknown>).fieldPath === fieldPath) as Record<string, unknown> | undefined;
        if (!change || typeof change.afterValueJson !== "string") continue;
        try {
          const parsed: unknown = JSON.parse(change.afterValueJson);
          if (parsed === null || typeof parsed === "string" || typeof parsed === "number" || typeof parsed === "boolean") return parsed;
        } catch {
          continue;
        }
      }
      return null;
    };

    await recordTemplateEvent({
      eventType: latestRevision ? "DRAFT_REVISED" : "DRAFT_CREATED",
      source: "TEMPLATE",
      correlationId: handoffEventId,
      expectedParentRevisionId: typeof latestRevision?.revisionId === "string" ? latestRevision.revisionId : null,
      changes: [
        { fieldPath: "campaign.name", beforeValue: previousValueFor("campaign.name"), afterValue: item.name },
        { fieldPath: "campaign.objective", beforeValue: previousValueFor("campaign.objective"), afterValue: item.objective },
        { fieldPath: "campaign.platforms", beforeValue: previousValueFor("campaign.platforms"), afterValue: item.providers.join(",") },
      ],
    });

    await recordTemplateEvent({
      eventType: "FUNNEL_STEP_COMPLETED",
      source: "TEMPLATE",
      stepId: "template_selection",
      stepIndex: 2,
      correlationId: handoffEventId,
      outcome: "SUCCEEDED",
    });
    await recordTemplateEvent({
      eventType: "FUNNEL_STEP_COMPLETED",
      source: "TEMPLATE",
      stepId: "template_finder",
      stepIndex: 1,
      correlationId: handoffEventId,
      outcome: "SUCCEEDED",
    });
    await recordTemplateEvent({
      eventType: "DRAFT_HANDED_OFF",
      source: "TEMPLATE",
      correlationId: handoffEventId,
      outcome: "SUCCEEDED",
    });

    try {
      // Keep bulky prefill fields in session storage and navigate with a short URL.
      // A same-tab document navigation preserves access to the handoff.
      window.location.assign(new URL(handoff.url, window.location.origin).href);
    } catch (err) {
      window.sessionStorage.removeItem(handoff.handoffStorageKey);
      setNavigating(false);
      setToast({ msg: err instanceof Error ? err.message : "Could not open the campaign builder.", severity: "error" });
      trackEvent("template_use_failed", { templateId: item.id, reason: "campaign_builder_navigation_failed" });
    }
  };

  const handleUseTemplate = async (item: CampaignStarterTemplate) => {
    try {
      await openTemplate(item);
    } catch (error) {
      setNavigating(false);
      setToast({
        msg: error instanceof Error ? `Could not prepare this template: ${error.message}` : "Could not prepare this template. Please try again.",
        severity: "error",
      });
      trackEvent("template_use_failed", { templateId: item.id, reason: "template_handoff_preparation_failed" });
    }
  };

  const handleReturnToCampaigns = async () => {
    await recordTemplateEvent({
      eventType: "FUNNEL_STEP_ABANDONED",
      source: "TEMPLATE",
      stepId: industry ? "template_selection" : "template_finder",
      stepIndex: industry ? 2 : 1,
      outcome: "ABANDONED",
    }, { keepalive: true });
    router.push("/dashboard/campaigns");
  };

  const retryCatalog = () => {
    setCatalogError("");
    lastLoadedQueryKey.current = "";
    if (!industry) {
      void startBrowsing();
    } else {
      setCatalogRetryCount((current) => current + 1);
    }
  };

  const handleGenerateCustomTemplate = async () => {
    if (generatingCustomTemplate) return;
    const trimmedDescription = businessDescription.trim();
    if (trimmedDescription.length < 10) {
      setCustomTemplateError("Add a short business description before generating a custom AI template.");
      return;
    }
    setGeneratingCustomTemplate(true);
    setCustomTemplateError("");
    try {
      const response = await fetch("/api/campaign-templates/custom", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json",
        },
        body: JSON.stringify({
          businessName: businessName.trim() || undefined,
          businessDescription: trimmedDescription,
          websiteUrl: websiteUrl.trim() || undefined,
          productOrService: productOrService.trim() || undefined,
          targetCustomer: targetCustomer.trim() || undefined,
          differentiator: differentiator.trim() || undefined,
          workflow: workflow.trim() || undefined,
          offer: offer.trim() || undefined,
          locationOverride: locationOverride.trim() || undefined,
          query: query.trim() || undefined,
          objective: objectiveFilter !== "ALL" ? objectiveFilter : undefined,
          provider: providerFilter !== "ALL" ? providerFilter : undefined,
          industry: industry ?? undefined,
        }),
      });
      const payload = await response.json().catch(() => null);
      if (!response.ok || !payload?.data?.template) {
        setCustomTemplateError(
          payload?.message || "Could not generate an AI template right now. Please try again or reset filters.",
        );
        return;
      }
      setAiCustomTemplate(payload.data.template as CampaignStarterTemplate);
      setAiCustomRecommendation((payload.data.recommendation as CampaignTemplateRecommendation) ?? null);
      setToast({
        msg: "Custom AI starter template created. Review and customize before launching.",
        severity: "success",
      });
    } catch {
      setCustomTemplateError("Network error while generating your AI template. Please try again.");
    } finally {
      setGeneratingCustomTemplate(false);
    }
  };

  // -----------------------------------------------------------------------
  // STEP 1: business form
  // -----------------------------------------------------------------------
  if (!industry) {
    return (
      <ThemeProvider theme={templatePickerTheme}>
      <div
        className="template-picker-page min-h-screen"
        style={{
          background: theme.palette.mode === "dark"
            ? "linear-gradient(135deg, #17150F 0%, #1E1A12 55%, #211B10 100%)"
            : "linear-gradient(135deg, #FBF8F1 0%, #FFFDF9 54%, #F2EBDD 100%)",
        }}
      >
        <Container maxWidth="lg" sx={{ py: { xs: 2.5, sm: 4, md: 6 }, px: { xs: 1.5, sm: 2, md: 3 } }}>
          <Button
            onClick={() => { void handleReturnToCampaigns(); }}
            color="inherit"
            startIcon={<ArrowBackRoundedIcon />}
            sx={{ mb: 2, textTransform: "none" }}
          >
            Back to campaigns
          </Button>

          <Card
            variant="outlined"
            sx={{
              borderRadius: 4,
              borderColor: "divider",
              boxShadow: theme.palette.mode === "dark" ? "0 20px 48px rgba(0,0,0,.34)" : "0 24px 60px -20px rgba(143,105,48,.22)",
              overflow: "hidden",
            }}
          >
            <Box
              sx={{
                px: { xs: 2.5, sm: 3, md: 4 },
                py: { xs: 3, sm: 3.75 },
                background: theme.palette.mode === "dark" ? "linear-gradient(135deg, rgba(77,59,30,.42), rgba(43,37,26,.92) 60%, rgba(121,82,31,.22))" : "linear-gradient(135deg, rgba(185,139,62,.16) 0%, rgba(232,211,164,.24) 60%, rgba(248,241,224,.72) 100%)",
                borderBottom: "1px solid",
                borderColor: "divider",
                position: "relative",
              }}
            >
              <Stack
                direction={{ xs: "column", md: "row" }}
                alignItems={{ xs: "flex-start", md: "center" }}
                justifyContent="space-between"
                spacing={1.5}
                sx={{ mb: 2 }}
              >
                <Chip
                  icon={<AutoAwesomeRoundedIcon />}
                  label="Template Finder"
                  color="primary"
                  size="small"
                  sx={{ fontWeight: 750 }}
                />
                <TemplateFinderSteps activeStep={1} />
              </Stack>
              <Typography
                variant="h4"
                fontWeight={900}
                sx={{ letterSpacing: "-.04em", lineHeight: 1.1, fontSize: { xs: "1.65rem", sm: "2.05rem" } }}
              >
                Tell us about your business
              </Typography>
              <Typography color="text.secondary" sx={{ mt: 1.25, maxWidth: 640, lineHeight: 1.65, fontSize: { xs: ".9rem", sm: "0.975rem" } }}>
                We&apos;ll match campaign templates to your business profile and pre-fill copy starters. You can browse and preview before connecting an ad account.
              </Typography>
            </Box>

            <CardContent sx={{ p: { xs: 2.5, sm: 3, md: 4 } }}>
              <Box component="form" onSubmit={(e) => { e.preventDefault(); void startBrowsing(); }}>
                <Stack spacing={2.5}>
                  {(savedBusinessProfile || savedTemplateFinderContext) && !profileAlertDismissed && (
                    <Alert severity="success" sx={{ borderRadius: 2 }} onClose={() => setProfileAlertDismissed(true)}>
                      Using saved business details for <strong>{businessName.trim() || savedBusinessProfile?.businessName || "your business"}</strong>. Review or edit before choosing.
                    </Alert>
                  )}
                  {displayedBusinessProfileStatus === "LOADING" && (
                    <Typography variant="caption" color="text.secondary">Loading saved business details…</Typography>
                  )}
                  {templateFinderContextError && (
                    <Alert severity="warning" sx={{ borderRadius: 2 }}>
                      {templateFinderContextError} You can still enter details and save them.
                    </Alert>
                  )}
                  {displayedBusinessProfileStatus === "ERROR" && (
                    <Alert
                      severity="warning"
                      sx={{ borderRadius: 2 }}
                      action={
                        <Button type="button" color="inherit" size="small" onClick={() => { setBusinessProfileStatus("LOADING"); setProfileLoadRetry((current) => current + 1); }}>
                          Retry
                        </Button>
                      }
                    >
                      {businessProfileError || "Your saved business profile could not be loaded."} You can still enter details manually.
                    </Alert>
                  )}

                  <TextField
                    fullWidth
                    label="Business name (optional)"
                    disabled={loadingTemplates || loadingSavedContext || displayedBusinessProfileStatus === "LOADING"}
                    value={businessName}
                    onChange={(e) => { manuallyEditedFields.current.businessName = true; setBusinessName(e.target.value); setProfileAlertDismissed(false); }}
                    placeholder="e.g. BrightHome Services"
                    inputProps={{ "aria-label": "Business name" }}
                  />

                  <TextField
                    fullWidth
                    required
                    autoFocus
                    multiline
                    minRows={3}
                    maxRows={5}
                    label="Briefly describe your business"
                    disabled={loadingTemplates || displayedBusinessProfileStatus === "LOADING"}
                    value={businessDescription}
                    onChange={(e) => { manuallyEditedFields.current.businessDescription = true; setBusinessDescription(e.target.value); setDescriptionError(""); setProfileAlertDismissed(false); }}
                    inputProps={{ maxLength: 500, "aria-label": "Business description" }}
                    placeholder="We provide home cleaning and deep-cleaning services for homes and small offices. Customers can request a quote online."
                    error={Boolean(descriptionError)}
                    helperText={
                      descriptionError
                        ? descriptionError
                        : (
                          <Box component="span" sx={{ display: "flex", justifyContent: "space-between", gap: 1 }}>
                            <span>
                              {businessDescription.trim().length < 20
                                ? `What do you offer and who do you serve? (${20 - businessDescription.trim().length} more chars needed)`
                                : "Ready to match templates to your business"}
                            </span>
                            <span>{businessDescription.length}/500</span>
                          </Box>
                        )
                    }
                  />

                  <TextField
                    fullWidth
                    label="Website (optional)"
                    disabled={loadingTemplates || displayedBusinessProfileStatus === "LOADING"}
                    value={websiteUrl}
                    onChange={(e) => { manuallyEditedFields.current.websiteUrl = true; setWebsiteUrl(e.target.value); setUrlError(""); setProfileAlertDismissed(false); }}
                    placeholder="https://yourbusiness.com"
                    error={Boolean(urlError)}
                    helperText={urlError || "Optional. AI can use it to understand your business and suggest a destination."}
                    inputProps={{ "aria-label": "Website URL" }}
                    InputProps={{
                      startAdornment: (
                        <InputAdornment position="start">
                          <LanguageRoundedIcon color="action" fontSize="small" />
                        </InputAdornment>
                      ),
                    }}
                  />

                  <Card variant="outlined" sx={{ borderRadius: 3, borderColor: "divider", boxShadow: "none" }}>
                    <CardContent sx={{ p: { xs: 2, sm: 2.5 }, "&:last-child": { pb: { xs: 2, sm: 2.5 } } }}>
                      <Box
                        component="button"
                        type="button"
                        aria-expanded={showOptionalDetails || Boolean(personalizationSuggestions)}
                        onClick={() => setShowOptionalDetails((current) => !current)}
                        sx={{
                          width: "100%",
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "space-between",
                          gap: 1.5,
                          textAlign: "left",
                          bgcolor: "transparent",
                          border: 0,
                          p: 0,
                          cursor: "pointer",
                          color: "inherit",
                          borderRadius: 1.5,
                          "&:focus-visible": { outline: "2px solid", outlineColor: "primary.main", outlineOffset: 4 },
                        }}
                      >
                        <Box sx={{ minWidth: 0 }}>
                          <Stack direction="row" spacing={1} alignItems="center" useFlexGap flexWrap="wrap">
                            <Typography variant="subtitle1" fontWeight={850}>
                              Optional campaign details
                            </Typography>
                            <Chip
                              size="small"
                              variant="outlined"
                              color={filledOptionalCount > 0 ? "primary" : "default"}
                              label={filledOptionalCount > 0 ? `${filledOptionalCount} of 6 filled` : "6 fields"}
                            />
                          </Stack>
                          <Typography variant="caption" color="text.secondary" sx={{ display: "block", mt: 0.25 }}>
                            Fine-tune copy with product, offer, audience, or let AI suggest them.
                          </Typography>
                        </Box>
                        <Box
                          sx={{
                            display: "inline-flex",
                            alignItems: "center",
                            gap: 0.5,
                            px: 1.25,
                            py: 0.6,
                            borderRadius: 2,
                            border: 1,
                            borderColor: "divider",
                            bgcolor: "background.default",
                            flexShrink: 0,
                          }}
                        >
                          <Typography variant="caption" fontWeight={750}>
                            {showOptionalDetails || Boolean(personalizationSuggestions) ? "Hide" : "Customize"}
                          </Typography>
                          <ExpandMoreRoundedIcon
                            fontSize="small"
                            sx={{
                              transform: showOptionalDetails || Boolean(personalizationSuggestions) ? "rotate(180deg)" : "rotate(0deg)",
                              transition: "transform .2s ease",
                            }}
                          />
                        </Box>
                      </Box>

                      <Collapse in={showOptionalDetails || Boolean(personalizationSuggestions)}>
                        <Stack spacing={2} sx={{ mt: 2.25, pt: 2, borderTop: 1, borderColor: "divider" }}>
                          {(savedBusinessProfile || savedTemplateFinderContext) && (
                            <Typography variant="caption" color="text.secondary">
                              Saved business information is already included. Only add details that are specific to this campaign.
                            </Typography>
                          )}

                          <Box sx={{ display: "flex", flexDirection: { xs: "column", sm: "row" }, alignItems: { xs: "stretch", sm: "center" }, justifyContent: "space-between", gap: 1.5 }}>
                            <Box>
                              <Typography variant="body2" fontWeight={800}>Need help filling these in?</Typography>
                              <Typography variant="caption" color="text.secondary">
                                AI reviews your business description and website when available.
                              </Typography>
                            </Box>
                            <Button
                              type="button"
                              variant="outlined"
                              size="medium"
                              startIcon={analyzingPersonalization ? <CircularProgress size={16} color="inherit" /> : <AutoAwesomeRoundedIcon />}
                              onClick={() => { void analyzeBusinessForPersonalization(); }}
                              disabled={analyzingPersonalization || savingBusinessDetails || loadingTemplates || loadingSavedContext || displayedBusinessProfileStatus === "LOADING" || !hasBusinessAnalysisContext}
                              sx={{ textTransform: "none", fontWeight: 800, flexShrink: 0 }}
                            >
                              {analyzingPersonalization ? "Analyzing…" : personalizationSuggestions ? "Analyze again" : "Suggest details with AI"}
                            </Button>
                          </Box>

                          <Box sx={{ display: "grid", gridTemplateColumns: { xs: "1fr", sm: "repeat(2, minmax(0, 1fr))" }, gap: 1.5 }}>
                            <TextField size="small" fullWidth disabled={savingBusinessDetails || loadingTemplates || loadingSavedContext} label="Product or service" value={productOrService} onChange={(e) => { markPersonalizationFieldEdited("productOrService"); setProductOrService(e.target.value); }} inputProps={{ maxLength: 180 }} helperText="What are you promoting?" />
                            <TextField size="small" fullWidth disabled={savingBusinessDetails || loadingTemplates || loadingSavedContext} label="Ideal customer" value={targetCustomer} onChange={(e) => { markPersonalizationFieldEdited("targetCustomer"); setTargetCustomer(e.target.value); }} inputProps={{ maxLength: 180 }} helperText="Who is most likely to buy or enquire?" />
                            <TextField size="small" fullWidth disabled={savingBusinessDetails || loadingTemplates || loadingSavedContext} label="Key differentiator" value={differentiator} onChange={(e) => { markPersonalizationFieldEdited("differentiator"); setDifferentiator(e.target.value); }} inputProps={{ maxLength: 180 }} helperText="What genuine benefit sets you apart?" />
                            <TextField size="small" fullWidth disabled={savingBusinessDetails || loadingTemplates || loadingSavedContext} label="Workflow or use case" value={workflow} onChange={(e) => { markPersonalizationFieldEdited("workflow"); setWorkflow(e.target.value); }} inputProps={{ maxLength: 180 }} helperText="What problem or task does it help with?" />
                            <TextField size="small" fullWidth disabled={savingBusinessDetails || loadingTemplates || loadingSavedContext} label="Offer or promotion" value={offer} onChange={(e) => { markPersonalizationFieldEdited("offer"); setOffer(e.target.value); }} inputProps={{ maxLength: 160 }} helperText="Only enter an offer that is currently available." />
                            <TextField size="small" fullWidth disabled={savingBusinessDetails || loadingTemplates || loadingSavedContext} label="Campaign location (optional)" value={locationOverride} onChange={(e) => { markPersonalizationFieldEdited("locationOverride"); setLocationOverride(e.target.value); }} inputProps={{ maxLength: 160 }} helperText={savedProfileLocation || getSavedProfileServiceAreas(savedBusinessProfile).length
                              ? "Use only when this campaign targets a different area."
                              : "Where should this campaign focus, if relevant?"} />
                          </Box>

                          {personalizationAnalysisError && (
                            <Alert severity="error" variant="outlined" onClose={() => setPersonalizationAnalysisError("")}>
                              {personalizationAnalysisError}
                            </Alert>
                          )}

                          {personalizationSuggestions && (
                            <Box sx={{ border: 1, borderColor: "divider", borderRadius: 2.5, p: { xs: 1.5, sm: 2 }, bgcolor: "background.default" }}>
                              <Stack spacing={1.5}>
                                <Box>
                                  <Typography variant="subtitle2" fontWeight={850}>AI suggestions</Typography>
                                  <Typography variant="caption" color="text.secondary">
                                    Review each idea. Nothing changes until you apply it.
                                  </Typography>
                                </Box>
                                {personalizationSuggestions.limitations.length > 0 && (
                                  <Typography variant="caption" color="text.secondary">
                                    {personalizationSuggestions.limitations.join(" ")}
                                  </Typography>
                                )}
                                {personalizationSuggestions.suggestions.filter((suggestion) => Boolean(suggestion.suggestedValue) && !dismissedSuggestionFields.has(suggestion.field)).length === 0 ? (
                                  <Typography variant="body2" color="text.secondary">
                                    No usable suggestions were found. Add more business details and analyze again.
                                  </Typography>
                                ) : personalizationSuggestions.suggestions
                                  .filter((suggestion) => Boolean(suggestion.suggestedValue) && !dismissedSuggestionFields.has(suggestion.field))
                                  .map((suggestion) => {
                                    const hasCurrentValue = Boolean(currentPersonalizationValue(suggestion.field).trim());
                                    const applied = appliedSuggestionFields.has(suggestion.field);
                                    const statusColor: Record<CampaignTemplatePersonalizationSuggestion["status"], "default" | "success" | "warning"> = {
                                      PROFILE_INFORMATION: "default",
                                      WEBSITE_EVIDENCE: "success",
                                      AI_HYPOTHESIS: "warning",
                                      CONFIRMATION_REQUIRED: "warning",
                                      NOT_FOUND: "default",
                                    };
                                    const statusLabel: Record<CampaignTemplatePersonalizationSuggestion["status"], string> = {
                                      PROFILE_INFORMATION: "Profile",
                                      WEBSITE_EVIDENCE: "Website",
                                      AI_HYPOTHESIS: "AI hypothesis",
                                      CONFIRMATION_REQUIRED: "Confirm first",
                                      NOT_FOUND: "Not found",
                                    };
                                    const fieldLabel: Record<CampaignTemplatePersonalizationField, string> = {
                                      productOrService: "Product or service",
                                      targetCustomer: "Ideal customer",
                                      differentiator: "Key differentiator",
                                      workflow: "Workflow or use case",
                                      offer: "Offer or promotion",
                                      locationOverride: "Campaign location",
                                    };
                                    return (
                                      <Box key={suggestion.field} sx={{ p: 1.5, borderRadius: 2, border: 1, borderColor: "divider", bgcolor: "background.paper" }}>
                                        <Stack direction={{ xs: "column", sm: "row" }} alignItems={{ xs: "stretch", sm: "flex-start" }} justifyContent="space-between" spacing={1.25}>
                                          <Box sx={{ minWidth: 0, flex: 1 }}>
                                            <Stack direction="row" useFlexGap flexWrap="wrap" alignItems="center" spacing={0.75}>
                                              <Typography variant="body2" fontWeight={850}>{fieldLabel[suggestion.field]}</Typography>
                                              <Chip size="small" variant="outlined" color={statusColor[suggestion.status]} label={statusLabel[suggestion.status]} />
                                              {applied && <Chip size="small" color="success" icon={<CheckCircleRoundedIcon />} label="Applied" />}
                                            </Stack>
                                            <Typography variant="body2" sx={{ mt: 0.75, fontWeight: 750, overflowWrap: "anywhere" }}>
                                              {suggestion.suggestedValue}
                                            </Typography>
                                            <Typography variant="caption" color="text.secondary" sx={{ display: "block", mt: 0.5, lineHeight: 1.55 }}>
                                              {suggestion.explanation}
                                            </Typography>
                                            {suggestion.requiresConfirmation && (
                                              <Alert severity="warning" variant="outlined" sx={{ mt: 1, py: 0 }}>
                                                Confirm this detail before using it.
                                              </Alert>
                                            )}
                                            {suggestion.sources.length > 0 && (
                                              <Box
                                                component="details"
                                                sx={{
                                                  mt: 1,
                                                  borderRadius: 2,
                                                  border: 1,
                                                  borderColor: "divider",
                                                  bgcolor: "background.default",
                                                  px: 1.5,
                                                  py: 0.9,
                                                }}
                                              >
                                                <Box component="summary" sx={{ cursor: "pointer", userSelect: "none", fontSize: 12, fontWeight: 700, color: "text.secondary" }}>
                                                  View source{suggestion.sources.length === 1 ? "" : "s"} ({suggestion.sources.length})
                                                </Box>
                                                <Stack spacing={1} sx={{ mt: 1 }}>
                                                  {suggestion.sources.map((source, index) => (
                                                    <Box key={suggestion.field + "-source-" + index} sx={{ pl: 1.25, borderLeft: 2, borderColor: "divider" }}>
                                                      <Typography variant="caption" color="text.secondary" fontWeight={800}>
                                                        {source.type === "WEBSITE" ? "Website" : source.type === "USER_INPUT" ? "Your description" : "Saved profile"}
                                                      </Typography>
                                                      <Typography variant="caption" sx={{ display: "block", mt: 0.25, lineHeight: 1.5 }}>
                                                        “{source.excerpt}”
                                                      </Typography>
                                                      {source.url && (
                                                        <Typography component="a" href={source.url} target="_blank" rel="noreferrer" variant="caption" sx={{ display: "inline-block", mt: 0.25 }}>
                                                          Open source
                                                        </Typography>
                                                      )}
                                                    </Box>
                                                  ))}
                                                </Stack>
                                              </Box>
                                            )}
                                            {editingSuggestionFields.has(suggestion.field) && (
                                              <TextField
                                                size="small"
                                                fullWidth
                                                label="Edit suggested value"
                                                disabled={savingBusinessDetails || loadingTemplates || loadingSavedContext}
                                                value={editedSuggestionValues[suggestion.field] ?? ""}
                                                onChange={(event) => setEditedSuggestionValues((current) => ({
                                                  ...current,
                                                  [suggestion.field]: event.target.value,
                                                }))}
                                                inputProps={{ maxLength: suggestion.field === "offer" || suggestion.field === "locationOverride" ? 160 : 180 }}
                                                sx={{ mt: 1 }}
                                              />
                                            )}
                                          </Box>
                                          <Stack direction="row" useFlexGap flexWrap="wrap" spacing={0.75} sx={{ flexShrink: 0 }}>
                                            {editingSuggestionFields.has(suggestion.field) ? (
                                              <>
                                                <Button
                                                  type="button"
                                                  size="small"
                                                  variant="contained"
                                                  disabled={savingBusinessDetails || loadingTemplates || loadingSavedContext || !editedSuggestionValues[suggestion.field]?.trim()}
                                                  onClick={() => applyEditedPersonalizationSuggestion(suggestion)}
                                                  sx={{ textTransform: "none", fontWeight: 800 }}
                                                >
                                                  {suggestion.requiresConfirmation
                                                    ? hasCurrentValue ? "Confirm & replace" : "Confirm & apply"
                                                    : hasCurrentValue ? "Replace value" : "Apply edit"}
                                                </Button>
                                                <Button type="button" size="small" color="inherit" disabled={savingBusinessDetails || loadingTemplates || loadingSavedContext}
                                                  onClick={() => cancelEditingPersonalizationSuggestion(suggestion.field)} sx={{ textTransform: "none" }}>
                                                  Cancel
                                                </Button>
                                              </>
                                            ) : (
                                              <>
                                                <Button
                                                  type="button"
                                                  size="small"
                                                  variant="contained"
                                                  disabled={savingBusinessDetails || loadingTemplates || loadingSavedContext}
                                                  onClick={() => applyPersonalizationSuggestion(suggestion)}
                                                  sx={{ textTransform: "none", fontWeight: 800 }}
                                                >
                                                  {suggestion.requiresConfirmation
                                                    ? hasCurrentValue ? "Confirm & replace" : "Confirm & apply"
                                                    : hasCurrentValue ? "Replace value" : "Apply"}
                                                </Button>
                                                <Button
                                                  type="button"
                                                  size="small"
                                                  variant="outlined"
                                                  disabled={savingBusinessDetails || loadingTemplates || loadingSavedContext}
                                                  onClick={() => startEditingPersonalizationSuggestion(suggestion)}
                                                  sx={{ textTransform: "none", fontWeight: 750 }}
                                                >
                                                  Edit
                                                </Button>
                                              </>
                                            )}
                                            <Button type="button" size="small" color="inherit" disabled={savingBusinessDetails || loadingTemplates || loadingSavedContext}
                                              onClick={() => dismissPersonalizationSuggestion(suggestion.field)} sx={{ textTransform: "none" }}>
                                              Dismiss
                                            </Button>
                                          </Stack>
                                        </Stack>
                                      </Box>
                                    );
                                  })}
                              </Stack>
                            </Box>
                          )}
                        </Stack>
                      </Collapse>
                    </CardContent>
                  </Card>

                  {catalogError && (
                    <Alert
                      severity="error"
                      sx={{ borderRadius: 2 }}
                      action={
                        <Button type="button" color="inherit" size="small" startIcon={<RefreshRoundedIcon />} onClick={retryCatalog}>
                          Retry
                        </Button>
                      }
                    >
                      {catalogError}
                    </Alert>
                  )}

                  <div className="flex justify-end pt-2">
                    <Button
                      type="submit"
                      variant="contained"
                      size="large"
                      endIcon={<ArrowForwardRoundedIcon />}
                      disabled={businessDescription.trim().length < 20 || loadingTemplates || savingBusinessDetails || loadingSavedContext || displayedBusinessProfileStatus === "LOADING"}
                      sx={{
                        textTransform: "none",
                        fontWeight: 800,
                        minWidth: 200,
                        px: 3,
                        py: 1.25,
                        borderRadius: 2,
                        background: "linear-gradient(135deg,#B98A3D 0%,#886126 100%)",
                        boxShadow: "0 10px 24px -10px rgba(143,105,48,.52)",
                        "&:hover": { background: "linear-gradient(135deg,#A97932 0%,#79521F 100%)" },
                      }}
                    >
                      {displayedBusinessProfileStatus === "LOADING" ? "Loading saved details…" : savingBusinessDetails ? "Saving details…" : loadingTemplates ? "Choosing templates…" : "Save details & choose template"}
                    </Button>
                  </div>
                </Stack>
              </Box>
            </CardContent>
          </Card>

          <Snackbar open={Boolean(toast)} autoHideDuration={5000} onClose={() => setToast(null)} anchorOrigin={{ vertical: "bottom", horizontal: "center" }}>
            <Alert severity={toast?.severity ?? "info"} onClose={() => setToast(null)} variant="filled">
              {toast?.msg}
            </Alert>
          </Snackbar>
        </Container>
      </div>
    </ThemeProvider>
    );
  }

  // -----------------------------------------------------------------------
  // STEP 2: template browse
  // -----------------------------------------------------------------------
  return (
    <ThemeProvider theme={templatePickerTheme}>
      <div
        className="template-picker-page min-h-screen"
        style={{
          background: theme.palette.mode === "dark"
            ? "linear-gradient(135deg, #17150F 0%, #1E1A12 55%, #211B10 100%)"
            : "linear-gradient(135deg, #FBF8F1 0%, #FFFDF9 54%, #F2EBDD 100%)",
        }}
      >
      <Container maxWidth="xl" sx={{ py: { xs: 2, sm: 3, md: 4 }, px: { xs: 1.5, sm: 2, md: 3 } }}>
        <Stack spacing={{ xs: 2, md: 3 }}>
          <Box
            className="template-finder-hero"
            sx={{
              display: "flex",
              flexDirection: { xs: "column", sm: "row" },
              alignItems: { xs: "stretch", sm: "center" },
              justifyContent: "space-between",
              gap: 2,
              p: { xs: 2, sm: 2.5, md: 3 },
              border: "1px solid",
              borderColor: "divider",
              borderRadius: 3,
              bgcolor: "background.paper",
              boxShadow: theme.palette.mode === "dark"
                ? "0 12px 30px rgba(2,6,23,.16)"
                : "0 12px 30px rgba(143,105,48,.045)",
            }}
          >
            <Box sx={{ minWidth: 0, flex: 1 }}>
              <Stack direction={{ xs: "column", md: "row" }} alignItems={{ xs: "flex-start", md: "center" }} justifyContent="space-between" spacing={1} sx={{ mb: 1.25 }}>
                <Button
                  color="inherit"
                  size="small"
                  startIcon={<ArrowBackRoundedIcon />}
                  onClick={() => {
                    setIndustry(null);
                    setTemplates([]);
                    setCatalogError("");
                    setObjectiveFilter("ALL");
                    setProviderFilter("ALL");
                    setBrowseAllCatalog(false);
                    setQuery("");
                    setAiCustomTemplate(null);
                    setAiCustomRecommendation(null);
                    setCustomTemplateError("");
                    lastLoadedQueryKey.current = "";
                  }}
                  sx={{ ml: -0.75, textTransform: "none", fontWeight: 750, color: "text.secondary" }}
                >
                  Edit business details
                </Button>
                <TemplateFinderSteps activeStep={2} />
              </Stack>
              <Typography
                variant="h4"
                fontWeight={900}
                sx={{
                  letterSpacing: "-.04em",
                  lineHeight: 1.12,
                  fontSize: { xs: "1.5rem", sm: "1.85rem", md: "2rem" },
                }}
              >
                Choose a campaign template
              </Typography>
              <Typography color="text.secondary" sx={{ mt: 0.6, fontSize: ".9rem", lineHeight: 1.55 }}>
                Preview ad placements, copy variations, and launch readiness before opening Campaign Builder.
              </Typography>
              <Stack direction="row" useFlexGap flexWrap="wrap" spacing={0.85} sx={{ mt: 1.5 }}>
                <Chip
                  size="small"
                  icon={<BusinessRoundedIcon />}
                  label={businessName.trim() || "Your business"}
                  sx={{ maxWidth: { xs: "100%", sm: 240 }, fontWeight: 650 }}
                />
                <Chip size="small" variant="outlined" label={industryLabel || CAMPAIGN_TEMPLATE_INDUSTRY_LABELS[industry]} />
                {locationOverride.trim() && (
                  <Chip size="small" variant="outlined" label={`Area: ${locationOverride.trim()}`} />
                )}
                {offer.trim() && (
                  <Chip size="small" variant="outlined" color="primary" label={`Offer: ${offer.trim()}`} />
                )}
              </Stack>
            </Box>
          </Box>

          <Stack direction={{ xs: "column", md: "row" }} alignItems={{ xs: "stretch", md: "center" }} justifyContent="space-between" spacing={1}>
            <Box sx={{ flex: 1 }}>
              <AiProcessingDisclosure compact />
            </Box>
            {decisionHistory.length > 0 && (
              <Button
                size="small"
                variant="outlined"
                color="inherit"
                onClick={() => setShowRecentActivity((current) => !current)}
                endIcon={(
                  <ExpandMoreRoundedIcon
                    fontSize="small"
                    sx={{ transform: showRecentActivity ? "rotate(180deg)" : "rotate(0deg)", transition: "transform .2s ease" }}
                  />
                )}
                sx={{
                  alignSelf: { xs: "flex-start", md: "center" },
                  borderColor: "divider",
                  bgcolor: "background.paper",
                  textTransform: "none",
                  fontWeight: 700,
                  borderRadius: 2,
                  flexShrink: 0,
                }}
              >
                Recent activity ({decisionHistory.length})
              </Button>
            )}
          </Stack>

          <Collapse in={showRecentActivity && decisionHistory.length > 0}>
            <Box
              sx={{
                p: 1.5,
                borderRadius: 2.5,
                border: "1px solid",
                borderColor: "divider",
                bgcolor: "background.paper",
              }}
            >
              <Stack direction="row" alignItems="center" justifyContent="space-between" spacing={1} sx={{ mb: 1 }}>
                <Typography variant="subtitle2" fontWeight={850}>
                  Recent template finder activity
                </Typography>
                <Chip size="small" variant="outlined" label={`Last ${Math.min(decisionHistory.length, 5)} of ${decisionHistory.length}`} />
              </Stack>
              <Stack spacing={0.75}>
                {decisionHistory.slice(-5).reverse().map((event, index) => {
                  const eventType = typeof event.eventType === "string" ? event.eventType : "EVENT";
                  const fieldPath = typeof event.fieldPath === "string" ? event.fieldPath : "";
                  const stepId = typeof event.stepId === "string" ? event.stepId.replace(/_/g, " ") : "";
                  const createdAt = event.createdAt instanceof Date
                    ? event.createdAt.toLocaleString()
                    : typeof event.createdAt === "string"
                      ? new Date(event.createdAt).toLocaleString()
                      : "";
                  const labels: Record<string, string> = {
                    FUNNEL_STEP_STARTED: "Started",
                    FUNNEL_STEP_COMPLETED: "Completed",
                    FUNNEL_STEP_ABANDONED: "Step abandoned",
                    SUGGESTION_SHOWN: "AI suggestion shown",
                    SUGGESTION_ACCEPTED: "Suggestion accepted",
                    SUGGESTION_EDITED: "Suggestion edited",
                    SUGGESTION_REJECTED: "Suggestion rejected",
                    SUGGESTION_DISMISSED: "Suggestion dismissed",
                    DRAFT_CREATED: "Template draft created",
                    DRAFT_REVISED: "Template draft revised",
                    DRAFT_HANDED_OFF: "Template handed to Campaign Builder",
                  };
                  return (
                    <Box key={String(event.eventId ?? index)} sx={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 1 }}>
                      <Box sx={{ minWidth: 0 }}>
                        <Typography variant="body2" fontWeight={700}>
                          {labels[eventType] ?? eventType.replace(/_/g, " ")}
                          {stepId ? ` · ${stepId}` : ""}
                        </Typography>
                        {fieldPath && (
                          <Typography variant="caption" color="text.secondary">
                            {fieldPath}
                          </Typography>
                        )}
                      </Box>
                      {createdAt && (
                        <Typography variant="caption" color="text.secondary" sx={{ flexShrink: 0 }}>
                          {createdAt}
                        </Typography>
                      )}
                    </Box>
                  );
                })}
              </Stack>
            </Box>
          </Collapse>

          <Box
            sx={{
              position: { md: "sticky" },
              top: { md: 72 },
              zIndex: 10,
              borderRadius: 3,
              p: { xs: 1.5, md: 1.75 },
              bgcolor: alpha(theme.palette.background.paper, theme.palette.mode === "dark" ? 0.96 : 0.94),
              backdropFilter: "blur(16px)",
              border: "1px solid",
              borderColor: theme.palette.mode === "dark" ? "rgba(148,163,184,.18)" : "rgba(148,163,184,.25)",
              boxShadow: theme.palette.mode === "dark" ? "0 14px 34px rgba(2,6,23,.16)" : "0 14px 34px rgba(30,45,90,.055)",
            }}
          >
            <Stack spacing={1.35}>
              <Stack direction={{ xs: "column", lg: "row" }} alignItems={{ xs: "stretch", lg: "center" }} spacing={1.25}>
                <TextField
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  size="small"
                  fullWidth
                  placeholder="Search templates by goal, format, or use case…"
                  inputProps={{ "aria-label": "Search templates" }}
                  sx={{ flex: 1, minWidth: { lg: 260 } }}
                  InputProps={{
                    startAdornment: (
                      <InputAdornment position="start">
                        <SearchRoundedIcon color="action" fontSize="small" />
                      </InputAdornment>
                    ),
                    endAdornment: query ? (
                      <InputAdornment position="end">
                        <IconButton size="small" onClick={() => setQuery("")} aria-label="Clear search">
                          <CloseRoundedIcon fontSize="small" />
                        </IconButton>
                      </InputAdornment>
                    ) : undefined,
                    sx: { borderRadius: 2, bgcolor: "background.default" },
                  }}
                />

                <Stack direction="row" spacing={0.75} useFlexGap flexWrap="wrap" alignItems="center">
                  {([
                    { value: "ALL", label: "All channels" },
                    { value: "googleAds", label: "Google Ads" },
                    { value: "metaAds", label: "Meta Ads" },
                  ] as const).map((option) => {
                    const active = providerFilter === option.value;
                    return (
                      <Chip
                        key={option.value}
                        size="small"
                        clickable
                        aria-pressed={active}
                        label={option.label}
                        color={active ? "primary" : "default"}
                        variant={active ? "filled" : "outlined"}
                        onClick={() => setProviderFilter(option.value)}
                        sx={{ fontWeight: active ? 750 : 500 }}
                      />
                    );
                  })}

                  <Divider orientation="vertical" flexItem sx={{ mx: 0.25, display: { xs: "none", sm: "block" } }} />

                  {([
                    { value: false, label: "Matched to business" },
                    { value: true, label: "All catalog" },
                  ] as const).map((option) => {
                    const active = browseAllCatalog === option.value;
                    return (
                      <Chip
                        key={String(option.value)}
                        size="small"
                        clickable
                        aria-pressed={active}
                        label={option.label}
                        color={active ? "secondary" : "default"}
                        variant={active ? "filled" : "outlined"}
                        onClick={() => setBrowseAllCatalog(option.value)}
                        sx={{ fontWeight: active ? 750 : 500 }}
                      />
                    );
                  })}

                  <Chip
                    size="small"
                    icon={<TuneRoundedIcon />}
                    label={loadingTemplates ? "Updating…" : `${templates.length} ${templates.length === 1 ? "match" : "matches"}`}
                    variant="outlined"
                    sx={{ fontWeight: 750, bgcolor: "background.default" }}
                  />
                </Stack>
              </Stack>

              <Box
                sx={{
                  display: "flex",
                  alignItems: "center",
                  gap: 1,
                  overflowX: "auto",
                  scrollSnapType: "x mandatory",
                  pt: 0.25,
                  "&::-webkit-scrollbar": { display: "none" },
                  scrollbarWidth: "none",
                }}
              >
                <Typography variant="caption" color="text.secondary" fontWeight={800} sx={{ flexShrink: 0, mr: 0.25 }}>
                  GOAL
                </Typography>
                <Stack direction="row" spacing={0.75} sx={{ flexWrap: "nowrap" }}>
                  {GOAL_OPTIONS.map((option) => {
                    const active = objectiveFilter === option.value;
                    return (
                      <Chip
                        key={option.value}
                        label={option.label}
                        color={active ? "primary" : "default"}
                        variant={active ? "filled" : "outlined"}
                        onClick={() => setObjectiveFilter(option.value)}
                        clickable
                        size="small"
                        aria-pressed={active}
                        sx={{
                          flexShrink: 0,
                          scrollSnapAlign: "start",
                          fontWeight: active ? 700 : 500,
                          transition: "all .15s ease",
                        }}
                      />
                    );
                  })}
                </Stack>
              </Box>
            </Stack>
          </Box>

          {catalogError && (
            <Alert
              severity="error"
              sx={{ borderRadius: 2 }}
              action={
                <Button color="inherit" size="small" startIcon={<RefreshRoundedIcon />} onClick={retryCatalog}>
                  Retry
                </Button>
              }
            >
              {catalogError}
            </Alert>
          )}

          <div className="flex items-center justify-between gap-3 flex-wrap">
            <Stack direction="row" spacing={1} alignItems="baseline">
              <Typography variant="subtitle1" fontWeight={900} sx={{ letterSpacing: "-.025em" }}>
                Templates
              </Typography>
              <Typography variant="caption" color="text.secondary">
                {loadingTemplates
                  ? "Searching catalog…"
                  : aiCustomTemplate && templates.length === 0
                    ? "Showing 1 AI-generated starter template for your plan"
                    : browseAllCatalog
                      ? `Showing ${displayedTemplates.length} from full catalog`
                      : `Showing ${displayedTemplates.length} recommended for your business`}
              </Typography>
            </Stack>
            <Stack direction="row" spacing={1} alignItems="center">
              {aiCustomTemplate && (
                <Button
                  color="inherit"
                  size="small"
                  onClick={() => {
                    setAiCustomTemplate(null);
                    setAiCustomRecommendation(null);
                    setCustomTemplateError("");
                  }}
                  sx={{ textTransform: "none", fontWeight: 700, color: "text.secondary" }}
                >
                  Dismiss AI template
                </Button>
              )}
              {(objectiveFilter !== "ALL" || providerFilter !== "ALL" || browseAllCatalog || query) && (
                <Button
                  color="primary"
                  size="small"
                  onClick={() => { setObjectiveFilter("ALL"); setProviderFilter("ALL"); setBrowseAllCatalog(false); setQuery(""); }}
                  sx={{ textTransform: "none", fontWeight: 800 }}
                >
                  Clear filters
                </Button>
              )}
            </Stack>
          </div>

          
          <Box
            aria-busy={loadingTemplates}
            aria-live="polite"
            sx={{
              display: "grid",
              gap: 2.5,
              gridTemplateColumns: { xs: "1fr", md: "repeat(2, minmax(0, 1fr))", xl: "repeat(3, minmax(0, 1fr))" },
            }}
          >
            {loadingTemplates
              ? Array.from({ length: 6 }).map((_, i) => <TemplateCardSkeleton key={i} />)
              : displayedTemplates.map((item) => {
                  const isAiCustom = Boolean(aiCustomTemplate && item.id === aiCustomTemplate.id);
                  const fitAssessment = assessTemplateBusinessFit({ template: item, profile: fitProfile });
                  const recommendation = isAiCustom
                    ? aiCustomRecommendation ?? undefined
                    : recommendations.find(candidate => candidate.templateId === item.id);
                  return (
                  <Card
                    key={item.id}
                    variant="outlined"
                    sx={{
                      minWidth: 0,
                      borderRadius: 4,
                      height: "100%",
                      display: "flex",
                      flexDirection: "column",
                      position: "relative",
                      overflow: "hidden",
                      borderColor: isAiCustom
                        ? "primary.main"
                        : fitAssessment.domainMismatch
                          ? "warning.main"
                          : theme.palette.divider,
                      bgcolor: "background.paper",
                      boxShadow: theme.palette.mode === "dark" ? "0 8px 28px rgba(2,6,23,.22)" : "0 8px 28px rgba(15,23,42,.045)",
                      transition: "transform .22s ease, box-shadow .22s ease, border-color .22s ease",
                      "&:hover": {
                        transform: "translateY(-3px)",
                        boxShadow: theme.palette.mode === "dark" ? "0 18px 40px -22px rgba(184,138,61,.34)" : "0 18px 40px -22px rgba(143,105,48,.28)",
                        borderColor: "primary.main",
                      },
                      "&:focus-within": {
                        boxShadow: "0 0 0 3px rgba(185,138,61,.28)",
                      },
                    }}
                  >
                    <Box sx={{ p: 1.5, pb: 0 }}>
                      <TemplateCreativeArtwork
                        template={personalizers.personalizeCampaignTemplateStrings(item, currentPersonalization)}
                        businessName={businessName}
                        compact
                        onClick={() => setPreview(item)}
                      />
                    </Box>

                    <CardContent sx={{ minWidth: 0, p: { xs: 2, sm: 2.5 }, display: "flex", flexDirection: "column", flex: 1 }}>
                      <Stack direction="row" spacing={0.75} useFlexGap flexWrap="wrap" alignItems="center" sx={{ minWidth: 0 }}>
                        {isAiCustom && (
                          <Chip
                            size="small"
                            color="primary"
                            variant="outlined"
                            icon={<AutoAwesomeRoundedIcon />}
                            label="AI generated"
                            sx={{ fontWeight: 750 }}
                          />
                        )}
                        <Chip size="small" color="primary" label={OBJECTIVE_LABELS[item.objective] ?? item.objective} sx={{ fontWeight: 750 }} />
                        {item.providers?.includes("googleAds") && (
                          <Chip size="small" icon={<GoogleIcon />} variant="outlined" label="Google" />
                        )}
                        {item.providers?.includes("metaAds") && (
                          <Chip size="small" icon={<FacebookRoundedIcon />} variant="outlined" label="Meta" />
                        )}
                        {!item.providers?.includes("metaAds") && item.marketingPlaybook?.providerPlans.metaAds?.availability === "PREVIEW_ONLY" && (
                          <Chip size="small" color="warning" variant="outlined" label="Meta preview only" />
                        )}
                        {fitAssessment.domainMismatch && (
                          <Chip size="small" color="warning" label={fitAssessment.domainMismatch.badgeLabel} />
                        )}
                      </Stack>

                      <Typography variant="h6" fontWeight={850} sx={{ mt: 1.25, lineHeight: 1.25, fontSize: { xs: "1.05rem", sm: "1.12rem" }, letterSpacing: "-.015em" }}>
                        {personalizers.personalizeCampaignTemplateCopy(item.name, currentPersonalization)}
                      </Typography>

                      <Typography
                        variant="body2"
                        color="text.secondary"
                        sx={{
                          mt: 0.75,
                          lineHeight: 1.55,
                          flex: 1,
                          display: "-webkit-box",
                          WebkitLineClamp: 2,
                          WebkitBoxOrient: "vertical",
                          overflow: "hidden",
                        }}
                      >
                        {personalizers.personalizeCampaignTemplateCopy(item.description, currentPersonalization)}
                      </Typography>

                      <Stack direction="row" spacing={1} useFlexGap flexWrap="wrap" alignItems="center" sx={{ mt: 1.35 }}>
                        <Typography variant="caption" color="text.secondary" fontWeight={700}>
                          {item.googleCampaignType.replace(/_/g, " ")}
                          {item.marketingPlaybook?.useCaseLabel ? ` · ${item.marketingPlaybook.useCaseLabel}` : ""}
                        </Typography>
                        {item.marketingPlaybook?.mustCustomize?.length ? (
                          <Chip
                            size="small"
                            variant="outlined"
                            label={`${item.marketingPlaybook.mustCustomize.length} setup checks`}
                            sx={{ height: 22, fontSize: 11, fontWeight: 650 }}
                          />
                        ) : null}
                      </Stack>

                      {isAiCustom && (
                        <Alert severity="info" variant="outlined" sx={{ mt: 1.25, py: 0.4, px: 1.25, borderRadius: 2 }}>
                          <Typography variant="caption" sx={{ display: "block", lineHeight: 1.45 }}>
                            AI-generated starter draft. Review copy, targeting, URL, and budget before launching.
                          </Typography>
                        </Alert>
                      )}

                      {fitAssessment.domainMismatch && (
                        <Alert severity="warning" variant="outlined" sx={{ mt: 1.25, py: 0.4, px: 1.25, borderRadius: 2 }}>
                          <Typography variant="caption" sx={{ display: "block", lineHeight: 1.45 }}>
                            <strong>Domain notice:</strong> {fitAssessment.domainMismatch.title}. You can still preview, use, and customize it.
                          </Typography>
                        </Alert>
                      )}

                      {recommendation && (
                        <Box sx={{ mt: 1.35, pl: 1.25, borderLeft: 2, borderColor: "primary.main" }}>
                          <Typography variant="caption" color="text.secondary" fontWeight={800}>
                            WHY IT FITS
                          </Typography>
                          <Typography variant="body2" sx={{ mt: 0.2, lineHeight: 1.45, fontSize: "0.84rem" }}>
                            {recommendation.fitReason}
                          </Typography>
                        </Box>
                      )}
                      <Divider sx={{ my: 1.75 }} />
                      <div className="mt-auto flex flex-col gap-2 sm:flex-row">
                        <Button fullWidth variant="outlined" startIcon={<VisibilityRoundedIcon />} onClick={() => setPreview(item)} sx={{ minHeight: 41, borderRadius: 2.5, textTransform: "none", fontWeight: 800, borderColor: "divider", color: "text.primary" }}>
                          Preview
                        </Button>
                        <Button fullWidth variant="contained" endIcon={<ArrowForwardRoundedIcon />} onClick={() => handleUseTemplate(item)} disabled={navigating} sx={{ minHeight: 41, borderRadius: 2.5, textTransform: "none", fontWeight: 850, boxShadow: "0 8px 18px -9px rgba(143,105,48,.48)" }}>
                          {navigating ? "Opening…" : "Use template"}
                        </Button>
                      </div>
                    </CardContent>
                  </Card>
                  );
                })}
          </Box>

          {!loadingTemplates && templates.length === 0 && !aiCustomTemplate && (
            <Card variant="outlined" sx={{ borderStyle: "dashed", borderRadius: 3.5, bgcolor: "background.paper" }}>
              <CardContent sx={{ py: { xs: 5, md: 6.5 }, px: { xs: 2.5, sm: 4 }, textAlign: "center", maxWidth: 680, mx: "auto" }}>
                <Box
                  sx={{
                    width: 48,
                    height: 48,
                    borderRadius: "50%",
                    mx: "auto",
                    mb: 1.75,
                    display: "grid",
                    placeItems: "center",
                    bgcolor: (muiTheme) => alpha(muiTheme.palette.primary.main, 0.12),
                    color: "primary.main",
                  }}
                >
                  <AutoAwesomeRoundedIcon />
                </Box>
                <Typography variant="h6" fontWeight={850}>No catalog templates match these filters</Typography>
                <Typography variant="body2" color="text.secondary" sx={{ mt: 0.75, mb: 2.5, lineHeight: 1.6 }}>
                  {query
                    ? `No ready-made template matched "${query}". Generate a custom AI starter template for your plan, or adjust your filters.`
                    : "No ready-made template fits this exact filter combination. Generate a custom AI starter template for your business or reset filters."}
                </Typography>

                {customTemplateError && (
                  <Alert severity="error" variant="outlined" sx={{ mb: 2.25, textAlign: "left", borderRadius: 2 }} onClose={() => setCustomTemplateError("")}>
                    {customTemplateError}
                  </Alert>
                )}

                <Stack direction={{ xs: "column", sm: "row" }} spacing={1.25} justifyContent="center" sx={{ mb: 2.25 }}>
                  <Button
                    variant="contained"
                    startIcon={generatingCustomTemplate ? <CircularProgress size={16} color="inherit" /> : <AutoAwesomeRoundedIcon />}
                    onClick={() => { void handleGenerateCustomTemplate(); }}
                    disabled={generatingCustomTemplate}
                    sx={{
                      textTransform: "none",
                      fontWeight: 850,
                      borderRadius: 2.5,
                      px: 2.5,
                      background: "linear-gradient(135deg,#B98A3D 0%,#886126 100%)",
                      boxShadow: "0 10px 22px -10px rgba(143,105,48,.48)",
                    }}
                  >
                    {generatingCustomTemplate
                      ? "Generating AI template…"
                      : query.trim()
                        ? `Create AI template for "${query.trim().slice(0, 28)}"`
                        : "Create custom AI template"}
                  </Button>
                  {!browseAllCatalog && (
                    <Button
                      variant="outlined"
                      color="secondary"
                      onClick={() => { setBrowseAllCatalog(true); setObjectiveFilter("ALL"); setProviderFilter("ALL"); setQuery(""); }}
                      sx={{ textTransform: "none", fontWeight: 750, borderRadius: 2.5 }}
                    >
                      Browse full catalog
                    </Button>
                  )}
                  <Button
                    variant="outlined"
                    color="inherit"
                    onClick={() => { setObjectiveFilter("ALL"); setProviderFilter("ALL"); setQuery(""); }}
                    sx={{ textTransform: "none", fontWeight: 750, borderRadius: 2.5, borderColor: "divider" }}
                  >
                    Reset filters
                  </Button>
                </Stack>

                <Stack direction="row" spacing={1} justifyContent="center" useFlexGap flexWrap="wrap">
                  {GOAL_OPTIONS.filter((o) => o.value !== "ALL" && o.value !== objectiveFilter).slice(0, 3).map((o) => (
                    <Chip key={o.value} size="small" label={o.label} clickable variant="outlined" onClick={() => { setObjectiveFilter(o.value); setQuery(""); }} />
                  ))}
                </Stack>
              </CardContent>
            </Card>
          )}
        </Stack>

        <PreviewDialog
          key={preview?.id ?? "closed"}
          open={Boolean(preview)}
          template={preview ? personalizers.personalizeCampaignTemplateStrings(preview, currentPersonalization) : null}
          businessName={businessName}
          fitProfile={fitProfile}
          onClose={() => setPreview(null)}
          onUse={handleUseTemplate}
        />

        <Snackbar open={Boolean(toast)} autoHideDuration={5000} onClose={() => setToast(null)} anchorOrigin={{ vertical: "bottom", horizontal: "center" }}>
          <Alert severity={toast?.severity ?? "info"} onClose={() => setToast(null)} variant="filled">
            {toast?.msg}
          </Alert>
        </Snackbar>
      </Container>
      </div>
    </ThemeProvider>
  );
}