"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import type { ReactNode } from "react";
import {
  Alert, Box, Button, Card, CardActionArea, CardContent, Chip, Container,
  Dialog, DialogActions, DialogContent, DialogTitle, Divider, FormControl,
  InputAdornment, LinearProgress, MenuItem, Select, Stack, Tab, Tabs,
  TextField, Typography,
} from "@mui/material";
import ArrowBackRoundedIcon from "@mui/icons-material/ArrowBackRounded";
import ArrowForwardRoundedIcon from "@mui/icons-material/ArrowForwardRounded";
import AutoAwesomeRoundedIcon from "@mui/icons-material/AutoAwesomeRounded";
import CampaignOutlinedIcon from "@mui/icons-material/CampaignOutlined";
import CheckCircleRoundedIcon from "@mui/icons-material/CheckCircleRounded";
import SchoolOutlinedIcon from "@mui/icons-material/SchoolOutlined";
import ShoppingBagOutlinedIcon from "@mui/icons-material/ShoppingBagOutlined";
import HomeWorkOutlinedIcon from "@mui/icons-material/HomeWorkOutlined";
import StorefrontOutlinedIcon from "@mui/icons-material/StorefrontOutlined";
import CloudOutlinedIcon from "@mui/icons-material/CloudOutlined";
import HotelOutlinedIcon from "@mui/icons-material/HotelOutlined";
import TrendingUpRoundedIcon from "@mui/icons-material/TrendingUpRounded";
import PersonAddAltRoundedIcon from "@mui/icons-material/PersonAddAltRounded";
import LanguageRoundedIcon from "@mui/icons-material/LanguageRounded";
import VisibilityOutlinedIcon from "@mui/icons-material/VisibilityOutlined";
import ForumOutlinedIcon from "@mui/icons-material/ForumOutlined";
import PhoneAndroidRoundedIcon from "@mui/icons-material/PhoneAndroidRounded";
import SearchRoundedIcon from "@mui/icons-material/SearchRounded";
import FacebookRoundedIcon from "@mui/icons-material/FacebookRounded";
import HubRoundedIcon from "@mui/icons-material/HubRounded";
import LightbulbOutlinedIcon from "@mui/icons-material/LightbulbOutlined";
import FactCheckOutlinedIcon from "@mui/icons-material/FactCheckOutlined";
import FilterListRoundedIcon from "@mui/icons-material/FilterListRounded";
import InsightsRoundedIcon from "@mui/icons-material/InsightsRounded";
import TrackChangesRoundedIcon from "@mui/icons-material/TrackChangesRounded";
import ChecklistRoundedIcon from "@mui/icons-material/ChecklistRounded";
import { CAMPAIGN_TEMPLATE_INDUSTRIES, getCampaignTemplates } from "@/features/campaign-templates/campaign-template.catalog";
import type { CampaignTemplate, CampaignTemplateIndustry, CampaignTemplateProvider } from "@/features/campaign-templates/campaign-template.types";
import type { Objective } from "@/types/campaign-creation.type";

type FlowStep = "INDUSTRY" | "GOAL" | "PLATFORM" | "GALLERY";
type ProviderChoice = CampaignTemplateProvider | "BOTH";
type SortBy = "recommended" | "az";
type PreviewTab = "overview" | "audience" | "creative" | "checklist";

const STEPS: Array<{ value: FlowStep; label: string }> = [
  { value: "INDUSTRY", label: "Business" },
  { value: "GOAL", label: "Goal" },
  { value: "PLATFORM", label: "Platform" },
  { value: "GALLERY", label: "Playbooks" },
];

const INDUSTRY_ICONS = {
  ECOMMERCE: ShoppingBagOutlinedIcon,
  LOCAL_SERVICES: StorefrontOutlinedIcon,
  EDUCATION: SchoolOutlinedIcon,
  REAL_ESTATE: HomeWorkOutlinedIcon,
  SAAS: CloudOutlinedIcon,
  HOSPITALITY: HotelOutlinedIcon,
} satisfies Record<CampaignTemplateIndustry, typeof ShoppingBagOutlinedIcon>;

const INDUSTRY_ACCENTS: Record<CampaignTemplateIndustry, string> = {
  ECOMMERCE: "#7c5cf4",
  LOCAL_SERVICES: "#0d9488",
  EDUCATION: "#2563eb",
  REAL_ESTATE: "#d97706",
  SAAS: "#8b5cf6",
  HOSPITALITY: "#e11d48",
};

/** Grid columns follow the width left after dashboard navigation and page gutters. */
const optionGridSx = {
  display: "grid",
  gridTemplateColumns: "repeat(3, minmax(0, 1fr))",
  gap: 2,
  "@container campaignTemplates (max-width: 680px)": {
    gridTemplateColumns: "repeat(2, minmax(0, 1fr))",
  },
  "@container campaignTemplates (max-width: 520px)": {
    gridTemplateColumns: "minmax(0, 1fr)",
  },
} as const;

const providerGridSx = {
  display: "grid",
  gridTemplateColumns: "repeat(3, minmax(0, 1fr))",
  gap: 2,
  "@container campaignTemplates (max-width: 960px)": {
    gridTemplateColumns: "repeat(2, minmax(0, 1fr))",
  },
  "@container campaignTemplates (max-width: 620px)": {
    gridTemplateColumns: "minmax(0, 1fr)",
  },
} as const;

const galleryGridSx = {
  display: "grid",
  gridTemplateColumns: "repeat(2, minmax(0, 1fr))",
  gap: 2,
  "@container campaignTemplates (max-width: 760px)": {
    gridTemplateColumns: "minmax(0, 1fr)",
  },
} as const;

const GOALS: Array<{ value: Objective; label: string; description: string; Icon: typeof TrendingUpRoundedIcon }> = [
  { value: "SALES", label: "Sell products", description: "Reach people ready to compare options and make a purchase.", Icon: TrendingUpRoundedIcon },
  { value: "LEADS", label: "Get enquiries", description: "Generate quote requests, admissions, property visits or demos.", Icon: PersonAddAltRoundedIcon },
  { value: "WEBSITE_TRAFFIC", label: "Bring relevant visitors", description: "Help people discover a collection, service or product page.", Icon: LanguageRoundedIcon },
  { value: "AWARENESS", label: "Build awareness", description: "Introduce a brand, product or offer to a relevant audience.", Icon: VisibilityOutlinedIcon },
  { value: "ENGAGEMENT", label: "Increase engagement", description: "Encourage useful interactions with content or a business.", Icon: ForumOutlinedIcon },
  { value: "APP_PROMOTION", label: "Promote an app", description: "Encourage app discovery, installs or meaningful in-app actions.", Icon: PhoneAndroidRoundedIcon },
];

