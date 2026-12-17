"use client";

import { useEffect, useRef, useState } from "react";
import { useAuth } from "@clerk/nextjs";
import { useRouter } from "next/navigation";
import {
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  Chip,
  CircularProgress,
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
} from "@mui/material";
import { alpha, useTheme } from "@mui/material/styles";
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
import BoltRoundedIcon from "@mui/icons-material/BoltRounded";
import CheckCircleRoundedIcon from "@mui/icons-material/CheckCircleRounded";
import ContentCopyRoundedIcon from "@mui/icons-material/ContentCopyRounded";
import CheckRoundedIcon from "@mui/icons-material/CheckRounded";
import RefreshRoundedIcon from "@mui/icons-material/RefreshRounded";
import * as personalizers from "@/features/campaign-template-picker/campaign-template-personalization";
import { saveTemplateHandoff, prepareTemplateHandoff, truncateSafe, getTemplateCreativeFormats } from "@/features/campaign-template-picker/campaign-template-handoff";
import { fetchCampaignTemplates } from "@/lib/campaign-template-api";
import {
  CAMPAIGN_TEMPLATE_INDUSTRY_LABELS,
  type CampaignStarterTemplate,
  type CampaignTemplateIndustry,
  type CampaignTemplateObjective,
  type CampaignTemplatePersonalizationData,
  type CampaignTemplateMarketingPlaybook,
  type CampaignTemplateRecommendation,
  type CampaignTemplatePersonalizationField,
  type CampaignTemplatePersonalizationSuggestion,
  type CampaignTemplatePersonalizationSuggestionsResponse,
} from "@/features/campaign-template-picker/campaign-template-picker.types";

import { TemplateAdPreviewGallery } from "@/features/campaign-template-picker/template-ad-preview-gallery";

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

const OBJECTIVE_OPTIONS: Array<{ value: CampaignTemplateObjective | "ALL"; label: string }> = [
  { value: "ALL", label: "All objectives" },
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
      p.description?.trim() ? truncateSafe(p.description.trim(), 280) : "",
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
  const accent = c.accentColor || "#4f46e5";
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
          height: compact ? 210 : "auto",
          minHeight: compact ? 210 : 320,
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
        <div className="relative z-10 mt-auto flex items-center gap-2 pt-3">
          <span className="inline-flex items-center rounded-full px-3 py-1.5 text-[10px] font-extrabold text-white shadow-sm" style={{ backgroundColor: accent }}>{c.cta}</span>
          <span className="rounded-full border border-white/70 bg-white/65 px-2.5 py-1 text-[9px] font-bold tracking-wide text-slate-600 backdrop-blur">CREATIVE CONCEPT</span>
        </div>
      </Box>
      <Box className="flex items-center justify-between gap-3" sx={{ px: 1.75, py: 1.1, bgcolor: "background.paper" }}>
        <Typography variant="caption" fontWeight={800}>Visual direction</Typography>
        <Typography variant="caption" color="text.secondary" sx={{ textAlign: "right" }}>{c.aspectRatio} · {c.style}</Typography>
      </Box>
    </div>
  );
}

function getProviderCreativeFormatGroups(template: CampaignStarterTemplate) {
  const grouped = new Map<string, { formats: Set<string>; placements: Set<string> }>();
  for (const provider of template.providers ?? []) {
    grouped.set(provider, { formats: new Set<string>(), placements: new Set<string>() });
  }
  for (const format of getTemplateCreativeFormats(template)) {
    const current = grouped.get(format.provider) ?? { formats: new Set<string>(), placements: new Set<string>() };
    current.formats.add(format.format.replace(/_/g, " ").replace("SINGLE ", ""));
    for (const placement of format.placements) current.placements.add(placement.replace(/_/g, " "));
    grouped.set(format.provider, current);
  }
  return [...grouped.entries()].map(([provider, values]) => ({
    provider,
    formats: values.formats.size > 0
      ? [...values.formats]
      : provider === "googleAds" && template.googleCampaignType === "SEARCH"
        ? ["Text-only search"]
        : provider === "googleAds" && template.googleCampaignType === "PERFORMANCE_MAX"
          ? ["Performance Max Asset Group"]
          : ["Campaign setup"],
    placements: [...values.placements],
  }));
}

// ---------------------------------------------------------------------------
// Skeleton
// ---------------------------------------------------------------------------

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