const PROVIDERS: Array<{ value: ProviderChoice; label: string; description: string; Icon: typeof SearchRoundedIcon; note: string }> = [
  { value: "googleAds", label: "Google Ads", description: "Build around active search intent and queries people use when looking for a solution.", Icon: SearchRoundedIcon, note: "Search workflow available in source" },
  { value: "metaAds", label: "Meta Ads", description: "Plan visual storytelling and audience messaging for Facebook and Instagram placements.", Icon: FacebookRoundedIcon, note: "Strategy preview · setup is partial" },
  { value: "BOTH", label: "Google + Meta", description: "Use one business brief with two separate platform strategies and creative directions.", Icon: HubRoundedIcon, note: "Meta remains review-only" },
];

function providerFilter(choice: ProviderChoice): CampaignTemplateProvider[] {
  return choice === "BOTH" ? ["googleAds", "metaAds"] : [choice];
}

function baseOptionCardSx(selected: boolean) {
  return {
    height: "100%",
    borderRadius: 3,
    borderWidth: selected ? 2 : 1,
    borderColor: selected ? "primary.main" : "divider",
    bgcolor: selected ? "action.selected" : "background.paper",
    boxShadow: selected ? "0 12px 28px rgba(79, 70, 229, 0.12)" : "0 2px 8px rgba(15, 23, 42, 0.025)",
    transition: "transform 180ms ease, box-shadow 180ms ease, border-color 180ms ease",
    "&:hover": {
      transform: "translateY(-3px)",
      borderColor: "primary.main",
      boxShadow: "0 14px 30px rgba(15, 23, 42, 0.09)",
    },
    "&:focus-within": { outline: "2px solid", outlineColor: "primary.main", outlineOffset: 2 },
  };
}

/** Cards for choices that have no reviewed playbook are dimmed and carry no hover effect. */
function optionCardSx(selected: boolean, disabled = false) {
  const base = baseOptionCardSx(selected);
  if (!disabled) return base;
  return {
    ...base,
    opacity: 0.55,
    boxShadow: "none",
    "&:hover": { transform: "none", borderColor: "divider", boxShadow: "none" },
  };
}

function CoverageChip({ status }: { status: string }) {
  const partial = status === "PARTIAL";
  return (
    <Chip
      size="small"
      color={partial ? "warning" : "success"}
      variant="outlined"
      label={partial ? "Review only" : "Workflow in source"}
      sx={{ fontWeight: 700, bgcolor: partial ? "warning.50" : "success.50" }}
    />
  );
}

function Bullets({ items }: { items: string[] }) {
  return (
    <Box component="ul" sx={{ m: 0, pl: 2.25, "& li": { mb: 0.7 }, color: "text.secondary" }}>
      {items.map((item) => <Typography key={item} component="li" variant="body2" sx={{ lineHeight: 1.65 }}>{item}</Typography>)}
    </Box>
  );
}

function DetailHeading({ icon, title, description }: { icon: ReactNode; title: string; description?: string }) {
  return (
    <Stack direction="row" spacing={1.25} alignItems="flex-start" sx={{ mb: 1.5 }}>
      <Box sx={{ width: 36, height: 36, display: "grid", placeItems: "center", flexShrink: 0, borderRadius: 2, bgcolor: "action.selected", color: "primary.main" }}>
        {icon}
      </Box>
      <Box>
        <Typography fontWeight={800}>{title}</Typography>
        {description && <Typography variant="body2" color="text.secondary" sx={{ mt: 0.25 }}>{description}</Typography>}
      </Box>
    </Stack>
  );
}

function TemplatePreview({ template, providerChoice, onClose }: {
  template: CampaignTemplate | null;
  providerChoice: ProviderChoice;
  onClose: () => void;
}) {
  const [tab, setTab] = useState<PreviewTab>("overview");

  if (!template) return null;
  const playbook = template.playbook;
  const providers = providerFilter(providerChoice);

  return (
    <Dialog
      open
      fullWidth
      maxWidth="lg"
      onClose={onClose}
      scroll="paper"
      slotProps={{
        paper: {
          sx: {
            width: "calc(100% - 16px)",
            maxHeight: "calc(100% - 16px)",
            m: 1,
            borderRadius: { xs: 2, sm: 3 },
            containerType: "inline-size",
            containerName: "templatePreview",
          },
        },
      }}
    >
      <DialogTitle sx={{ p: 0 }}>
        <Box sx={{ p: { xs: 2.5, sm: 3.5 }, color: "#fff", background: "linear-gradient(115deg, #111b3d 0%, #293a83 58%, #6854c8 100%)" }}>
          <Stack
            direction="row"
            justifyContent="space-between"
            alignItems="flex-start"
            gap={2}
            sx={{ "@container templatePreview (max-width: 620px)": { flexDirection: "column" } }}
          >
            <Box sx={{ maxWidth: 760 }}>
              <Stack direction="row" flexWrap="wrap" gap={0.75} sx={{ mb: 1.5 }}>
                <Chip size="small" label={template.industry.replace(/_/g, " ")} sx={{ color: "#fff", bgcolor: "rgba(255,255,255,.15)", fontWeight: 700 }} />
                <Chip size="small" label={template.businessGoal.replace(/_/g, " ")} sx={{ color: "#fff", bgcolor: "rgba(255,255,255,.15)", fontWeight: 700 }} />
                <Chip size="small" icon={<AutoAwesomeRoundedIcon sx={{ color: "#fff !important" }} />} label="Campaign playbook" sx={{ color: "#fff", bgcolor: "rgba(255,255,255,.15)" }} />
              </Stack>
              <Typography variant="h5" fontWeight={850} sx={{ letterSpacing: "-0.025em" }}>{template.name}</Typography>
              <Typography variant="body2" sx={{ mt: 1, color: "rgba(255,255,255,.78)", maxWidth: 700 }}>{template.description}</Typography>
            </Box>
            <Chip label={playbook.intentSegments.length + " intent segments"} sx={{ display: { xs: "none", sm: "inline-flex" }, color: "#fff", bgcolor: "rgba(255,255,255,.12)", border: "1px solid rgba(255,255,255,.24)" }} />
          </Stack>
        </Box>
      </DialogTitle>
      <DialogContent sx={{ p: { xs: 1.5, sm: 3 }, minWidth: 0, overflowX: "hidden" }}>
        <Tabs
          value={tab}
          onChange={(_, next: PreviewTab) => setTab(next)}
          variant="scrollable"
          allowScrollButtonsMobile
          sx={{ mb: 2.5, borderBottom: 1, borderColor: "divider", "& .MuiTab-root": { minHeight: 52, textTransform: "none", fontWeight: 750 } }}
        >
          <Tab value="overview" label="Overview" />
          <Tab value="audience" label="Customer intent" />
          <Tab value="creative" label="Ad strategy" />
          <Tab value="checklist" label="Launch checklist" />
        </Tabs>

        {tab === "overview" && (
          <Stack spacing={2.5}>
            <Box sx={{ display: "grid", gridTemplateColumns: { xs: "1fr", md: "1.2fr .8fr" }, gap: 2 }}>
              <Card variant="outlined" sx={{ borderRadius: 3 }}>
                <CardContent sx={{ p: 2.5 }}>
                  <DetailHeading icon={<TrackChangesRoundedIcon />} title="The business situation" description="Why this playbook exists" />
                  <Typography variant="body2" sx={{ lineHeight: 1.75 }}>{playbook.businessScenario}</Typography>
                  <Typography variant="subtitle2" fontWeight={800} sx={{ mt: 2 }}>Best suited for</Typography>
                  <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5, lineHeight: 1.7 }}>{playbook.bestFor}</Typography>
                </CardContent>
              </Card>
              <Card variant="outlined" sx={{ borderRadius: 3, bgcolor: "action.hover" }}>
                <CardContent sx={{ p: 2.5 }}>
                  <DetailHeading icon={<InsightsRoundedIcon />} title="What success looks like" />
                  <Typography variant="caption" color="text.secondary" fontWeight={800}>PRIMARY CONVERSION</Typography>
                  <Typography variant="body2" fontWeight={750} sx={{ mt: 0.5 }}>{playbook.primaryConversion}</Typography>
                  <Divider sx={{ my: 1.5 }} />
                  <Typography variant="caption" color="text.secondary" fontWeight={800}>QUALITY SIGNALS</Typography>
                  <Box sx={{ mt: 0.75 }}><Bullets items={playbook.qualitySignals} /></Box>
                </CardContent>
              </Card>
            </Box>
            <Card variant="outlined" sx={{ borderRadius: 3 }}>
              <CardContent sx={{ p: 2.5 }}>
                <DetailHeading icon={<ArrowForwardRoundedIcon />} title="Customer journey" description="The sequence this campaign should support" />
                <Typography variant="body2" sx={{ lineHeight: 1.8 }}>{playbook.customerJourney}</Typography>
              </CardContent>
            </Card>
            <Card variant="outlined" sx={{ borderRadius: 3 }}>
              <CardContent sx={{ p: 2.5 }}>
                <DetailHeading icon={<ChecklistRoundedIcon />} title="Landing-page essentials" description="What visitors should see after they click" />
                <Box sx={{ display: "grid", gridTemplateColumns: { xs: "1fr", sm: "1fr 1fr" }, gap: 1.5 }}>
                  {playbook.landingPageChecklist.map((item) => (
                    <Stack key={item} direction="row" spacing={1} alignItems="flex-start">
                      <CheckCircleRoundedIcon color="success" sx={{ fontSize: 18, mt: 0.2 }} />
                      <Typography variant="body2" color="text.secondary">{item}</Typography>
                    </Stack>
                  ))}
                </Box>
              </CardContent>
            </Card>
          </Stack>
        )}

        {tab === "audience" && (
          <Stack spacing={2}>
            <Alert severity="info">These are customer-intent groups and example searches for planning. They are not preselected audiences, targeting IDs or keyword uploads.</Alert>
            <Box sx={{ display: "grid", gridTemplateColumns: { xs: "1fr", md: "repeat(2, minmax(0, 1fr))" }, gap: 2 }}>
              {playbook.intentSegments.map((segment, index) => (
                <Card key={segment.name} variant="outlined" sx={{ borderRadius: 3, height: "100%" }}>
                  <CardContent sx={{ p: 2.5 }}>
                    <Stack direction="row" justifyContent="space-between" alignItems="center">
                      <Chip size="small" color="primary" variant="outlined" label={"INTENT 0" + (index + 1)} />
                      <HubRoundedIcon color="action" />
                    </Stack>
                    <Typography variant="h6" fontWeight={800} sx={{ mt: 1.5 }}>{segment.name}</Typography>
                    <Typography variant="body2" color="text.secondary" sx={{ mt: 0.75, lineHeight: 1.7 }}>{segment.intent}</Typography>
                    <Divider sx={{ my: 1.5 }} />
                    <Typography variant="caption" fontWeight={800}>EXAMPLE SEARCHES</Typography>
                    <Stack direction="row" flexWrap="wrap" gap={0.75} sx={{ mt: 1 }}>
                      {segment.exampleSearches.map((query) => <Chip key={query} size="small" label={query} variant="outlined" sx={{ maxWidth: "100%" }} />)}
                    </Stack>
                    <Typography variant="caption" fontWeight={800} sx={{ display: "block", mt: 1.75 }}>MESSAGE ANGLE</Typography>
                    <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>{segment.messageAngle}</Typography>
                    {segment.negativeKeywordThemes?.length ? (
                      <Typography variant="body2" color="text.secondary" sx={{ mt: 1.5 }}>
                        <strong>Review excluding:</strong> {segment.negativeKeywordThemes.join(", ")}
                      </Typography>
                    ) : null}
                  </CardContent>
                </Card>
              ))}
            </Box>
          </Stack>
        )}

        {tab === "creative" && (
          <Stack spacing={2.5}>
            <Box sx={{ display: "grid", gridTemplateColumns: { xs: "1fr", md: "1fr 1fr" }, gap: 2 }}>
              <Card variant="outlined" sx={{ borderRadius: 3 }}>
                <CardContent sx={{ p: 2.5 }}>
                  <DetailHeading icon={<LightbulbOutlinedIcon />} title="Creative angles" description="Different ways to frame the offer" />
                  <Bullets items={playbook.creativeAngles} />
                </CardContent>
              </Card>
              <Card variant="outlined" sx={{ borderRadius: 3 }}>
                <CardContent sx={{ p: 2.5 }}>
                  <DetailHeading icon={<InsightsRoundedIcon />} title="Experiments to run" description="Practical ideas to test" />
                  <Bullets items={playbook.experiments} />
                </CardContent>
              </Card>
            </Box>
            <Typography variant="h6" fontWeight={850}>Platform-specific recipe</Typography>
            <Typography variant="body2" color="text.secondary" sx={{ mt: -1.5 }}>
              Each platform has its own structure and copy suggestions. Combined selection does not send identical settings to both.
            </Typography>
            <Stack spacing={1.5}>
              {providers.map((provider) => {
                const recipe = template.providers[provider];
                if (!recipe) return null;
                const isGoogle = provider === "googleAds";
                return (
                  <Card key={provider} variant="outlined" sx={{ borderRadius: 3 }}>
                    <CardContent sx={{ p: 2.5 }}>
                      <Stack direction="row" justifyContent="space-between" alignItems="center" flexWrap="wrap" gap={1}>
                        <Stack direction="row" alignItems="center" spacing={1}>
                          {isGoogle ? <SearchRoundedIcon color="primary" /> : <FacebookRoundedIcon color="primary" />}
                          <Typography fontWeight={850}>{isGoogle ? "Google Ads · Search" : "Meta Ads · Single image"}</Typography>
                        </Stack>
                        <CoverageChip status={recipe.sourceCoverage} />
                      </Stack>
                      <Typography variant="body2" color="text.secondary" sx={{ mt: 1, lineHeight: 1.7 }}>{recipe.readinessNote}</Typography>
                      <Box sx={{ display: "grid", gridTemplateColumns: { xs: "1fr", md: "1fr 1fr" }, gap: 2, mt: 2 }}>
                        <Box>
                          <Typography variant="caption" fontWeight={800}>SUGGESTED HEADLINES</Typography>
                          <Bullets items={recipe.creative.headlines} />
                          <Typography variant="caption" fontWeight={800} sx={{ display: "block", mt: 1.25 }}>DESCRIPTIONS / PRIMARY TEXT</Typography>
                          <Bullets items={[...recipe.creative.descriptions, ...(recipe.creative.primaryTexts ?? [])]} />
                        </Box>
                        <Box>
                          {recipe.creative.keywordThemes?.length ? (
                            <>
                              <Typography variant="caption" fontWeight={800}>KEYWORD THEMES</Typography>
                              <Bullets items={recipe.creative.keywordThemes} />
                            </>
                          ) : null}
                          {recipe.creative.callToActionSuggestions?.length ? (
                            <>
                              <Typography variant="caption" fontWeight={800} sx={{ display: "block", mt: 1.25 }}>CALL-TO-ACTION IDEAS</Typography>
                              <Stack direction="row" flexWrap="wrap" gap={0.75} sx={{ mt: 0.75 }}>
                                {recipe.creative.callToActionSuggestions.map((action) => <Chip key={action} size="small" label={action} />)}
                              </Stack>
                            </>
                          ) : null}
                          {recipe.creative.creativeDirection && <Alert severity="info" sx={{ mt: 1.5 }}>{recipe.creative.creativeDirection}</Alert>}
                        </Box>
                      </Box>
                    </CardContent>
                  </Card>
                );
              })}
            </Stack>
          </Stack>
        )}

        {tab === "checklist" && (
          <Stack spacing={2}>
            <Alert severity="warning" icon={<FactCheckOutlinedIcon />}>
              Review every business claim and provider requirement. This preview does not create, publish or activate a campaign.
            </Alert>
            <Box sx={{ display: "grid", gridTemplateColumns: { xs: "1fr", md: "1fr 1fr" }, gap: 2 }}>
              <Card variant="outlined" sx={{ borderRadius: 3 }}>
                <CardContent sx={{ p: 2.5 }}>
                  <DetailHeading icon={<ChecklistRoundedIcon />} title="Your business inputs" description="Details you must provide and verify" />
                  <Bullets items={template.requiredUserInputs} />
                </CardContent>
              </Card>
              <Card variant="outlined" sx={{ borderRadius: 3 }}>
                <CardContent sx={{ p: 2.5 }}>
                  <DetailHeading icon={<CampaignOutlinedIcon />} title="Connected account resources" description="Selected from your own ad accounts" />
                  <Bullets items={template.requiredAccountResources} />
                </CardContent>
              </Card>
            </Box>
            <Card variant="outlined" sx={{ borderRadius: 3, borderColor: "warning.main" }}>
              <CardContent sx={{ p: 2.5 }}>
                <DetailHeading icon={<FactCheckOutlinedIcon color="warning" />} title="Mistakes to avoid" />
                <Bullets items={playbook.avoid} />
              </CardContent>
            </Card>
            {template.warnings.length > 0 && <Alert severity="info"><Bullets items={template.warnings} /></Alert>}
          </Stack>
        )}
      </DialogContent>
      <DialogActions sx={{ px: { xs: 2, sm: 3 }, py: 2, justifyContent: "space-between", borderTop: 1, borderColor: "divider" }}>
        <Typography variant="caption" color="text.secondary" sx={{ display: { xs: "none", sm: "block" } }}>
          Planning guidance only · no campaign is created or published
        </Typography>
        <Button onClick={onClose} variant="contained" disableElevation sx={{ borderRadius: 2.5, px: 2.5, textTransform: "none", fontWeight: 800 }}>
          Done reviewing
        </Button>
      </DialogActions>
    </Dialog>
  );
}