function MarketingPlaybookPreview({ playbook }: { playbook: CampaignTemplateMarketingPlaybook }) {
  const providerRows = [
    ...(playbook.providerPlans.googleAds ? [{
      provider: "Google Ads",
      availability: playbook.providerPlans.googleAds.availability,
      summary: `${playbook.providerPlans.googleAds.campaignType.replace(/_/g, " ")} · ${playbook.providerPlans.googleAds.performanceGoal.replace(/_/g, " ")}`,
      destination: playbook.providerPlans.googleAds.destinationIntent,
      prerequisites: playbook.providerPlans.googleAds.prerequisites,
    }] : []),
    ...(playbook.providerPlans.metaAds ? [{
      provider: "Meta Ads",
      availability: playbook.providerPlans.metaAds.availability,
      summary: `${playbook.providerPlans.metaAds.objective.replace(/_/g, " ")} · ${playbook.providerPlans.metaAds.optimizationGoal.replace(/_/g, " ")}`,
      destination: playbook.providerPlans.metaAds.destinationIntent,
      prerequisites: playbook.providerPlans.metaAds.prerequisites,
    }] : []),
  ];
  return (
    <Stack spacing={2.25}>
      <Alert severity="info" variant="outlined">
        <strong>Prefilled:</strong> campaign objective/type, the playbook&apos;s purposeful campaign hierarchy, editable copy frameworks and provider creative requirements.
        <br />
        <strong>Still to confirm:</strong> destination URL, budget, bidding, schedule, connected account, conversion action/tracking resources, location/audience selections and final media assets. Nothing here activates targeting or launches a campaign.
      </Alert>
      <Box sx={{ p: 2, border: 1, borderColor: "divider", borderRadius: 3, bgcolor: "background.paper" }}>
        <Stack direction="row" spacing={1} useFlexGap flexWrap="wrap" alignItems="center">
          <Chip size="small" color="primary" label={playbook.useCaseLabel} />
          <Chip size="small" variant="outlined" label={playbook.strategy.funnelStage.toLowerCase()} />
          <Chip size="small" variant="outlined" label={playbook.verticalId.replace(/_/g, " ")} />
          {playbook.subIndustry && <Chip size="small" variant="outlined" label={playbook.subIndustry} />}
          {playbook.version && <Chip size="small" variant="outlined" label={`Playbook v${playbook.version}`} />}
          {playbook.lifecycleStatus && <Chip size="small" variant="outlined" color={playbook.lifecycleStatus === "ACTIVE" ? "success" : "warning"} label={playbook.lifecycleStatus.toLowerCase()} />}
        </Stack>
        <Typography variant="h6" fontWeight={850} sx={{ mt: 1.5 }}>{playbook.strategy.businessProblem}</Typography>
        <Typography variant="body2" color="text.secondary" sx={{ mt: 1, lineHeight: 1.7 }}>{playbook.strategy.whyThisFits}</Typography>
        <Typography variant="subtitle2" fontWeight={800} sx={{ mt: 1.75 }}>Primary customer action</Typography>
        <Typography variant="body2">{playbook.strategy.primaryAction}</Typography>
        <div className="mt-3 grid grid-cols-1 gap-3 md:grid-cols-2">
          <div>
            <Typography variant="caption" color="text.secondary" fontWeight={800}>USE THIS WHEN</Typography>
            {playbook.strategy.whenToUse.map(value => <Typography key={value} variant="body2" color="text.secondary">• {value}</Typography>)}
          </div>
          <div>
            <Typography variant="caption" color="text.secondary" fontWeight={800}>AVOID WHEN</Typography>
            {playbook.strategy.whenNotToUse.map(value => <Typography key={value} variant="body2" color="text.secondary">• {value}</Typography>)}
          </div>
        </div>
        <Typography variant="caption" color="text.secondary" display="block" sx={{ mt: 1.75 }}>MESSAGE ANGLES</Typography>
        <div className="mt-2 grid grid-cols-1 gap-2 md:grid-cols-3">
          {playbook.strategy.messageAngles.map(angle => (
            <Box key={angle.id} sx={{ p: 1.5, border: 1, borderColor: "divider", borderRadius: 2 }}>
              <Typography variant="body2" fontWeight={750}>{angle.label}</Typography>
              <Typography variant="caption" color="text.secondary">{angle.angle}</Typography>
              {angle.proofRequired.length > 0 &&
                <Typography variant="caption" color="text.secondary" display="block" sx={{ mt: 0.75 }}>Confirm: {angle.proofRequired.join(" · ")}</Typography>}
            </Box>
          ))}
        </div>
      </Box>
      <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
        <Box sx={{ p: 2, border: 1, borderColor: "divider", borderRadius: 3, bgcolor: "background.paper" }}>
          <Typography variant="subtitle2" fontWeight={850}>Best-fit business</Typography>
          <Typography variant="body2" color="text.secondary" sx={{ mt: 0.75 }}>{playbook.businessFit.summary}</Typography>
          <Typography variant="caption" color="text.secondary" display="block" sx={{ mt: 1.25 }}>PRODUCT CATEGORIES</Typography>
          <Typography variant="body2">{playbook.businessFit.productCategories.join(" · ")}</Typography>
          <Typography variant="caption" color="text.secondary" display="block" sx={{ mt: 1.25 }}>BUSINESS MODELS</Typography>
          <Typography variant="body2">{playbook.businessFit.businessModels.map(v => v.replace(/_/g, " ")).join(" · ")}</Typography>
          <Typography variant="caption" color="text.secondary" display="block" sx={{ mt: 1.25 }}>NOT A FIT WHEN</Typography>
          {playbook.businessFit.notSuitableFor.map(item => <Typography key={item} variant="body2" color="text.secondary">• {item}</Typography>)}
        </Box>
        <Box sx={{ p: 2, border: 1, borderColor: "divider", borderRadius: 3, bgcolor: "background.paper" }}>
          <Typography variant="subtitle2" fontWeight={850}>Audience segments</Typography>
          {playbook.audienceSegments.map(segment => (
            <Box key={segment.id} sx={{ mt: 1.25 }}>
              <Typography variant="body2" fontWeight={750}>{segment.label}</Typography>
              <Typography variant="body2" color="text.secondary">{segment.intent}</Typography>
              <Typography variant="caption" color="text.secondary">{segment.rationale}</Typography>
            </Box>
          ))}
        </Box>
      </div>
      <Box sx={{ p: 2, border: 1, borderColor: "divider", borderRadius: 3, bgcolor: "background.paper" }}>
        <Typography variant="subtitle2" fontWeight={850}>Provider plan</Typography>
        <Stack spacing={1.5} sx={{ mt: 1.25 }}>
          {providerRows.map(row => (
            <Box key={row.provider} sx={{ p: 1.5, borderRadius: 2, bgcolor: "background.default" }}>
              <Stack direction="row" justifyContent="space-between" alignItems="center" spacing={1}>
                <Typography variant="body2" fontWeight={800}>{row.provider}</Typography>
                <Chip size="small" color={row.availability === "SUPPORTED" ? "success" : "warning"} label={row.availability.replace(/_/g, " ")} />
              </Stack>
              <Typography variant="body2" sx={{ mt: 0.5 }}>{row.summary}</Typography>
              <Typography variant="caption" color="text.secondary" display="block" sx={{ mt: 0.5 }}>Destination: {row.destination}</Typography>
              <Typography variant="caption" color="text.secondary" display="block" sx={{ mt: 0.5 }}>Prerequisites: {row.prerequisites.join(" · ")}</Typography>
              {row.provider === "Meta Ads" && playbook.providerPlans.metaAds?.limitation &&
                <Alert severity="warning" sx={{ mt: 1 }}>{playbook.providerPlans.metaAds.limitation}</Alert>}
            </Box>
          ))}
        </Stack>
        {playbook.providerPlans.googleAds?.adGroups?.map(group => (
          <Box key={group.id} sx={{ mt: 1.25, p: 1.5, border: 1, borderColor: "divider", borderRadius: 2 }}>
            <Typography variant="body2" fontWeight={800}>{group.name}</Typography>
            <Typography variant="body2" color="text.secondary">{group.purpose} {group.rationale}</Typography>
            <Typography variant="caption" color="text.secondary" display="block" sx={{ mt: 0.75 }}>Suggested keyword themes (recommendation only; not applied): {group.keywordThemes.join(" · ")}</Typography>
            {group.suggestedMatchType && <Typography variant="caption" color="text.secondary" display="block" sx={{ mt: 0.5 }}>Suggested starting match type: {group.suggestedMatchType} · Available choices: {(group.matchTypeOptions ?? ["BROAD", "PHRASE", "EXACT"]).join(" / ")}</Typography>}
            <Typography variant="caption" color="text.secondary" display="block" sx={{ mt: 0.5 }}>
              Negative keyword themes (review before use): {group.negativeKeywordThemes?.length ? group.negativeKeywordThemes.join(" · ") : "No negative themes pre-filled; review real search terms before excluding traffic."}
            </Typography>
            <Typography variant="caption" color="text.secondary" display="block" sx={{ mt: 0.5 }}>Add or edit actual keywords in the Search Ad Group. These template themes are not submitted as targeting until the advertiser reviews and enters them.</Typography>
            {group.negativeKeywordRationale && <Typography variant="caption" color="text.secondary" display="block" sx={{ mt: 0.35 }}>{group.negativeKeywordRationale}</Typography>}
          </Box>
        ))}
        {playbook.providerPlans.googleAds?.assetGroup &&
          <Box sx={{ mt: 1.25, p: 1.5, border: 1, borderColor: "divider", borderRadius: 2 }}>
            <Typography variant="body2" fontWeight={800}>{playbook.providerPlans.googleAds.assetGroup.name}</Typography>
            <Typography variant="body2" color="text.secondary">{playbook.providerPlans.googleAds.assetGroup.rationale}</Typography>
            <Typography variant="caption" color="text.secondary" display="block" sx={{ mt: 0.75 }}>Performance Max search themes (not Search keywords; recommendation only): {playbook.providerPlans.googleAds.assetGroup.searchThemeSuggestions.length ? playbook.providerPlans.googleAds.assetGroup.searchThemeSuggestions.join(" · ") : "No search-theme suggestions are supplied by this playbook."}</Typography>
          </Box>}
      </Box>
      <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
        <Box sx={{ p: 2, border: 1, borderColor: "divider", borderRadius: 3, bgcolor: "background.paper" }}>
          <Typography variant="subtitle2" fontWeight={850}>Creative direction</Typography>
          <Typography variant="body2" color="text.secondary" sx={{ mt: 0.75 }}>{playbook.creativePlan.concept}</Typography>
          <Typography variant="caption" color="text.secondary" display="block" sx={{ mt: 1 }}>COPY APPROACH</Typography>
          <Typography variant="body2">{playbook.creativePlan.copyApproach}</Typography>
          <Typography variant="caption" color="text.secondary" display="block" sx={{ mt: 1 }}>FORMAT IDEAS</Typography>
          {playbook.creativePlan.formatRecommendations.map(value => <Typography key={value} variant="body2" color="text.secondary">• {value}</Typography>)}
          <Typography variant="caption" color="text.secondary" display="block" sx={{ mt: 1 }}>ASSETS TO PREPARE</Typography>
          {playbook.creativePlan.requiredAssets.map(value => <Typography key={value} variant="body2" color="text.secondary">• {value}</Typography>)}
        </Box>
        <Box sx={{ p: 2, border: 1, borderColor: "divider", borderRadius: 3, bgcolor: "background.paper" }}>
          <Typography variant="subtitle2" fontWeight={850}>Setup checklist</Typography>
          {playbook.setupRequirements.map(requirement => (
            <Box key={requirement.id} sx={{ mt: 1 }}>
              <Stack direction="row" spacing={1} alignItems="center">
                <Typography variant="body2" fontWeight={750}>{requirement.label}</Typography>
                <Chip size="small" variant="outlined" label={requirement.requiredBeforeLaunch ? "Required" : "Optional"} />
                <Chip size="small" variant="outlined" label={requirement.inputType.replace(/_/g, " ").toLowerCase()} />
              </Stack>
              <Typography variant="caption" color="text.secondary">{requirement.whyNeeded}</Typography>
            </Box>
          ))}
        </Box>
      </div>
      <Box sx={{ p: 2, border: 1, borderColor: "divider", borderRadius: 3, bgcolor: "background.paper" }}>
        <Typography variant="subtitle2" fontWeight={850}>Measurement plan</Typography>
        <Typography variant="body2" sx={{ mt: 0.5 }}>{playbook.measurement.primaryOutcome}</Typography>
        <Typography variant="caption" color="text.secondary" display="block" sx={{ mt: 1 }}>Supporting metrics: {playbook.measurement.supportingMetrics.join(" · ")}</Typography>
        <Typography variant="caption" color="text.secondary" display="block" sx={{ mt: 0.5 }}>Tracking to verify: {playbook.measurement.trackingRequirements.join(" · ")}</Typography>
      </Box>
    </Stack>
  );
}