export default function CampaignTemplateStartPage() {
  const [step, setStep] = useState<FlowStep>("INDUSTRY");
  const [industry, setIndustry] = useState<CampaignTemplateIndustry | null>(null);
  const [goal, setGoal] = useState<Objective | null>(null);
  const [providerChoice, setProviderChoice] = useState<ProviderChoice>("googleAds");
  const [previewTemplate, setPreviewTemplate] = useState<CampaignTemplate | null>(null);
  const [galleryQuery, setGalleryQuery] = useState("");
  const [sortBy, setSortBy] = useState<SortBy>("recommended");

  const matchingTemplates = useMemo(() => {
    if (!industry || !goal) return [];
    return getCampaignTemplates({ industry, businessGoal: goal, providers: providerFilter(providerChoice) });
  }, [industry, goal, providerChoice]);

  const visibleTemplates = useMemo(() => {
    const query = galleryQuery.trim().toLowerCase();
    const filtered = matchingTemplates.filter((template) => {
      if (!query) return true;
      const searchable = [
        template.name,
        template.description,
        template.playbook.bestFor,
        template.playbook.businessScenario,
        ...template.tags,
        ...template.playbook.intentSegments.map((segment) => segment.name),
      ].join(" ").toLowerCase();
      return searchable.includes(query);
    });
    return [...filtered].sort((a, b) => sortBy === "az" ? a.name.localeCompare(b.name) : 0);
  }, [matchingTemplates, galleryQuery, sortBy]);

  const goalOptions = useMemo(
    () => GOALS
      .map((item) => ({
        ...item,
        count: industry ? getCampaignTemplates({ industry, businessGoal: item.value }).length : 0,
      }))
      // Goals with a reviewed playbook come first; the rest are shown as "Coming soon".
      .sort((a, b) => Number(b.count > 0) - Number(a.count > 0)),
    [industry],
  );

  const providerCounts = useMemo(() => {
    const countFor = (choice: ProviderChoice) =>
      industry && goal
        ? getCampaignTemplates({ industry, businessGoal: goal, providers: providerFilter(choice) }).length
        : 0;
    return {
      googleAds: countFor("googleAds"),
      metaAds: countFor("metaAds"),
      BOTH: countFor("BOTH"),
    } satisfies Record<ProviderChoice, number>;
  }, [industry, goal]);

  // Never leave a platform selected that has no playbook for this business and goal.
  useEffect(() => {
    if (step !== "PLATFORM" || providerCounts[providerChoice] > 0) return;
    const fallback = PROVIDERS.find((item) => providerCounts[item.value] > 0);
    if (fallback) setProviderChoice(fallback.value);
  }, [step, providerChoice, providerCounts]);

  const selectedIndustry = CAMPAIGN_TEMPLATE_INDUSTRIES.find((item) => item.value === industry);
  const stepNumber = STEPS.findIndex((item) => item.value === step) + 1;
  const backStep: Record<FlowStep, FlowStep> = {
    INDUSTRY: "INDUSTRY",
    GOAL: "INDUSTRY",
    PLATFORM: "GOAL",
    GALLERY: "PLATFORM",
  };
  const stepTitle: Record<FlowStep, string> = {
    INDUSTRY: "What kind of business are you growing?",
    GOAL: "What result matters most right now?",
    PLATFORM: "Where do you want to reach customers?",
    GALLERY: "Choose a playbook built for this situation",
  };

  return (
    <Container
      maxWidth="xl"
      sx={{
        width: "100%",
        minWidth: 0,
        boxSizing: "border-box",
        containerType: "inline-size",
        containerName: "campaignTemplates",
        py: { xs: 2, md: 4.5 },
        px: { xs: 1, sm: 2 },
      }}
    >
      <Stack spacing={{ xs: 2.5, md: 3 }}>
        <Box
          sx={{
            position: "relative",
            overflow: "hidden",
            borderRadius: { xs: 3, md: 4 },
            px: { xs: 2.5, md: 4.5 },
            py: { xs: 3, md: 4.5 },
            color: "#fff",
            background: "linear-gradient(118deg, #111a38 0%, #263b83 56%, #6754c7 100%)",
            boxShadow: "0 18px 44px rgba(35, 47, 108, .22)",
          }}
        >
          <Box aria-hidden="true" sx={{ position: "absolute", width: 280, height: 280, borderRadius: "50%", right: { xs: -130, md: 70 }, top: -150, border: "1px solid rgba(255,255,255,.16)", boxShadow: "0 0 0 34px rgba(255,255,255,.035), 0 0 0 72px rgba(255,255,255,.025)" }} />
          <Box aria-hidden="true" sx={{ position: "absolute", width: 180, height: 180, borderRadius: "50%", right: { xs: 10, md: 290 }, bottom: -145, bgcolor: "rgba(255,255,255,.06)" }} />
          <Stack
            direction="row"
            useFlexGap
            justifyContent="space-between"
            alignItems="center"
            gap={3}
            sx={{
              position: "relative",
              display: "grid",
              gridTemplateColumns: "minmax(0, 1fr) auto",
              "@container campaignTemplates (max-width: 760px)": {
                gridTemplateColumns: "minmax(0, 1fr)",
                gap: 2,
              },
            }}
          >
            <Box sx={{ maxWidth: 760 }}>
              <Stack direction="row" spacing={1} alignItems="center" sx={{ mb: 1.5 }}>
                <AutoAwesomeRoundedIcon sx={{ color: "#c4b5fd" }} />
                <Typography variant="overline" sx={{ color: "#ddd6fe", fontWeight: 850, letterSpacing: ".12em" }}>ADSYNTRA · CAMPAIGN PLAYBOOKS</Typography>
              </Stack>
              <Typography
                variant="h3"
                fontWeight={900}
                sx={{
                  fontSize: "2.75rem",
                  lineHeight: 1.1,
                  letterSpacing: "-.045em",
                  "@container campaignTemplates (max-width: 760px)": { fontSize: "2.25rem" },
                  "@container campaignTemplates (max-width: 520px)": { fontSize: "1.85rem" },
                }}
              >
                Better campaigns start with a better plan.
              </Typography>
              <Typography sx={{ mt: 1.5, maxWidth: 650, color: "rgba(255,255,255,.76)", lineHeight: 1.75, fontSize: { xs: ".92rem", md: "1rem" } }}>
                Pick your business, choose the outcome and explore practical playbooks with customer intent, landing-page guidance, measurement and platform-specific ad ideas.
              </Typography>
            </Box>
            <Stack
              direction="row"
              flexWrap="wrap"
              gap={1}
              sx={{
                justifySelf: "end",
                "@container campaignTemplates (max-width: 760px)": { justifySelf: "start" },
              }}
            >
              <Chip icon={<AutoAwesomeRoundedIcon sx={{ color: "#fff !important" }} />} label="6 curated playbooks" sx={{ color: "#fff", bgcolor: "rgba(255,255,255,.13)", border: "1px solid rgba(255,255,255,.18)", fontWeight: 750 }} />
              <Chip icon={<HubRoundedIcon sx={{ color: "#fff !important" }} />} label="2 ad platforms" sx={{ color: "#fff", bgcolor: "rgba(255,255,255,.13)", border: "1px solid rgba(255,255,255,.18)", fontWeight: 750 }} />
            </Stack>
          </Stack>
        </Box>

        <Card variant="outlined" sx={{ borderRadius: 4, overflow: "hidden", borderColor: "divider", boxShadow: "0 8px 30px rgba(15,23,42,.045)" }}>
          <CardContent sx={{ p: { xs: 2, sm: 3, md: 3.5 } }}>
            <Stack spacing={2.5}>
              <Box>
                <Stack
                  direction={{ xs: "column", sm: "row" }}
                  justifyContent="space-between"
                  alignItems={{ xs: "flex-start", sm: "center" }}
                  gap={1.5}
                  sx={{ "@container campaignTemplates (max-width: 600px)": { flexDirection: "column", alignItems: "flex-start" } }}
                >
                  <Box>
                    <Typography variant="overline" color="primary.main" fontWeight={850} letterSpacing=".1em">STEP {stepNumber} OF 4</Typography>
                    <Typography variant="h5" fontWeight={900} sx={{ letterSpacing: "-.025em" }}>{stepTitle[step]}</Typography>
                  </Box>
                  <Chip size="small" label="Your choices stay editable" variant="outlined" sx={{ fontWeight: 700 }} />
                </Stack>
                <LinearProgress
                  variant="determinate"
                  value={(stepNumber / STEPS.length) * 100}
                  sx={{ mt: 2, height: 6, borderRadius: 5, bgcolor: "action.hover", "& .MuiLinearProgress-bar": { borderRadius: 5 } }}
                />
                <Stack direction="row" flexWrap="wrap" gap={1} sx={{ mt: 2 }}>
                  {STEPS.map((item, index) => {
                    const active = item.value === step;
                    const completed = index < stepNumber - 1;
                    const canRevisit = index < stepNumber;
                    return (
                      <Button
                        key={item.value}
                        size="small"
                        disabled={!canRevisit}
                        onClick={() => setStep(item.value)}
                        startIcon={completed ? <CheckCircleRoundedIcon /> : <Box sx={{ width: 20, height: 20, display: "grid", placeItems: "center", borderRadius: "50%", bgcolor: active ? "primary.main" : "action.selected", color: active ? "#fff" : "text.secondary", fontSize: 11, fontWeight: 900 }}>{index + 1}</Box>}
                        variant={active ? "contained" : "text"}
                        color={active ? "primary" : "inherit"}
                        sx={{ borderRadius: 2.5, px: 1.5, textTransform: "none", fontWeight: 800, opacity: active || completed ? 1 : .55 }}
                      >
                        {item.label}
                      </Button>
                    );
                  })}
                </Stack>
              </Box>

              <Divider />

              {step === "INDUSTRY" && (
                <Stack spacing={2}>
                  <Box>
                    <Typography fontWeight={800}>Choose the closest match</Typography>
                    <Typography variant="body2" color="text.secondary" sx={{ mt: 0.35 }}>We'll tailor the playbooks to the way customers discover and choose businesses in this space.</Typography>
                  </Box>
                  <Box sx={optionGridSx}>
                    {CAMPAIGN_TEMPLATE_INDUSTRIES.map((item) => {
                      const Icon = INDUSTRY_ICONS[item.value];
                      const count = getCampaignTemplates({ industry: item.value }).length;
                      const unavailable = count === 0;
                      const selected = industry === item.value;
                      return (
                        <Card key={item.value} variant="outlined" sx={optionCardSx(selected, unavailable)}>
                          <CardActionArea disabled={unavailable} onClick={() => { setIndustry(item.value); setGoal(null); }} sx={{ height: "100%", borderRadius: 3 }}>
                            <CardContent sx={{ p: 2.5 }}>
                              <Stack spacing={2}>
                                <Stack direction="row" justifyContent="space-between" alignItems="center">
                                  <Box sx={{ width: 48, height: 48, display: "grid", placeItems: "center", borderRadius: 2.5, bgcolor: selected ? "primary.main" : "action.selected", color: selected ? "#fff" : "primary.main", transition: "all 180ms ease" }}>
                                    <Icon />
                                  </Box>
                                  {selected ? <CheckCircleRoundedIcon color="primary" /> : <Box sx={{ width: 22, height: 22, borderRadius: "50%", border: 1.5, borderColor: "divider" }} />}
                                </Stack>
                                <Box>
                                  <Typography fontWeight={850} variant="subtitle1">{item.label}</Typography>
                                  <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5, minHeight: 44, lineHeight: 1.6 }}>{item.description}</Typography>
                                </Box>
                                <Stack direction="row" justifyContent="space-between" alignItems="center">
                                  <Typography variant="caption" color="text.secondary" fontWeight={700}>{count ? count + " focused playbook" + (count === 1 ? "" : "s") : "Coming soon"}</Typography>
                                  <ArrowForwardRoundedIcon sx={{ fontSize: 18, color: selected ? "primary.main" : "text.disabled" }} />
                                </Stack>
                              </Stack>
                            </CardContent>
                          </CardActionArea>
                        </Card>
                      );
                    })}
                  </Box>
                </Stack>
              )}

              {step === "GOAL" && (
                <Stack spacing={2}>
                  <Stack direction="row" justifyContent="space-between" alignItems="center" flexWrap="wrap" gap={1}>
                    <Chip icon={<CheckCircleRoundedIcon />} color="success" label={selectedIndustry?.label ?? industry} variant="outlined" sx={{ fontWeight: 750 }} />
                    <Button size="small" startIcon={<ArrowBackRoundedIcon />} onClick={() => setStep("INDUSTRY")} sx={{ textTransform: "none", fontWeight: 750 }}>Change business type</Button>
                  </Stack>
                  <Typography variant="body2" color="text.secondary">Choose the outcome you care about most. Each goal filters the playbooks to a different campaign approach.</Typography>
                  <Box sx={optionGridSx}>
                    {goalOptions.map(({ value, label, description, Icon, count }) => {
                      const selected = goal === value;
                      return (
                        <Card key={value} variant="outlined" sx={optionCardSx(selected, count === 0)}>
                          <CardActionArea disabled={count === 0} onClick={() => setGoal(value)} sx={{ height: "100%", borderRadius: 3 }}>
                            <CardContent sx={{ p: 2.5 }}>
                              <Stack spacing={2}>
                                <Stack direction="row" justifyContent="space-between" alignItems="center">
                                  <Box sx={{ width: 48, height: 48, display: "grid", placeItems: "center", borderRadius: 2.5, bgcolor: selected ? "primary.main" : "action.selected", color: selected ? "#fff" : "primary.main" }}>
                                    <Icon />
                                  </Box>
                                  {selected ? <CheckCircleRoundedIcon color="primary" /> : <Box sx={{ width: 22, height: 22, borderRadius: "50%", border: 1.5, borderColor: "divider" }} />}
                                </Stack>
                                <Box>
                                  <Typography fontWeight={850}>{label}</Typography>
                                  <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5, minHeight: 44, lineHeight: 1.6 }}>{description}</Typography>
                                </Box>
                                <Stack direction="row" justifyContent="space-between" alignItems="center">
                                  <Typography variant="caption" color="text.secondary" fontWeight={700}>{count ? count + " matching playbook" + (count === 1 ? "" : "s") : "Coming soon"}</Typography>
                                  <ArrowForwardRoundedIcon sx={{ fontSize: 18, color: selected ? "primary.main" : "text.disabled" }} />
                                </Stack>
                              </Stack>
                            </CardContent>
                          </CardActionArea>
                        </Card>
                      );
                    })}
                  </Box>
                </Stack>
              )}

              {step === "PLATFORM" && (
                <Stack spacing={2}>
                  <Box sx={{ p: 2, borderRadius: 3, bgcolor: "action.hover" }}>
                    <Stack direction="row" flexWrap="wrap" gap={0.75} alignItems="center">
                      <Chip size="small" color="primary" label={selectedIndustry?.label ?? industry} />
                      <Chip size="small" label={GOALS.find((item) => item.value === goal)?.label ?? goal} variant="outlined" />
                    </Stack>
                    <Typography variant="body2" color="text.secondary" sx={{ mt: 1 }}>Select where you want to advertise. AdSyntra will keep each provider's campaign structure separate.</Typography>
                  </Box>
                  <Box sx={providerGridSx}>
                    {PROVIDERS.map(({ value, label, description, Icon, note }) => {
                      const selected = providerChoice === value;
                      const isPartial = value !== "googleAds";
                      const unavailable = providerCounts[value] === 0;
                      return (
                        <Card key={value} variant="outlined" sx={optionCardSx(selected, unavailable)}>
                          <CardActionArea disabled={unavailable} onClick={() => setProviderChoice(value)} sx={{ height: "100%", borderRadius: 3 }}>
                            <CardContent sx={{ p: 2.75 }}>
                              <Stack spacing={2}>
                                <Stack direction="row" justifyContent="space-between" alignItems="center">
                                  <Box sx={{ width: 52, height: 52, display: "grid", placeItems: "center", borderRadius: 2.5, bgcolor: selected ? "primary.main" : "action.selected", color: selected ? "#fff" : "primary.main" }}>
                                    <Icon sx={{ fontSize: 27 }} />
                                  </Box>
                                  {selected ? <CheckCircleRoundedIcon color="primary" /> : <Box sx={{ width: 22, height: 22, borderRadius: "50%", border: 1.5, borderColor: "divider" }} />}
                                </Stack>
                                <Box>
                                  <Typography variant="h6" fontWeight={850}>{label}</Typography>
                                  <Typography variant="body2" color="text.secondary" sx={{ mt: 0.75, minHeight: 74, lineHeight: 1.65 }}>{description}</Typography>
                                </Box>
                                <Chip size="small" color={unavailable ? "default" : isPartial ? "warning" : "success"} variant="outlined" label={unavailable ? "No playbook for this platform yet" : note} sx={{ alignSelf: "flex-start", fontWeight: 750 }} />
                              </Stack>
                            </CardContent>
                          </CardActionArea>
                        </Card>
                      );
                    })}
                  </Box>
                  {providerChoice !== "googleAds" && (
                    <Alert severity="warning">
                      Meta campaign creation is partial in the current source registry. Meta playbooks are strategy and creative references only until runtime capability checks and provider validation explicitly allow the setup.
                    </Alert>
                  )}
                </Stack>
              )}

              {step === "GALLERY" && (
                <Stack spacing={2.5}>
                  <Stack
                    direction={{ xs: "column", lg: "row" }}
                    justifyContent="space-between"
                    alignItems={{ xs: "stretch", lg: "center" }}
                    gap={1.5}
                    sx={{ "@container campaignTemplates (max-width: 760px)": { flexDirection: "column", alignItems: "stretch" } }}
                  >
                    <Box>
                      <Stack direction="row" flexWrap="wrap" gap={0.75}>
                        <Chip size="small" color="primary" label={selectedIndustry?.label ?? industry} />
                        <Chip size="small" variant="outlined" label={GOALS.find((item) => item.value === goal)?.label ?? goal} />
                        <Chip size="small" variant="outlined" label={PROVIDERS.find((item) => item.value === providerChoice)?.label} />
                      </Stack>
                      <Typography variant="body2" color="text.secondary" sx={{ mt: 1 }}>Explore the plan before using it. Search by a customer need, product type or campaign situation.</Typography>
                    </Box>
                    <Button size="small" startIcon={<ArrowBackRoundedIcon />} onClick={() => setStep("PLATFORM")} sx={{ alignSelf: { xs: "flex-start", lg: "center" }, textTransform: "none", fontWeight: 750 }}>Change platform</Button>
                  </Stack>

                  {providerChoice !== "googleAds" && (
                    <Alert severity="warning">
                      Meta playbooks are strategy/creative previews only. The existing capability registry marks Meta campaign creation as partial; this screen does not imply that a campaign can be launched.
                    </Alert>
                  )}

                  <Stack
                    direction="row"
                    spacing={1.25}
                    alignItems="center"
                    sx={{
                      minWidth: 0,
                      "@container campaignTemplates (max-width: 720px)": {
                        flexDirection: "column",
                        alignItems: "stretch",
                      },
                    }}
                  >
                    <TextField
                      value={galleryQuery}
                      onChange={(event) => setGalleryQuery(event.target.value)}
                      size="small"
                      fullWidth
                      placeholder="Search playbooks, intent or use cases..."
                      inputProps={{ "aria-label": "Search campaign playbooks" }}
                      InputProps={{
                        startAdornment: <InputAdornment position="start"><SearchRoundedIcon color="action" /></InputAdornment>,
                      }}
                      sx={{ minWidth: 0, "& .MuiOutlinedInput-root": { borderRadius: 2.5, bgcolor: "background.paper" } }}
                    />
                    <FormControl
                      size="small"
                      sx={{
                        minWidth: 185,
                        "@container campaignTemplates (max-width: 720px)": {
                          width: "100%",
                          minWidth: 0,
                        },
                      }}
                    >
                      <Select
                        value={sortBy}
                        onChange={(event) => setSortBy(event.target.value as SortBy)}
                        displayEmpty
                        startAdornment={<InputAdornment position="start"><FilterListRoundedIcon fontSize="small" /></InputAdornment>}
                        sx={{ borderRadius: 2.5 }}
                        inputProps={{ "aria-label": "Sort playbooks" }}
                      >
                        <MenuItem value="recommended">Recommended</MenuItem>
                        <MenuItem value="az">Name: A to Z</MenuItem>
                      </Select>
                    </FormControl>
                  </Stack>

                  <Stack direction="row" justifyContent="space-between" alignItems="center" flexWrap="wrap" gap={1}>
                    <Stack direction="row" spacing={0.75} alignItems="center" flexWrap="wrap">
                      <Typography variant="body2" fontWeight={850}>{visibleTemplates.length} {visibleTemplates.length === 1 ? "playbook" : "playbooks"}</Typography>
                      <Typography variant="caption" color="text.secondary">matched to your choices</Typography>
                    </Stack>
                    {galleryQuery && <Button size="small" onClick={() => setGalleryQuery("")} sx={{ textTransform: "none", fontWeight: 750 }}>Clear search</Button>}
                  </Stack>

                  {visibleTemplates.length ? (
                    <Box sx={galleryGridSx}>
                      {visibleTemplates.map((template) => {
                        const Icon = INDUSTRY_ICONS[template.industry];
                        return (
                          <Card
                            key={template.id}
                            variant="outlined"
                            sx={{
                              borderRadius: 3.5,
                              overflow: "hidden",
                              height: "100%",
                              display: "flex",
                              flexDirection: "column",
                              borderColor: "divider",
                              transition: "transform 180ms ease, box-shadow 180ms ease, border-color 180ms ease",
                              "&:hover": { transform: "translateY(-4px)", borderColor: "primary.light", boxShadow: "0 16px 34px rgba(15,23,42,.09)" },
                            }}
                          >
                            <Box sx={{ height: 5, bgcolor: INDUSTRY_ACCENTS[template.industry] }} />
                            <CardContent sx={{ p: { xs: 2.25, sm: 2.75 }, height: "100%", display: "flex", flexDirection: "column", gap: 1.75 }}>
                              <Stack direction="row" justifyContent="space-between" alignItems="flex-start" gap={1}>
                                <Box sx={{ minWidth: 0 }}>
                                  <Stack direction="row" flexWrap="wrap" gap={0.65} sx={{ mb: 1 }}>
                                    {template.tags.slice(0, 2).map((tag) => <Chip key={tag} size="small" label={tag} sx={{ bgcolor: "action.hover", fontWeight: 650 }} />)}
                                  </Stack>
                                  <Typography variant="h6" fontWeight={900} sx={{ lineHeight: 1.25, letterSpacing: "-.02em" }}>{template.name}</Typography>
                                </Box>
                                <Box sx={{ width: 42, height: 42, flexShrink: 0, display: "grid", placeItems: "center", borderRadius: 2.5, bgcolor: "action.selected", color: "primary.main" }}>
                                  <Icon />
                                </Box>
                              </Stack>

                              <Typography variant="body2" color="text.secondary" sx={{ lineHeight: 1.7 }}>{template.description}</Typography>

                              <Box sx={{ p: 1.75, borderRadius: 2.5, bgcolor: "action.hover", border: 1, borderColor: "divider" }}>
                                <Typography variant="caption" fontWeight={900} color="primary.main" letterSpacing=".07em">BEST FOR</Typography>
                                <Typography variant="body2" fontWeight={650} sx={{ mt: 0.5, lineHeight: 1.65 }}>{template.playbook.bestFor}</Typography>
                              </Box>

                              <Stack direction="row" flexWrap="wrap" gap={0.75}>
                                <Chip size="small" icon={<HubRoundedIcon />} label={template.playbook.intentSegments.length + " intent segments"} variant="outlined" />
                                <Chip size="small" icon={<ChecklistRoundedIcon />} label={template.playbook.landingPageChecklist.length + " landing checks"} variant="outlined" />
                                <Chip size="small" icon={<LightbulbOutlinedIcon />} label={template.playbook.experiments.length + " tests"} variant="outlined" />
                              </Stack>

                              <Divider sx={{ mt: 0.25 }} />
                              <Stack
                                direction={{ xs: "column", sm: "row" }}
                                justifyContent="space-between"
                                alignItems={{ xs: "stretch", sm: "center" }}
                                gap={1.25}
                                sx={{
                                  mt: "auto",
                                  "@container campaignTemplates (max-width: 560px)": {
                                    flexDirection: "column",
                                    alignItems: "stretch",
                                  },
                                }}
                              >
                                <Stack direction="row" flexWrap="wrap" gap={0.75}>
                                  {providerFilter(providerChoice).map((provider) => {
                                    const recipe = template.providers[provider];
                                    if (!recipe) return null;
                                    return <CoverageChip key={provider} status={recipe.sourceCoverage} />;
                                  })}
                                </Stack>
                                <Button variant="contained" disableElevation endIcon={<ArrowForwardRoundedIcon />} onClick={() => setPreviewTemplate(template)} sx={{ borderRadius: 2.5, px: 2, textTransform: "none", fontWeight: 850 }}>
                                  Explore playbook
                                </Button>
                              </Stack>
                            </CardContent>
                          </Card>
                        );
                      })}
                    </Box>
                  ) : (
                    <Box sx={{ py: 5, px: 2, textAlign: "center", border: 1, borderStyle: "dashed", borderColor: "divider", borderRadius: 3 }}>
                      <SearchRoundedIcon sx={{ fontSize: 38, color: "text.disabled" }} />
                      <Typography variant="h6" fontWeight={850} sx={{ mt: 1 }}>{matchingTemplates.length === 0 ? "No reviewed playbook for this combination yet" : "No playbooks found"}</Typography>
                      <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>{matchingTemplates.length === 0 ? "We only publish playbooks that have been reviewed. Try a different goal or platform, or start from scratch." : "Try another search term or clear your search to see all matching playbooks."}</Typography>
                      {matchingTemplates.length === 0 ? (
                        <Stack direction="row" justifyContent="center" flexWrap="wrap" gap={1} sx={{ mt: 1.5 }}>
                          <Button onClick={() => setStep("GOAL")} sx={{ textTransform: "none", fontWeight: 800 }}>Change goal</Button>
                          <Button onClick={() => setStep("PLATFORM")} sx={{ textTransform: "none", fontWeight: 800 }}>Change platform</Button>
                          <Button component={Link} href="/dashboard/campaigns/new" sx={{ textTransform: "none", fontWeight: 800 }}>Start from scratch</Button>
                        </Stack>
                      ) : (
                        <Button onClick={() => setGalleryQuery("")} sx={{ mt: 1.5, textTransform: "none", fontWeight: 800 }}>Clear search</Button>
                      )}
                    </Box>
                  )}
                </Stack>
              )}

              <Divider />
              <Stack
                direction={{ xs: "column-reverse", sm: "row" }}
                justifyContent="space-between"
                alignItems={{ xs: "stretch", sm: "center" }}
                gap={1.5}
                sx={{ "@container campaignTemplates (max-width: 620px)": { flexDirection: "column-reverse", alignItems: "stretch" } }}
              >
                <Button component={Link} href="/dashboard/campaigns/new" variant="text" color="inherit" sx={{ textTransform: "none", fontWeight: 750 }}>
                  Start from scratch instead
                </Button>
                <Stack direction="row" justifyContent="flex-end" gap={1} flexWrap="wrap">
                  {step !== "INDUSTRY" && (
                    <Button variant="outlined" color="inherit" startIcon={<ArrowBackRoundedIcon />} onClick={() => setStep(backStep[step])} sx={{ borderRadius: 2.5, px: 2, textTransform: "none", fontWeight: 800 }}>
                      Back
                    </Button>
                  )}
                  {step === "INDUSTRY" && (
                    <Button variant="contained" disabled={!industry} endIcon={<ArrowForwardRoundedIcon />} onClick={() => setStep("GOAL")} sx={{ borderRadius: 2.5, px: 2.5, textTransform: "none", fontWeight: 850 }}>
                      Continue
                    </Button>
                  )}
                  {step === "GOAL" && (
                    <Button variant="contained" disabled={!goal} endIcon={<ArrowForwardRoundedIcon />} onClick={() => setStep("PLATFORM")} sx={{ borderRadius: 2.5, px: 2.5, textTransform: "none", fontWeight: 850 }}>
                      Choose platform
                    </Button>
                  )}
                  {step === "PLATFORM" && (
                    <Button variant="contained" disabled={providerCounts[providerChoice] === 0} endIcon={<ArrowForwardRoundedIcon />} onClick={() => { setGalleryQuery(""); setSortBy("recommended"); setStep("GALLERY"); }} sx={{ borderRadius: 2.5, px: 2.5, textTransform: "none", fontWeight: 850 }}>
                      Show playbooks
                    </Button>
                  )}
                </Stack>
              </Stack>
            </Stack>
          </CardContent>
        </Card>

        <Stack direction="row" spacing={1} alignItems="flex-start" color="text.secondary" sx={{ px: 0.5 }}>
          <CampaignOutlinedIcon fontSize="small" sx={{ mt: 0.2 }} />
          <Typography variant="caption" sx={{ lineHeight: 1.6 }}>
            Playbooks are strategy guidance, not guaranteed results. Budgets, schedules, account IDs, targeting resources and launch decisions remain with the user and the existing validation flow.
          </Typography>
        </Stack>
      </Stack>

      <TemplatePreview template={previewTemplate} providerChoice={providerChoice} onClose={() => setPreviewTemplate(null)} />
    </Container>
  );
}