function PreviewDialog({
  open,
  template,
  businessName,
  onClose,
  onUse,
}: {
  open: boolean;
  template: CampaignStarterTemplate | null;
  businessName?: string;
  onClose: () => void;
  onUse: (t: CampaignStarterTemplate) => void;
}) {
  const theme = useTheme();
  const fullScreen = useMediaQuery(theme.breakpoints.down("sm"));
  const [tab, setTab] = useState(0);
  const creativeFormats = template ? getTemplateCreativeFormats(template) : [];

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
          <DialogTitle sx={{ px: { xs: 2, sm: 3 }, py: 2.5, pr: 7, background: "linear-gradient(120deg, rgba(238,242,255,.96), rgba(248,250,252,.98) 58%, rgba(245,243,255,.96))", borderBottom: 1, borderColor: "divider" }}>
            <div className="mb-2 flex flex-wrap items-center gap-2">
              <Chip size="small" color="primary" label={OBJECTIVE_LABELS[template.objective] ?? template.objective} />
              <Chip size="small" variant="outlined" label={CAMPAIGN_TEMPLATE_INDUSTRY_LABELS[template.industry]} />
              {template.providers?.includes("googleAds") && <Chip size="small" icon={<GoogleIcon />} label="Google Ads" variant="outlined" />}
              {template.providers?.includes("metaAds") && <Chip size="small" icon={<FacebookRoundedIcon />} label="Meta Ads" variant="outlined" />}
              {template.marketingPlaybook?.providerPlans.metaAds?.availability === "PREVIEW_ONLY" &&
                <Chip size="small" icon={<FacebookRoundedIcon />} label="Meta · preview only" color="warning" variant="outlined" />}
            </div>
            <Typography component="div" variant="h5" fontWeight={900} sx={{ letterSpacing: "-.045em", lineHeight: 1.15 }}>{template.name}</Typography>
            <Typography variant="body2" color="text.secondary" sx={{ mt: 0.75, maxWidth: 780, lineHeight: 1.6 }}>{template.description}</Typography>
            <IconButton onClick={onClose} sx={{ position: "absolute", right: 12, top: 12, bgcolor: "rgba(255,255,255,.72)", "&:hover": { bgcolor: "#fff" } }} aria-label="Close preview">
              <CloseRoundedIcon />
            </IconButton>
          </DialogTitle>
          <Box sx={{ px: { xs: 1, sm: 3 }, borderBottom: 1, borderColor: "divider", bgcolor: "background.paper" }}>
            <Tabs value={tab} onChange={(_, v) => setTab(v)} variant="scrollable" scrollButtons="auto" sx={{ minHeight: 54, "& .MuiTab-root": { minHeight: 54, textTransform: "none", fontWeight: 800, fontSize: 13 } }}>
              <Tab label="Ad preview" /><Tab label="Copy & messaging" /><Tab label="Creative requirements" />
              {template.marketingPlaybook && <Tab label="Strategy & setup" />}
            </Tabs>
          </Box>
          <DialogContent dividers sx={{ minHeight: 420, maxHeight: { sm: "66vh" }, p: { xs: 2, sm: 3 }, bgcolor: "background.default" }}>
            {tab === 0 && (
              <Stack spacing={2.5}>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <Typography variant="subtitle1" fontWeight={900}>How the ad could look</Typography>
                    <Typography variant="caption" color="text.secondary">Illustrative layouts using this template’s sample copy and creative direction.</Typography>
                  </div>
                  <Chip size="small" icon={<VisibilityRoundedIcon />} label="Preview only" variant="outlined" />
                </div>
                <TemplateAdPreviewGallery template={template} businessName={businessName} />
                {creativeFormats.length > 0 && (
                  <Box sx={{ p: 2, border: 1, borderColor: "divider", borderRadius: 3, bgcolor: "background.paper" }}>
                    <Typography variant="caption" fontWeight={900} color="text.secondary">AVAILABLE CREATIVE FORMATS</Typography>
                    <div className="mt-2 flex flex-wrap gap-2">
                      {creativeFormats.map((format) => <Chip key={format.id} size="small" variant="outlined" label={`${format.provider === "googleAds" ? "Google" : "Meta"} · ${format.format.replace(/_/g, " ")}`} />)}
                    </div>
                  </Box>
                )}
                <Alert severity="info" variant="outlined" sx={{ borderRadius: 2.5 }}>
                  These are design previews, not exact live-placement screenshots. Actual media, account eligibility and provider rendering are verified separately in the campaign workflow.
                </Alert>
              </Stack>
            )}
            {tab === 1 && (
              <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                <CopyBlock label="Meta primary text" value={template.metaPrimaryText} />
                <CopyBlock label="Meta headline" value={template.metaHeadline} />
                <CopyBlock label="Meta description" value={template.metaDescription} />
                <CopyBlock label="Google headlines" value={safeArray(template.googleHeadlines).join("\n")} multiline />
                <CopyBlock label="Google descriptions" value={safeArray(template.googleDescriptions).join("\n")} multiline />
              </div>
            )}
            {tab === 2 && (
              <Stack spacing={2.5}>
                <Box sx={{ p: 2.25, borderRadius: 3, border: 1, borderColor: "divider", bgcolor: "background.paper" }}>
                  <Typography variant="subtitle1" fontWeight={900}>Creative direction</Typography>
                  <div className="mt-2 flex flex-wrap gap-2">
                    <Chip size="small" label={template.creative?.formatLabel ?? "—"} />
                    <Chip size="small" label={`Aspect ratio ${template.creative?.aspectRatio ?? "—"}`} />
                    <Chip size="small" label={template.creative?.style ?? "—"} />
                    <Chip size="small" label={(template.creative?.layout ?? "—").replace(/_/g, " ")} />
                  </div>
                  <Typography variant="body2" color="text.secondary" sx={{ mt: 1.5, lineHeight: 1.75 }}>{template.creative?.visualDirection || "No visual direction provided."}</Typography>
                </Box>
                <div className="flex flex-wrap items-end justify-between gap-2">
                  <div>
                    <Typography variant="subtitle1" fontWeight={900}>Provider & placement requirements</Typography>
                    <Typography variant="caption" color="text.secondary">Format recommendations carried into the campaign builder.</Typography>
                  </div>
                  <Typography variant="caption" color="text.secondary">{creativeFormats.length} creative options</Typography>
                </div>
                {creativeFormats.length === 0 ? (
                  <Alert severity="info">This template has no visual media format for its provider campaign type.</Alert>
                ) : (
                  <div className="grid grid-cols-1 gap-3 xl:grid-cols-2">
                    {creativeFormats.map((format) => (
                      <Box key={format.id} className="template-format-card" sx={{ p: 2, border: 1, borderColor: "divider", borderRadius: 3, bgcolor: "background.paper", minWidth: 0 }}>
                        <Stack direction="row" spacing={0.75} useFlexGap flexWrap="wrap" alignItems="center">
                          <Chip size="small" color="primary" label={format.provider === "googleAds" ? "Google Ads" : "Meta Ads"} />
                          <Chip size="small" variant="outlined" label={format.format.replace(/_/g, " ")} />
                          {format.deliveryModel === "ASSET_INPUT" && <Chip size="small" variant="outlined" color="info" label="Asset input" />}
                        </Stack>
                        <Typography variant="caption" color="text.secondary" display="block" sx={{ mt: 1.25, lineHeight: 1.6, overflowWrap: "anywhere" }}>
                          Placements: {format.placements.map((placement) => placement.replace(/_/g, " ")).join(", ")}
                        </Typography>
                        <Typography variant="caption" color="text.secondary" display="block" sx={{ mt: 0.75, lineHeight: 1.6 }}>
                          Copy fields: {[`Primary text ${format.copyRequirements.primaryTextRequired ? "required" : "optional"}`, `Headline ${format.copyRequirements.headlineRequired ? "required" : "optional"}`, `Description ${format.copyRequirements.descriptionRequired ? "required" : "optional"}`, `Call to action ${format.copyRequirements.callToActionRequired ? "required" : "optional"}`, `Destination URL ${format.copyRequirements.destinationUrlRequired ? "required" : "optional"}`].join(" · ")}
                        </Typography>
                        {format.format === "SINGLE_IMAGE" && <Box sx={{ mt: 1, display: "grid", gap: 0.75 }}>{format.placementRequirements.map((requirement) => <Typography key={requirement.placement} variant="body2" sx={{ fontSize: 12.5 }}>{requirement.placement.replace(/_/g, " ")} · Minimum {requirement.minAssets ?? format.media.minAssets} image · Recommended {requirement.aspectRatios.join(", ")}</Typography>)}</Box>}
                        {format.format === "SINGLE_VIDEO" && (
                          <Typography variant="body2" sx={{ mt: 1, fontSize: 12.5 }}>
                            {format.media.minAssets === 0 ? "Optional video asset" : `Minimum ${format.media.minAssets} video`}{format.placementRequirements.map((requirement) => ` · ${requirement.placement.replace(/_/g, " ")}: ${requirement.aspectRatios.join(", ")}`).join("")}
                            {format.media.recommendedDurationSeconds
                              ? ` · Recommended duration ${format.media.recommendedDurationSeconds.min}–${format.media.recommendedDurationSeconds.max} seconds`
                              : format.provider === "metaAds"
                                ? " · Duration depends on selected Meta placement and objective"
                                : ""}
                          </Typography>
                        )}
                        {format.format === "CAROUSEL" && (
                          <Box sx={{ mt: 1.25 }}>
                            <Typography variant="body2" sx={{ fontSize: 12.5 }}>
                              {format.media.minCards}–{format.media.maxCards} ordered cards
                              {format.media.maxCardsWithMultiShareOptimization ? ` · Up to ${format.media.maxCardsWithMultiShareOptimization} with multi-share optimization` : ""}
                            </Typography>
                            <div className="mt-3 grid grid-cols-3 gap-2">
                              {format.media.cards.map((card) => (
                                <div key={card.position} className="min-w-0 rounded-xl border border-slate-200 bg-slate-50 p-2">
                                  <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-white text-xs font-black text-slate-700 shadow-sm">{card.position}</span>
                                  <p className="mt-2 break-words text-[10px] font-bold text-slate-700">{card.media.kind} · {card.media.aspectRatios.join(", ")}</p>
                                  <p className="mt-1 break-words text-[10px] leading-4 text-slate-500">{card.headline ?? "Card headline"}</p>
                                </div>
                              ))}
                            </div>
                          </Box>
                        )}
                      </Box>
                    ))}
                  </div>
                )}
                <Alert severity="info" variant="outlined" sx={{ borderRadius: 2.5 }}>
                  These are template recommendations. They do not attach media or bypass provider and connected-account capability checks.
                </Alert>
              </Stack>
            )}
            {tab === 3 && template.marketingPlaybook && (
              <MarketingPlaybookPreview playbook={template.marketingPlaybook} />
            )}
          </DialogContent>
          <DialogActions sx={{ p: { xs: 1.5, sm: 2.25 }, bgcolor: "background.paper", borderTop: 1, borderColor: "divider" }}>
            <Button color="inherit" onClick={onClose} sx={{ textTransform: "none", fontWeight: 700 }}>Close</Button>
            <Button variant="contained" endIcon={<ArrowForwardRoundedIcon />} onClick={() => onUse(template)} sx={{ textTransform: "none", fontWeight: 850, borderRadius: 2.5, px: 2.5, background: "linear-gradient(135deg,#4f46e5 0%,#7c3aed 100%)", boxShadow: "0 10px 22px -10px rgba(79,70,229,.62)" }}>
              Customize this template
            </Button>
          </DialogActions>
        </>
      )}
    </Dialog>
  );
}

// ---------------------------------------------------------------------------
// Main page
// ---------------------------------------------------------------------------

export default function CampaignTemplatePickerPage() {
  const router = useRouter();
  const { isLoaded, isSignedIn } = useAuth();
  const theme = useTheme();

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

  const [industry, setIndustry] = useState<CampaignTemplateIndustry | null>(null);
  const [industryLabel, setIndustryLabel] = useState("");
  const [objectiveFilter, setObjectiveFilter] = useState<CampaignTemplateObjective | "ALL">("ALL");
  const [query, setQuery] = useState("");
  const [templates, setTemplates] = useState<CampaignStarterTemplate[]>([]);
  const [recommendations, setRecommendations] = useState<CampaignTemplateRecommendation[]>([]);
  const [matchingExplanation, setMatchingExplanation] = useState("");
  const [loadingTemplates, setLoadingTemplates] = useState(false);
  const [catalogError, setCatalogError] = useState("");
  const [preview, setPreview] = useState<CampaignStarterTemplate | null>(null);
  const [toast, setToast] = useState<ToastState>(null);
  const [navigating, setNavigating] = useState(false);

  const lastLoadedQueryKey = useRef("");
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

  const analyzeBusinessForPersonalization = async () => {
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
      setDismissedSuggestionFields(new Set());
      setAppliedSuggestionFields(new Set());
      setEditingSuggestionFields(new Set());
      setEditedSuggestionValues({});
    } catch (error) {
      setPersonalizationAnalysisError(
        error instanceof Error ? error.message : "Unable to analyze your business right now.",
      );
    } finally {
      personalizationAnalysisInFlight.current = false;
      setAnalyzingPersonalization(false);
    }
  };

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
    setAppliedSuggestionFields((current) => new Set(current).add(suggestion.field));
    cancelEditingPersonalizationSuggestion(suggestion.field);
  };

  const dismissPersonalizationSuggestion = (field: CampaignTemplatePersonalizationField) => {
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
          if (shouldHydrateSavedContext && !manuallyEditedPersonalizationFields.current.productOrService) setProductOrService(savedFields?.productOrService ?? "");
          if (shouldHydrateSavedContext && !manuallyEditedPersonalizationFields.current.targetCustomer) setTargetCustomer(savedFields?.targetCustomer ?? "");
          if (shouldHydrateSavedContext && !manuallyEditedPersonalizationFields.current.differentiator) setDifferentiator(savedFields?.differentiator ?? "");
          if (shouldHydrateSavedContext && !manuallyEditedPersonalizationFields.current.workflow) setWorkflow(savedFields?.workflow ?? "");
          if (shouldHydrateSavedContext && !manuallyEditedPersonalizationFields.current.offer) setOffer(savedFields?.offer ?? "");
          if (shouldHydrateSavedContext && !manuallyEditedPersonalizationFields.current.locationOverride) setLocationOverride(savedFields?.locationOverride ?? "");
        } else if (profile && shouldHydrateSavedContext) {
          if (!manuallyEditedFields.current.businessName) setBusinessName(profile.businessName ?? "");
          if (!manuallyEditedFields.current.websiteUrl) setWebsiteUrl(profile.websiteUrl ?? "");
          if (!manuallyEditedFields.current.businessDescription) setBusinessDescription(buildBusinessProfileContext(profile));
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
      search: query.trim(),
    });
    if (lastLoadedQueryKey.current === requestKey) return;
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
    }, 250);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
      setLoadingTemplates(false);
    };
  }, [industry, businessName, businessDescription, productOrService, targetCustomer, differentiator, workflow, offer, objectiveFilter, query, savedBusinessProfile?.industry?.code, savedBusinessProfile?.industry?.label, savedBusinessProfile?.businessModel]);

  const openTemplate = (item: CampaignStarterTemplate) => {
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

  const handleUseTemplate = (item: CampaignStarterTemplate) => {
    try {
      openTemplate(item);
    } catch (error) {
      setNavigating(false);
      setToast({
        msg: error instanceof Error ? `Could not prepare this template: ${error.message}` : "Could not prepare this template. Please try again.",
        severity: "error",
      });
      trackEvent("template_use_failed", { templateId: item.id, reason: "template_handoff_preparation_failed" });
    }
  };

  const retryCatalog = () => {
    setCatalogError("");
    lastLoadedQueryKey.current = "";
    if (!industry) void startBrowsing();
    // Otherwise the effect will retry on next filter change
  };

  // -----------------------------------------------------------------------
  // STEP 1: business form
  // -----------------------------------------------------------------------
  if (!industry) {
    return (
      <div className="template-picker-page min-h-screen bg-gradient-to-br from-slate-50 via-white to-indigo-50/50">
        <Container maxWidth="md" sx={{ py: { xs: 2.5, sm: 4, md: 6 }, px: { xs: 1.5, sm: 2, md: 3 } }}>
          <Button
            onClick={() => router.push("/dashboard/campaigns")}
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
              boxShadow: "0 24px 60px -20px rgba(37,99,235,.18)",
              overflow: "hidden",
            }}
          >
            <Box
              sx={{
                px: { xs: 2.5, sm: 3, md: 4 },
                py: { xs: 3, sm: 4 },
                background: "linear-gradient(135deg, rgba(37,99,235,.10) 0%, rgba(124,58,237,.10) 60%, rgba(236,72,153,.06) 100%)",
                borderBottom: "1px solid",
                borderColor: "divider",
                position: "relative",
              }}
            >
              <Chip
                icon={<AutoAwesomeRoundedIcon />}
                label="Template Finder"
                color="primary"
                size="small"
                sx={{ mb: 2, fontWeight: 700 }}
              />
              <Typography
                variant="h4"
                fontWeight={900}
                sx={{ letterSpacing: "-.04em", lineHeight: 1.1, fontSize: { xs: "1.7rem", sm: "2.1rem" } }}
              >
                Find the perfect starting point
                <Box component="span" sx={{ display: "block", background: "linear-gradient(90deg,#2563eb,#7c3aed)", WebkitBackgroundClip: "text", WebkitTextFillColor: "transparent" }}>
                  for your next campaign
                </Box>
              </Typography>
              <Typography color="text.secondary" sx={{ mt: 1.5, maxWidth: 620, lineHeight: 1.7, fontSize: { xs: ".9rem", sm: "1rem" } }}>
                Describe your business — we&apos;ll match it to campaign and creative templates with real ad previews you can customize.
              </Typography>
              <div className="mt-4 flex flex-wrap gap-2">
                {[
                  { icon: <BoltRoundedIcon fontSize="small" />, label: "Instant match" },
                  { icon: <CheckCircleRoundedIcon fontSize="small" />, label: "Real ad previews" },
                  { icon: <AutoAwesomeRoundedIcon fontSize="small" />, label: "Editable copy" },
                ].map((b) => (
                  <Chip key={b.label} size="small" icon={b.icon} label={b.label} variant="outlined" sx={{ bgcolor: "background.paper" }} />
                ))}
              </div>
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
                    <Alert severity="info" sx={{ borderRadius: 2 }}>Loading your saved business details…</Alert>
                  )}
                  {displayedBusinessProfileStatus === "MISSING" && !savedTemplateFinderContext && !loadingSavedContext && (
                    <Alert severity="info" sx={{ borderRadius: 2 }}>No saved business details found yet. Enter your details once; they will be saved for next time.</Alert>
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
                    minRows={4}
                    maxRows={8}
                    label="Briefly describe your business"
                    disabled={loadingTemplates || displayedBusinessProfileStatus === "LOADING"}
                    value={businessDescription}
                    onChange={(e) => { manuallyEditedFields.current.businessDescription = true; setBusinessDescription(e.target.value); setDescriptionError(""); setProfileAlertDismissed(false); }}
                    inputProps={{ maxLength: 500, "aria-label": "Business description" }}
                    placeholder="We provide home cleaning and deep-cleaning services for homes and small offices. Customers can request a quote online."
                    error={Boolean(descriptionError)}
                    helperText={descriptionError || `${businessDescription.length}/500 · Tell us what you offer and who your customers are.`}
                  />

                  <TextField
                    fullWidth
                    label="Website (optional)"
                    disabled={loadingTemplates || displayedBusinessProfileStatus === "LOADING"}
                    value={websiteUrl}
                    onChange={(e) => { manuallyEditedFields.current.websiteUrl = true; setWebsiteUrl(e.target.value); setUrlError(""); setProfileAlertDismissed(false); }}
                    placeholder="https://yourbusiness.com"
                    error={Boolean(urlError)}
                    helperText={urlError || "Used as a suggested destination in the campaign builder."}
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
                  <CardContent sx={{ p: { xs: 2, sm: 2.5 } }}>
                  <Stack spacing={1.75}>
                  <Stack direction={{ xs: "column", sm: "row" }} alignItems={{ xs: "stretch", sm: "center" }} justifyContent="space-between" spacing={1.5}>
                  <Box>
                  <Typography variant="subtitle1" fontWeight={900}>Personalize the campaign <Chip size="small" color="primary" variant="outlined" label="Optional" sx={{ ml: 0.75 }} /></Typography>
                  <Typography variant="caption" color="text.secondary">
                  Add campaign-specific details, or ask AI to suggest them from your business details, saved profile and website when available.
                  </Typography>
                  </Box>
                  <Button
                  type="button"
                  variant="outlined"
                  size="medium"
                  startIcon={analyzingPersonalization ? <CircularProgress size={16} color="inherit" /> : <AutoAwesomeRoundedIcon />}
                  onClick={analyzeBusinessForPersonalization}
                  disabled={analyzingPersonalization || savingBusinessDetails || loadingTemplates || loadingSavedContext || displayedBusinessProfileStatus === "LOADING" || !hasBusinessAnalysisContext}
                  sx={{ textTransform: "none", fontWeight: 800, flexShrink: 0 }}
                  >
                  {analyzingPersonalization ? "Analyzing business…" : personalizationSuggestions ? "Analyze again" : "Analyze business & suggest details"}
                  </Button>
                  </Stack>
                  {(savedBusinessProfile || savedTemplateFinderContext) && (
                  <Box sx={{ p: 1.5, borderRadius: 2, bgcolor: "action.hover" }}>
                  <Typography variant="caption" color="text.secondary" fontWeight={900}>SAVED BUSINESS DETAILS</Typography>
                  <Stack direction="row" useFlexGap flexWrap="wrap" spacing={0.75} sx={{ mt: 1 }}>
                  {businessName.trim() && <Chip size="small" label={`Brand · ${businessName.trim()}`} />}
                  {savedBusinessProfile?.industry?.label && <Chip size="small" label={`Industry · ${savedBusinessProfile?.industry?.label}`} />}
                  {savedBusinessProfile?.businessModel && <Chip size="small" label={`Model · ${formatBusinessModel(savedBusinessProfile?.businessModel)}`} />}
                  {savedProfileLocation && <Chip size="small" label={`Location · ${savedProfileLocation}`} />}
                  {getSavedProfileServiceAreas(savedBusinessProfile).length > 0 && (
                  <Chip size="small" label={`Service areas · ${getSavedProfileServiceAreas(savedBusinessProfile).join(", ")}`} />
                  )}
                  {websiteUrl.trim() && <Chip size="small" label={`Website · ${websiteUrl.trim()}`} />}
                  </Stack>
                  {savedBusinessProfile?.description?.trim() && (
                  <Typography variant="caption" color="text.secondary" sx={{ display: "block", mt: 1, lineHeight: 1.5 }}>
                  Saved business description is also included in the creative brief.
                  </Typography>
                  )}
                  </Box>
                  )}
                  <Box sx={{ display: "grid", gridTemplateColumns: { xs: "1fr", sm: "repeat(2, minmax(0, 1fr))", lg: "repeat(3, minmax(0, 1fr))" }, gap: 1.5 }}>
                  <TextField size="small" fullWidth disabled={savingBusinessDetails || loadingTemplates || loadingSavedContext} label="Product or service" value={productOrService} onChange={(e) => { markPersonalizationFieldEdited("productOrService"); setProductOrService(e.target.value); }} inputProps={{ maxLength: 180 }} helperText="Used for [Product or Service], [Product Name] and [Service]." />
                  <TextField size="small" fullWidth disabled={savingBusinessDetails || loadingTemplates || loadingSavedContext} label="Ideal customer" value={targetCustomer} onChange={(e) => { markPersonalizationFieldEdited("targetCustomer"); setTargetCustomer(e.target.value); }} inputProps={{ maxLength: 180 }} helperText="Used for audience-related placeholders." />
                  <TextField size="small" fullWidth disabled={savingBusinessDetails || loadingTemplates || loadingSavedContext} label="Key differentiator" value={differentiator} onChange={(e) => { markPersonalizationFieldEdited("differentiator"); setDifferentiator(e.target.value); }} inputProps={{ maxLength: 180 }} helperText="Only include a real, supportable benefit." />
                  <TextField size="small" fullWidth disabled={savingBusinessDetails || loadingTemplates || loadingSavedContext} label="Workflow or use case" value={workflow} onChange={(e) => { markPersonalizationFieldEdited("workflow"); setWorkflow(e.target.value); }} inputProps={{ maxLength: 180 }} helperText="Used for [Workflow] or [Use Case]." />
                  <TextField size="small" fullWidth disabled={savingBusinessDetails || loadingTemplates || loadingSavedContext} label="Offer or promotion" value={offer} onChange={(e) => { markPersonalizationFieldEdited("offer"); setOffer(e.target.value); }} inputProps={{ maxLength: 160 }} helperText="Leave blank unless the offer is confirmed." />
                  <TextField size="small" fullWidth disabled={savingBusinessDetails || loadingTemplates || loadingSavedContext} label="Location / service area override" value={locationOverride} onChange={(e) => { markPersonalizationFieldEdited("locationOverride"); setLocationOverride(e.target.value); }} inputProps={{ maxLength: 160 }} helperText={savedProfileLocation || getSavedProfileServiceAreas(savedBusinessProfile).length
                  ? `Overrides saved location/service areas: ${[savedProfileLocation, ...getSavedProfileServiceAreas(savedBusinessProfile)].filter(Boolean).join(", ")}`
                  : "Enter a location only when it is relevant to this campaign."} />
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
                  <Typography variant="subtitle2" fontWeight={900}>AI business suggestions</Typography>
                  <Typography variant="caption" color="text.secondary">
                  Review each suggestion and its source. Nothing is added to your fields until you apply it.
                  </Typography>
                  </Box>
                  {personalizationSuggestions.limitations.length > 0 && (
                  <Alert severity="info" variant="outlined">
                  {personalizationSuggestions.limitations.join(" ")}
                  </Alert>
                  )}
                  {personalizationSuggestions.suggestions.length === 0 ? (
                  <Typography variant="body2" color="text.secondary">
                  No suggestions could be prepared from the available business information. Add more details and analyze again.
                  </Typography>
                  ) : personalizationSuggestions.suggestions.filter((suggestion) => !dismissedSuggestionFields.has(suggestion.field)).length === 0 ? (
                  <Typography variant="body2" color="text.secondary">
                  All suggestions are dismissed. Select Analyze again to review a fresh set.
                  </Typography>
                  ) : personalizationSuggestions.suggestions
                  .filter((suggestion) => !dismissedSuggestionFields.has(suggestion.field))
                  .map((suggestion) => {
                  const hasCurrentValue = Boolean(currentPersonalizationValue(suggestion.field).trim());
                  const applied = appliedSuggestionFields.has(suggestion.field);
                  const statusLabel: Record<CampaignTemplatePersonalizationSuggestion["status"], string> = {
                  PROFILE_INFORMATION: "Business information",
                  WEBSITE_EVIDENCE: "Website evidence",
                  AI_HYPOTHESIS: "AI hypothesis",
                  CONFIRMATION_REQUIRED: "Confirmation required",
                  NOT_FOUND: "Not found",
                  };
                  return (
                  <Box key={suggestion.field} sx={{ p: 1.5, borderRadius: 2, border: 1, borderColor: "divider", bgcolor: "background.paper" }}>
                  <Stack direction={{ xs: "column", sm: "row" }} alignItems={{ xs: "stretch", sm: "flex-start" }} justifyContent="space-between" spacing={1}>
                  <Box sx={{ minWidth: 0, flex: 1 }}>
                  <Stack direction="row" useFlexGap flexWrap="wrap" alignItems="center" spacing={0.75}>
                  <Typography variant="body2" fontWeight={850}>
                  {({
                  productOrService: "Product or service",
                  targetCustomer: "Ideal customer",
                  differentiator: "Key differentiator",
                  workflow: "Workflow or use case",
                  offer: "Offer or promotion",
                  locationOverride: "Location / service area",
                  } as Record<CampaignTemplatePersonalizationField, string>)[suggestion.field]}
                  </Typography>
                  <Chip size="small" variant="outlined" label={statusLabel[suggestion.status]} />
                  {applied && <Chip size="small" color="success" icon={<CheckCircleRoundedIcon />} label="Applied" />}
                  </Stack>
                  {suggestion.suggestedValue ? (
                  <Typography variant="body2" sx={{ mt: 0.75, fontWeight: 750, overflowWrap: "anywhere" }}>
                  {suggestion.suggestedValue}
                  </Typography>
                  ) : (
                  <Typography variant="body2" color="text.secondary" sx={{ mt: 0.75 }}>
                  No reliable suggestion found.
                  </Typography>
                  )}
                  <Typography variant="caption" color="text.secondary" sx={{ display: "block", mt: 0.5, lineHeight: 1.55 }}>
                  {suggestion.explanation}
                  </Typography>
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
                  {suggestion.requiresConfirmation && suggestion.suggestedValue && (
                  <Alert severity="warning" variant="outlined" sx={{ mt: 1, py: 0 }}>
                  Confirm this detail before using it in campaign personalization.
                  </Alert>
                  )}
                  {suggestion.sources.map((source, index) => (
                  <Box key={`${suggestion.field}-source-${index}`} sx={{ mt: 1, pl: 1.25, borderLeft: 2, borderColor: "divider" }}>
                  <Typography variant="caption" color="text.secondary" fontWeight={800}>
                  {source.type === "WEBSITE" ? "Website source" : source.type === "USER_INPUT" ? "Your description" : "Saved Business Profile"}
                  {source.title ? ` · ${source.title}` : ""}
                  </Typography>
                  <Typography variant="caption" sx={{ display: "block", mt: 0.25, lineHeight: 1.5 }}>
                  “{source.excerpt}”
                  </Typography>
                  {source.url && (
                  <Typography component="a" href={source.url} target="_blank" rel="noreferrer" variant="caption" sx={{ display: "inline-block", mt: 0.25 }}>
                  View source page
                  </Typography>
                  )}
                  </Box>
                  ))}
                  </Box>
                  <Stack direction="row" useFlexGap flexWrap="wrap" spacing={0.75} sx={{ flexShrink: 0 }}>
                  {suggestion.suggestedValue && (
                  editingSuggestionFields.has(suggestion.field) ? (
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
                  : hasCurrentValue ? "Replace value" : "Apply edited value"}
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
                  )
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
                        background: "linear-gradient(135deg,#2563eb 0%,#7c3aed 100%)",
                        boxShadow: "0 10px 24px -10px rgba(37,99,235,.6)",
                        "&:hover": { background: "linear-gradient(135deg,#1d4ed8 0%,#6d28d9 100%)" },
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
    );
  }

  // -----------------------------------------------------------------------
  // STEP 2: template browse
  // -----------------------------------------------------------------------
  return (
    <div className="template-picker-page min-h-screen bg-gradient-to-br from-slate-50 via-white to-indigo-50/50">
      <Container maxWidth="xl" sx={{ py: { xs: 2, sm: 3, md: 4 }, px: { xs: 1.5, sm: 2, md: 3 } }}>
        <Stack spacing={{ xs: 2, md: 3 }}>
          <Box
            className="template-finder-hero"
            sx={{
              position: "relative",
              overflow: "hidden",
              display: "flex",
              flexDirection: { xs: "column", md: "row" },
              alignItems: { xs: "stretch", md: "center" },
              justifyContent: "space-between",
              gap: 3,
              p: { xs: 2.25, sm: 3, md: 3.5 },
              border: "1px solid",
              borderColor: theme.palette.mode === "dark" ? "rgba(129,140,248,.22)" : "rgba(99,102,241,.16)",
              borderRadius: 4,
              background: theme.palette.mode === "dark"
                ? "linear-gradient(118deg, #111c34 0%, #172746 58%, #1c2750 100%)"
                : "linear-gradient(118deg, #f1f5ff 0%, #ffffff 56%, #eef3ff 100%)",
              boxShadow: theme.palette.mode === "dark"
                ? "0 18px 42px rgba(2,6,23,.18)"
                : "0 18px 42px rgba(49,70,130,.07)",
            }}
          >
            <Box
              sx={{
                position: "absolute",
                width: 250,
                height: 250,
                right: { xs: -150, md: 160 },
                top: -165,
                borderRadius: "50%",
                border: "1px solid",
                borderColor: theme.palette.mode === "dark" ? "rgba(165,180,252,.13)" : "rgba(99,102,241,.12)",
                boxShadow: theme.palette.mode === "dark"
                  ? "0 0 0 24px rgba(129,140,248,.035), 0 0 0 50px rgba(129,140,248,.025)"
                  : "0 0 0 24px rgba(99,102,241,.035), 0 0 0 50px rgba(99,102,241,.025)",
                pointerEvents: "none",
              }}
            />
            <Box sx={{ position: "relative", zIndex: 1, minWidth: 0, maxWidth: 760 }}>
              <Button
                color="inherit"
                size="small"
                startIcon={<ArrowBackRoundedIcon />}
                onClick={() => {
                  setIndustry(null);
                  setTemplates([]);
                  setCatalogError("");
                  setObjectiveFilter("ALL");
                  setQuery("");
                  lastLoadedQueryKey.current = "";
                }}
                sx={{
                  mb: 1.5,
                  textTransform: "none",
                  fontWeight: 700,
                  color: "text.secondary",
                  "&:hover": { bgcolor: theme.palette.mode === "dark" ? "rgba(255,255,255,.06)" : "rgba(79,70,229,.06)" },
                }}
              >
                Edit business details
              </Button>
              <Stack direction="row" alignItems="center" spacing={1} sx={{ mb: 1 }}>
                <AutoAwesomeRoundedIcon sx={{ fontSize: 17, color: "primary.main" }} />
                <Typography variant="overline" sx={{ letterSpacing: ".16em", fontWeight: 900, color: "primary.main", lineHeight: 1.5 }}>
                  CAMPAIGN TEMPLATE STUDIO
                </Typography>
              </Stack>
              <Typography
                variant="h4"
                fontWeight={900}
                sx={{
                  letterSpacing: "-.045em",
                  lineHeight: 1.08,
                  fontSize: { xs: "1.7rem", sm: "2.15rem", lg: "2.45rem" },
                  maxWidth: 700,
                }}
              >
                Choose a campaign starting point
              </Typography>
              <Typography color="text.secondary" sx={{ mt: 1, maxWidth: 680, fontSize: { xs: ".9rem", sm: ".98rem" }, lineHeight: 1.7 }}>
                Explore campaign ideas shaped around your business, then customize the platforms, creative and messaging.
              </Typography>
            </Box>
            <Box
              className="template-finder-match-card"
              sx={{
                position: "relative",
                zIndex: 1,
                flex: { md: "0 0 280px" },
                minWidth: 0,
                p: 2.25,
                border: "1px solid",
                borderColor: theme.palette.mode === "dark" ? "rgba(148,163,184,.2)" : "rgba(148,163,184,.28)",
                borderRadius: 3,
                bgcolor: theme.palette.mode === "dark" ? "rgba(15,23,42,.52)" : "rgba(255,255,255,.82)",
                backdropFilter: "blur(10px)",
                boxShadow: theme.palette.mode === "dark" ? "0 12px 28px rgba(2,6,23,.16)" : "0 12px 28px rgba(49,70,130,.06)",
              }}
            >
              <Stack direction="row" alignItems="center" justifyContent="space-between" spacing={1}>
                <Typography variant="overline" color="text.secondary" sx={{ letterSpacing: ".12em", fontWeight: 900 }}>
                  BUSINESS MATCH
                </Typography>
                <Chip size="small" color="success" variant="outlined" label="Personalized" />
              </Stack>
              <Stack direction="row" spacing={1.25} alignItems="center" sx={{ mt: 1.25 }}>
                <Box
                  sx={{
                    width: 42,
                    height: 42,
                    borderRadius: 2.5,
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    color: "#fff",
                    background: "linear-gradient(135deg,#315bdc,#6555d9)",
                    boxShadow: "0 8px 18px rgba(79,70,229,.2)",
                    flexShrink: 0,
                  }}
                >
                  <BusinessRoundedIcon/>
                </Box>
                <Box sx={{ minWidth: 0 }}>
                  <Typography variant="subtitle1" fontWeight={900} noWrap>
                    {businessName.trim() || "Your business"}
                  </Typography>
                  <Typography variant="caption" color="text.secondary">
                    {industryLabel || CAMPAIGN_TEMPLATE_INDUSTRY_LABELS[industry]}
                  </Typography>
                </Box>
              </Stack>
              <Typography variant="caption" color="text.secondary" sx={{ display: "block", mt: 1.5, lineHeight: 1.55 }}>
                Template suggestions use your business details. You can edit them at any time.
              </Typography>
            </Box>
          </Box>




          <Box
            sx={{
              position: { md: "sticky" },
              top: { md: 72 },
              zIndex: 10,
              borderRadius: 3,
              p: { xs: 1.5, md: 2.25 },
              bgcolor: alpha(theme.palette.background.paper, theme.palette.mode === "dark" ? 0.96 : 0.94),
              backdropFilter: "blur(16px)",
              border: "1px solid",
              borderColor: theme.palette.mode === "dark" ? "rgba(148,163,184,.18)" : "rgba(148,163,184,.25)",
              boxShadow: theme.palette.mode === "dark" ? "0 14px 34px rgba(2,6,23,.16)" : "0 14px 34px rgba(30,45,90,.055)",
            }}
          >
            <Stack spacing={2}>
              <Stack direction={{ xs: "column", sm: "row" }} alignItems={{ xs: "stretch", sm: "center" }} justifyContent="space-between" spacing={1}>
                <Box>
                  <Typography variant="subtitle1" fontWeight={900} sx={{ letterSpacing: "-.02em" }}>
                    Find the right campaign
                  </Typography>
                  <Typography variant="caption" color="text.secondary">
                    Filter by business goal or search a use case
                  </Typography>
                </Box>
                <Chip
                  size="small"
                  icon={<TuneRoundedIcon />}
                  label={loadingTemplates ? "Updating templates" : `${templates.length} templates available`}
                  variant="outlined"
                  sx={{ alignSelf: { xs: "flex-start", sm: "center" }, fontWeight: 750, bgcolor: "background.paper" }}
                />
              </Stack>
              <Box
                sx={{
                  display: "flex",
                  alignItems: "center",
                  gap: 1,
                  overflowX: "auto",
                  scrollSnapType: "x mandatory",
                  pb: { xs: 0.5, md: 0 },
                  "&::-webkit-scrollbar": { display: "none" },
                  scrollbarWidth: "none",
                }}
              >
                <Typography variant="caption" color="text.secondary" fontWeight={800} sx={{ flexShrink: 0, mr: 0.5 }}>
                  OBJECTIVE
                </Typography>
                <Stack direction="row" spacing={1} sx={{ flexWrap: "nowrap" }}>
                  {OBJECTIVE_OPTIONS.map((option) => {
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
                          "&:hover": { transform: "translateY(-1px)" },
                        }}
                      />
                    );
                  })}
                </Stack>
              </Box>

              <TextField
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                size="small"
                fullWidth
                placeholder="Search by goal, campaign type or use case…"
                inputProps={{ "aria-label": "Search templates" }}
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
                  sx: { borderRadius: 2 },
                }}
              />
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
            <div>
              <Typography variant="subtitle1" fontWeight={900} sx={{ letterSpacing: "-.025em" }}>
                Campaign starters
              </Typography>
              <Typography variant="caption" color="text.secondary">
                {loadingTemplates ? "Refreshing your recommendations…" : `${templates.length} ${templates.length === 1 ? "template" : "templates"} matched to your business`}
              </Typography>
            </div>
            {(objectiveFilter !== "ALL" || query) && (
              <Button
                color="primary"
                size="small"
                onClick={() => { setObjectiveFilter("ALL"); setQuery(""); }}
                sx={{ textTransform: "none", fontWeight: 800 }}
              >
                Clear filters
              </Button>
            )}
          </div>

          {matchingExplanation && !loadingTemplates && (
            <Alert severity="info" variant="outlined" sx={{ mb: 2 }}>
              {matchingExplanation}
            </Alert>
          )}
          <Box
            aria-busy={loadingTemplates}
            aria-live="polite"
            sx={{
              display: "grid",
              gap: 2.5,
              gridTemplateColumns: { xs: "1fr", md: "repeat(2, minmax(0, 1fr))" },
            }}
          >
            {loadingTemplates
              ? Array.from({ length: 6 }).map((_, i) => <TemplateCardSkeleton key={i} />)
              : templates.map((item) => (
                  <Card
                    key={item.id}
                    variant="outlined"
                    sx={{
                      borderRadius: 4,
                      height: "100%",
                      display: "flex",
                      flexDirection: "column",
                      position: "relative",
                      overflow: "hidden",
                      borderColor: "rgba(148,163,184,.28)",
                      background: "linear-gradient(180deg, #ffffff 0%, #fcfdff 100%)",
                      boxShadow: "0 8px 28px rgba(15,23,42,.045)",
                      transition: "transform .22s ease, box-shadow .22s ease, border-color .22s ease",
                      "&:hover": {
                        transform: "translateY(-5px)",
                        boxShadow: "0 22px 48px -24px rgba(49,46,129,.32)",
                        borderColor: "rgba(99,102,241,.48)",
                      },
                      "&:focus-within": {
                        boxShadow: "0 0 0 3px rgba(37,99,235,.25)",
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

                    <CardContent sx={{ p: { xs: 2.25, sm: 3 }, display: "flex", flexDirection: "column", flex: 1 }}>
                      <Stack direction="row" spacing={0.75} useFlexGap flexWrap="wrap">
                        <Chip size="small" color="primary" label={OBJECTIVE_LABELS[item.objective] ?? item.objective} />
                        <Chip size="small" variant="outlined" label={CAMPAIGN_TEMPLATE_INDUSTRY_LABELS[item.industry]} />
                        {item.marketingPlaybook && <Chip size="small" color="secondary" variant="outlined" label={item.marketingPlaybook.useCaseLabel} />}
                        {item.marketingPlaybook?.strategy.funnelStage &&
                          <Chip size="small" variant="outlined" label={`${item.marketingPlaybook.strategy.funnelStage.toLowerCase()} stage`} />}
                        {item.marketingPlaybook?.providerPlans.metaAds?.availability === "PREVIEW_ONLY" &&
                          <Chip size="small" color="warning" variant="outlined" label="Meta preview only" />}
                      </Stack>

                      <Typography variant="h6" fontWeight={800} sx={{ mt: 1.25, lineHeight: 1.3, fontSize: { xs: "1.05rem", sm: "1.15rem" } }}>
                        {personalizers.personalizeCampaignTemplateCopy(item.name, currentPersonalization)}
                      </Typography>

                      <Typography
                        variant="body2"
                        color="text.secondary"
                        sx={{
                          mt: 0.75,
                          lineHeight: 1.6,
                          flex: 1,
                          display: "-webkit-box",
                          WebkitLineClamp: 3,
                          WebkitBoxOrient: "vertical",
                          overflow: "hidden",
                        }}
                      >
                        {personalizers.personalizeCampaignTemplateCopy(item.description, currentPersonalization)}
                      </Typography>

                      {(() => {
                        const recommendation = recommendations.find(candidate => candidate.templateId === item.id);
                        return recommendation ? (
                          <Box sx={{ mt: 1.75, p: 1.5, border: 1, borderColor: "divider", borderRadius: 2.5, bgcolor: "background.default" }}>
                            <Stack direction="row" spacing={1} useFlexGap flexWrap="wrap" alignItems="center">
                              <Chip size="small" color={recommendation.source === "AI_ASSISTED" ? "secondary" : "default"} label={recommendation.source === "AI_ASSISTED" ? "AI-assisted match" : "Rules-based match"} />
                              <Typography variant="caption" color="text.secondary">Match #{recommendation.rank}</Typography>
                            </Stack>
                            <Typography variant="body2" sx={{ mt: 0.8, lineHeight: 1.55 }}>{recommendation.fitReason}</Typography>
                            {recommendation.matchedSignals.length > 0 && (
                              <Typography variant="caption" color="text.secondary" display="block" sx={{ mt: 0.75 }}>
                                Matched: {recommendation.matchedSignals.join(" · ")}
                              </Typography>
                            )}
                            {recommendation.requiredInputs.length > 0 && (
                              <Typography variant="caption" color="text.secondary" display="block" sx={{ mt: 0.5 }}>
                                Required before launch: {recommendation.requiredInputs.join(" · ")}
                              </Typography>
                            )}
                            <Typography variant="caption" color="text.secondary" display="block" sx={{ mt: 0.5 }}>
                              Sources: {recommendation.provenance.join(" · ")}
                            </Typography>
                          </Box>
                        ) : null;
                      })()}
                      <div className="mt-4 grid grid-cols-1 gap-2 sm:grid-cols-2">
                        {getProviderCreativeFormatGroups(item).map((group) => (
                          <div key={group.provider} className="min-w-0 rounded-2xl border border-slate-200/80 bg-slate-50/80 p-3">
                            <div className="flex min-w-0 items-center gap-2">
                              <span className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg ${group.provider === "googleAds" ? "bg-blue-100 text-blue-700" : "bg-indigo-100 text-indigo-700"}`}>
                                {group.provider === "googleAds" ? <GoogleIcon sx={{ fontSize: 16 }} /> : <FacebookRoundedIcon sx={{ fontSize: 16 }} />}
                              </span>
                              <span className="truncate text-xs font-extrabold text-slate-800">{group.provider === "googleAds" ? "Google Ads" : "Meta Ads"}</span>
                            </div>
                            <div className="mt-2 flex flex-wrap gap-1.5">
                              {group.formats.map((format) => <span key={format} className="rounded-full border border-slate-200 bg-white px-2 py-1 text-[10px] font-bold text-slate-600">{format}</span>)}
                            </div>
                            {group.placements.length > 0 && (
                              <p className="mt-2 break-words text-[10px] leading-4 text-slate-500">{group.placements.join(" · ")}</p>
                            )}
                          </div>
                        ))}
                      </div>
                      <Divider sx={{ my: 2 }} />
                      <div className="mt-auto flex flex-col gap-2 sm:flex-row">
                        <Button fullWidth variant="outlined" startIcon={<VisibilityRoundedIcon />} onClick={() => setPreview(item)} sx={{ minHeight: 43, borderRadius: 2.5, textTransform: "none", fontWeight: 800, borderColor: "divider", color: "text.primary" }}>
                          Preview
                        </Button>
                        <Button fullWidth variant="contained" endIcon={<ArrowForwardRoundedIcon />} onClick={() => handleUseTemplate(item)} disabled={navigating} sx={{ minHeight: 43, borderRadius: 2.5, textTransform: "none", fontWeight: 850, background: "linear-gradient(135deg,#4f46e5 0%,#7c3aed 100%)", boxShadow: "0 8px 18px -9px rgba(79,70,229,.6)", "&:hover": { background: "linear-gradient(135deg,#4338ca 0%,#6d28d9 100%)" } }}>
                          {navigating ? "Opening…" : "Customize template"}
                        </Button>
                      </div>
                    </CardContent>
                  </Card>
                ))}
          </Box>

          {!loadingTemplates && templates.length === 0 && (
            <Card variant="outlined" sx={{ borderStyle: "dashed", borderRadius: 3 }}>
              <CardContent sx={{ py: { xs: 6, md: 8 }, textAlign: "center" }}>
                <Typography variant="h6" fontWeight={800}>No matching templates</Typography>
                <Typography color="text.secondary" sx={{ mt: 0.75, mb: 2 }}>
                  {query ? `No results for "${query}". Try one of these:` : "No templates for this objective. Try one of these:"}
                </Typography>
                <Stack direction="row" spacing={1} justifyContent="center" useFlexGap flexWrap="wrap">
                  {OBJECTIVE_OPTIONS.filter((o) => o.value !== "ALL" && o.value !== objectiveFilter).slice(0, 3).map((o) => (
                    <Chip key={o.value} label={o.label} clickable onClick={() => { setObjectiveFilter(o.value); setQuery(""); }} />
                  ))}
                  <Chip label="Show all" color="primary" clickable onClick={() => { setObjectiveFilter("ALL"); setQuery(""); }} />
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
  );
}