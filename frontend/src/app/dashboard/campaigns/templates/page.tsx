"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import type { ReactNode } from "react";
import {
  Alert, Box, Button, Card, CardActionArea, CardContent, Chip, Container,
  Dialog, DialogActions, DialogContent, DialogTitle, Divider, FormControl,
  IconButton, InputAdornment, MenuItem, Select, Stack, Tab,
  Tabs, TextField, Typography,
} from "@mui/material";
import { alpha } from "@mui/material/styles";
import ArrowBackRoundedIcon from "@mui/icons-material/ArrowBackRounded";
import ArrowForwardRoundedIcon from "@mui/icons-material/ArrowForwardRounded";
import AutoAwesomeRoundedIcon from "@mui/icons-material/AutoAwesomeRounded";
import CampaignOutlinedIcon from "@mui/icons-material/CampaignOutlined";
import CheckCircleRoundedIcon from "@mui/icons-material/CheckCircleRounded";
import CloseRoundedIcon from "@mui/icons-material/CloseRounded";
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
  ECOMMERCE: "#6366f1",
  LOCAL_SERVICES: "#0d9488",
  EDUCATION: "#2563eb",
  REAL_ESTATE: "#d97706",
  SAAS: "#7c3aed",
  HOSPITALITY: "#e11d48",
};

const cardActionAreaSx = {
  height: "100%",
  width: "100%",
  display: "flex",
  alignItems: "stretch",
  justifyContent: "flex-start",
  textAlign: "left",
  borderRadius: "12px",
} as const;

const GOALS: Array<{ value: Objective; label: string; description: string; Icon: typeof TrendingUpRoundedIcon }> = [
  { value: "SALES", label: "Sell products", description: "Reach people ready to compare options and make a purchase.", Icon: TrendingUpRoundedIcon },
  { value: "LEADS", label: "Get enquiries", description: "Generate quote requests, admissions, property visits, or demos.", Icon: PersonAddAltRoundedIcon },
  { value: "WEBSITE_TRAFFIC", label: "Bring relevant visitors", description: "Help people discover a collection, service, or product page.", Icon: LanguageRoundedIcon },
  { value: "AWARENESS", label: "Build awareness", description: "Introduce a brand, product, or offer to a relevant audience.", Icon: VisibilityOutlinedIcon },
  { value: "ENGAGEMENT", label: "Increase engagement", description: "Encourage useful interactions with content or a business.", Icon: ForumOutlinedIcon },
  { value: "APP_PROMOTION", label: "Promote an app", description: "Encourage app discovery, installs, or meaningful in-app actions.", Icon: PhoneAndroidRoundedIcon },
];

const PROVIDERS: Array<{ value: ProviderChoice; label: string; description: string; Icon: typeof SearchRoundedIcon; note: string }> = [
  { value: "googleAds", label: "Google Ads", description: "Capture active search intent from people looking for a solution.", Icon: SearchRoundedIcon, note: "Guided setup available" },
  { value: "metaAds", label: "Meta Ads", description: "Plan visual storytelling and audience messaging for Facebook and Instagram.", Icon: FacebookRoundedIcon, note: "Strategy preview only" },
  { value: "BOTH", label: "Google + Meta", description: "Use one business brief with separate platform strategies and creative directions.", Icon: HubRoundedIcon, note: "Meta is preview-only" },
];

const GOAL_LABEL_MAP = Object.fromEntries(GOALS.map((g) => [g.value, g.label])) as Record<Objective, string>;
const PROVIDER_LABEL_MAP = Object.fromEntries(PROVIDERS.map((p) => [p.value, p.label])) as Record<ProviderChoice, string>;

function providerFilter(choice: ProviderChoice): CampaignTemplateProvider[] {
  return choice === "BOTH" ? ["googleAds", "metaAds"] : [choice];
}

function optionCardClassName(selected: boolean, disabled = false) {
  if (disabled) {
    return "group h-full rounded-xl border border-slate-200 bg-slate-50/70 opacity-60 transition-none";
  }
  if (selected) {
    return "group h-full rounded-xl border-2 border-blue-600 bg-blue-50/30 shadow-md ring-4 ring-blue-600/10 transition-all duration-200 active:scale-[0.99]";
  }
  return "group h-full rounded-xl border border-slate-200 bg-white shadow-sm transition-all duration-200 hover:-translate-y-0.5 hover:border-blue-400 hover:shadow-md active:scale-[0.99]";
}

function CoverageChip({ status }: { status: string }) {
  const partial = status === "PARTIAL";
  return (
    <Chip
      size="small"
      color={partial ? "warning" : "success"}
      variant="outlined"
      label={partial ? "Preview only" : "Guided setup"}
      sx={{
        fontWeight: 600,
        bgcolor: (theme) => alpha(partial ? theme.palette.warning.main : theme.palette.success.main, 0.08),
      }}
    />
  );
}

function Bullets({ items }: { items: string[] }) {
  return (
    <Box component="ul" sx={{ m: 0, pl: 2.25, "& li": { mb: 0.75 }, color: "text.secondary" }}>
      {items.map((item) => (
        <Typography key={item} component="li" variant="body2" sx={{ lineHeight: 1.65 }}>
          {item}
        </Typography>
      ))}
    </Box>
  );
}

function DetailHeading({ icon, title, description }: { icon: ReactNode; title: string; description?: string }) {
  return (
    <div className="mb-3 flex items-start gap-3">
      <div className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-blue-50 text-blue-600">
        {icon}
      </div>
      <div>
        <Typography fontWeight={700} sx={{ lineHeight: 1.3 }}>{title}</Typography>
        {description && (
          <Typography variant="body2" color="text.secondary" sx={{ mt: 0.25 }}>
            {description}
          </Typography>
        )}
      </div>
    </div>
  );
}

function TemplatePreview({
  template,
  providerChoice,
  onClose,
}: {
  template: CampaignTemplate;
  providerChoice: ProviderChoice;
  onClose: () => void;
}) {
  const [tab, setTab] = useState<PreviewTab>("overview");
  const playbook = template.playbook;
  const providers = providerFilter(providerChoice);
  const accent = INDUSTRY_ACCENTS[template.industry];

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
            borderRadius: { xs: 2.5, sm: 3 },
            overflow: "hidden",
          },
        },
      }}
    >
      <DialogTitle sx={{ p: 0 }}>
        <div className="relative border-b border-slate-200 bg-gradient-to-r from-white via-slate-50/70 to-blue-50/50 p-5 sm:p-7">
          <IconButton
            aria-label="Close playbook preview"
            onClick={onClose}
            className="transition-colors hover:bg-slate-200/70"
            sx={{
              position: "absolute",
              top: { xs: 14, sm: 18 },
              right: { xs: 14, sm: 18 },
              color: "text.secondary",
              bgcolor: "action.hover",
            }}
          >
            <CloseRoundedIcon fontSize="small" />
          </IconButton>

          <div className="max-w-3xl pr-10">
            <div className="mb-2.5 flex flex-wrap gap-1.5">
              <Chip
                size="small"
                label={template.industry.replace(/_/g, " ")}
                sx={{ bgcolor: alpha(accent, 0.12), color: accent, fontWeight: 700 }}
              />
              <Chip size="small" variant="outlined" label={template.businessGoal.replace(/_/g, " ")} sx={{ fontWeight: 600 }} />
              <Chip
                size="small"
                variant="outlined"
                icon={<HubRoundedIcon sx={{ fontSize: 15 }} />}
                label={`${playbook.intentSegments.length} intent segments`}
                sx={{ fontWeight: 600 }}
              />
            </div>
            <Typography variant="h5" fontWeight={700} sx={{ letterSpacing: "-0.02em", lineHeight: 1.25 }}>
              {template.name}
            </Typography>
            <Typography variant="body2" color="text.secondary" sx={{ mt: 0.75, lineHeight: 1.65 }}>
              {template.description}
            </Typography>
          </div>
        </div>

        <Box sx={{ px: { xs: 1.5, sm: 3 }, bgcolor: "background.paper", borderBottom: 1, borderColor: "divider" }}>
          <Tabs
            value={tab}
            onChange={(_, next: PreviewTab) => setTab(next)}
            variant="scrollable"
            allowScrollButtonsMobile
            sx={{ "& .MuiTab-root": { minHeight: 48, textTransform: "none", fontWeight: 600 } }}
          >
            <Tab value="overview" label="Overview" />
            <Tab value="audience" label="Customer intent" />
            <Tab value="creative" label="Ad strategy" />
            <Tab value="checklist" label="Launch checklist" />
          </Tabs>
        </Box>
      </DialogTitle>

      <DialogContent className="bg-slate-50/80" sx={{ p: { xs: 2, sm: 3 }, minWidth: 0, overflowX: "hidden" }}>
        {tab === "overview" && (
          <Stack spacing={2}>
            <div className="grid grid-cols-1 gap-4 md:grid-cols-12">
              <Card variant="outlined" className="rounded-xl md:col-span-7">
                <CardContent sx={{ p: 2.5 }}>
                  <DetailHeading icon={<TrackChangesRoundedIcon />} title="The business situation" description="Why this playbook exists" />
                  <Typography variant="body2" sx={{ lineHeight: 1.75 }}>{playbook.businessScenario}</Typography>
                  <div
                    className="mt-4 rounded-lg bg-slate-50 p-3.5"
                    style={{ borderLeft: `3px solid ${accent}` }}
                  >
                    <Typography variant="caption" fontWeight={700} color="text.secondary" sx={{ letterSpacing: "0.06em" }}>
                      BEST SUITED FOR
                    </Typography>
                    <Typography variant="body2" sx={{ mt: 0.5, lineHeight: 1.65 }}>{playbook.bestFor}</Typography>
                  </div>
                </CardContent>
              </Card>
              <Card variant="outlined" className="rounded-xl md:col-span-5">
                <CardContent sx={{ p: 2.5 }}>
                  <DetailHeading icon={<InsightsRoundedIcon />} title="What success looks like" />
                  <Typography variant="caption" color="text.secondary" fontWeight={700}>PRIMARY CONVERSION</Typography>
                  <Typography variant="body2" fontWeight={700} sx={{ mt: 0.5 }}>{playbook.primaryConversion}</Typography>
                  <Divider sx={{ my: 1.5 }} />
                  <Typography variant="caption" color="text.secondary" fontWeight={700}>QUALITY SIGNALS</Typography>
                  <Box sx={{ mt: 0.75 }}><Bullets items={playbook.qualitySignals} /></Box>
                </CardContent>
              </Card>
            </div>

            <Card variant="outlined" className="rounded-xl">
              <CardContent sx={{ p: 2.5 }}>
                <DetailHeading icon={<ArrowForwardRoundedIcon />} title="Customer journey" description="The sequence this campaign should support" />
                <Typography variant="body2" sx={{ lineHeight: 1.8 }}>{playbook.customerJourney}</Typography>
              </CardContent>
            </Card>

            <Card variant="outlined" className="rounded-xl">
              <CardContent sx={{ p: 2.5 }}>
                <DetailHeading icon={<ChecklistRoundedIcon />} title="Landing-page essentials" description="What visitors should see after they click" />
                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                  {playbook.landingPageChecklist.map((item) => (
                    <div key={item} className="flex items-start gap-2.5 rounded-lg border border-slate-100 bg-slate-50/80 p-3">
                      <CheckCircleRoundedIcon color="success" sx={{ fontSize: 18, mt: 0.2, flexShrink: 0 }} />
                      <Typography variant="body2" color="text.secondary">{item}</Typography>
                    </div>
                  ))}
                </div>
              </CardContent>
            </Card>
          </Stack>
        )}

        {tab === "audience" && (
          <Stack spacing={2}>
            <Alert severity="info" sx={{ borderRadius: 2 }}>
              These customer-intent groups and example searches are for planning—they are not preselected audiences or automated keyword uploads.
            </Alert>
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              {playbook.intentSegments.map((segment, index) => (
                <Card key={segment.name} variant="outlined" className="h-full rounded-xl transition-shadow hover:shadow-sm">
                  <CardContent sx={{ p: 2.5 }}>
                    <div className="flex w-full items-center justify-between">
                      <Chip
                        size="small"
                        color="primary"
                        variant="outlined"
                        label={`INTENT ${String(index + 1).padStart(2, "0")}`}
                        sx={{ fontWeight: 700 }}
                      />
                      <HubRoundedIcon color="action" fontSize="small" />
                    </div>
                    <Typography variant="h6" fontWeight={700} sx={{ mt: 1.5, fontSize: "1.05rem" }}>
                      {segment.name}
                    </Typography>
                    <Typography variant="body2" color="text.secondary" sx={{ mt: 0.75, lineHeight: 1.7 }}>
                      {segment.intent}
                    </Typography>
                    <Divider sx={{ my: 1.5 }} />
                    <Typography variant="caption" fontWeight={700} color="text.secondary">EXAMPLE SEARCHES</Typography>
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {segment.exampleSearches.map((query) => (
                        <Chip key={query} size="small" label={query} variant="outlined" sx={{ maxWidth: "100%", bgcolor: "action.hover" }} />
                      ))}
                    </div>
                    <Typography variant="caption" fontWeight={700} color="text.secondary" sx={{ display: "block", mt: 1.75 }}>
                      MESSAGE ANGLE
                    </Typography>
                    <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>{segment.messageAngle}</Typography>
                    {segment.negativeKeywordThemes?.length ? (
                      <div className="mt-3 rounded-lg border border-amber-200/70 bg-amber-50/70 p-2.5">
                        <Typography variant="body2" color="text.secondary">
                          <strong>Review excluding:</strong> {segment.negativeKeywordThemes.join(", ")}
                        </Typography>
                      </div>
                    ) : null}
                  </CardContent>
                </Card>
              ))}
            </div>
          </Stack>
        )}

        {tab === "creative" && (
          <Stack spacing={2.5}>
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              <Card variant="outlined" className="rounded-xl">
                <CardContent sx={{ p: 2.5 }}>
                  <DetailHeading icon={<LightbulbOutlinedIcon />} title="Creative angles" description="Different ways to frame the offer" />
                  <Bullets items={playbook.creativeAngles} />
                </CardContent>
              </Card>
              <Card variant="outlined" className="rounded-xl">
                <CardContent sx={{ p: 2.5 }}>
                  <DetailHeading icon={<InsightsRoundedIcon />} title="Experiments to run" description="Practical ideas to test" />
                  <Bullets items={playbook.experiments} />
                </CardContent>
              </Card>
            </div>

            <div>
              <Typography variant="h6" fontWeight={700}>Platform-specific recipe</Typography>
              <Typography variant="body2" color="text.secondary" sx={{ mt: 0.25 }}>
                Each platform keeps its own structure and copy suggestions.
              </Typography>
            </div>

            <Stack spacing={1.5}>
              {providers.map((provider) => {
                const recipe = template.providers[provider];
                if (!recipe) return null;
                const isGoogle = provider === "googleAds";
                return (
                  <Card key={provider} variant="outlined" className="rounded-xl">
                    <CardContent sx={{ p: 2.5 }}>
                      <div className="flex w-full flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          {isGoogle ? <SearchRoundedIcon color="primary" /> : <FacebookRoundedIcon color="primary" />}
                          <Typography fontWeight={700}>{isGoogle ? "Google Ads · Search" : "Meta Ads · Single image"}</Typography>
                        </div>
                        <CoverageChip status={recipe.sourceCoverage} />
                      </div>
                      <Typography variant="body2" color="text.secondary" sx={{ mt: 1, lineHeight: 1.7 }}>
                        {recipe.readinessNote}
                      </Typography>
                      <div className="mt-4 grid grid-cols-1 gap-5 md:grid-cols-2">
                        <div>
                          <Typography variant="caption" fontWeight={700} color="text.secondary">SUGGESTED HEADLINES</Typography>
                          <Box sx={{ mt: 0.75 }}><Bullets items={recipe.creative.headlines} /></Box>
                          <Typography variant="caption" fontWeight={700} color="text.secondary" sx={{ display: "block", mt: 1.5 }}>
                            DESCRIPTIONS / PRIMARY TEXT
                          </Typography>
                          <Box sx={{ mt: 0.75 }}>
                            <Bullets items={[...recipe.creative.descriptions, ...(recipe.creative.primaryTexts ?? [])]} />
                          </Box>
                        </div>
                        <div>
                          {recipe.creative.keywordThemes?.length ? (
                            <>
                              <Typography variant="caption" fontWeight={700} color="text.secondary">KEYWORD THEMES</Typography>
                              <Box sx={{ mt: 0.75 }}><Bullets items={recipe.creative.keywordThemes} /></Box>
                            </>
                          ) : null}
                          {recipe.creative.callToActionSuggestions?.length ? (
                            <>
                              <Typography variant="caption" fontWeight={700} color="text.secondary" sx={{ display: "block", mt: 1.5 }}>
                                CALL-TO-ACTION IDEAS
                              </Typography>
                              <div className="mt-1.5 flex flex-wrap gap-1.5">
                                {recipe.creative.callToActionSuggestions.map((action) => (
                                  <Chip key={action} size="small" label={action} sx={{ fontWeight: 600 }} />
                                ))}
                              </div>
                            </>
                          ) : null}
                          {recipe.creative.creativeDirection && (
                            <Alert severity="info" sx={{ mt: 1.5, borderRadius: 2 }}>
                              {recipe.creative.creativeDirection}
                            </Alert>
                          )}
                        </div>
                      </div>
                    </CardContent>
                  </Card>
                );
              })}
            </Stack>
          </Stack>
        )}

        {tab === "checklist" && (
          <Stack spacing={2}>
            <Alert severity="warning" icon={<FactCheckOutlinedIcon />} sx={{ borderRadius: 2 }}>
              Review every business claim and platform requirement. This preview does not create, publish, or activate a campaign.
            </Alert>
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              <Card variant="outlined" className="rounded-xl">
                <CardContent sx={{ p: 2.5 }}>
                  <DetailHeading icon={<ChecklistRoundedIcon />} title="Your business inputs" description="Details you must provide and verify" />
                  <Bullets items={template.requiredUserInputs} />
                </CardContent>
              </Card>
              <Card variant="outlined" className="rounded-xl">
                <CardContent sx={{ p: 2.5 }}>
                  <DetailHeading icon={<CampaignOutlinedIcon />} title="Connected account resources" description="Selected from your own ad accounts" />
                  <Bullets items={template.requiredAccountResources} />
                </CardContent>
              </Card>
            </div>
            <Card variant="outlined" className="rounded-xl border-amber-300">
              <CardContent sx={{ p: 2.5 }}>
                <DetailHeading icon={<FactCheckOutlinedIcon color="warning" />} title="Mistakes to avoid" />
                <Bullets items={playbook.avoid} />
              </CardContent>
            </Card>
            {template.warnings.length > 0 && (
              <Alert severity="info" sx={{ borderRadius: 2 }}>
                <Bullets items={template.warnings} />
              </Alert>
            )}
          </Stack>
        )}
      </DialogContent>

      <DialogActions className="border-t border-slate-200 bg-white px-4 py-3.5 sm:px-6" sx={{ justifyContent: "space-between" }}>
        <Typography variant="caption" color="text.secondary" sx={{ display: { xs: "none", sm: "block" } }}>
          Planning guidance only · no campaign is created or published
        </Typography>
        <div className="flex items-center gap-2">
          <Button
            component={Link}
            href="/dashboard/campaigns/new"
            variant="outlined"
            sx={{ borderRadius: 2, px: 2, textTransform: "none", fontWeight: 600 }}
          >
            Start a campaign
          </Button>
          <Button
            onClick={onClose}
            variant="contained"
            disableElevation
            sx={{ borderRadius: 2, px: 2.5, textTransform: "none", fontWeight: 600 }}
          >
            Done reviewing
          </Button>
        </div>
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
  const [starterContext, setStarterContext] = useState<{ id: string; name: string } | null>(null);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const starterId = params.get("starterId");
    const starterName = params.get("starterName");
    if (!starterId || !starterName) return;

    const selectedIndustry = CAMPAIGN_TEMPLATE_INDUSTRIES.find((item) => item.value === params.get("industry"));
    const selectedGoal = GOALS.find((item) => item.value === params.get("goal"));
    const selectedProvider = params.get("provider");

    if (selectedIndustry) setIndustry(selectedIndustry.value);
    if (selectedGoal) setGoal(selectedGoal.value);
    if (selectedProvider === "googleAds" || selectedProvider === "metaAds" || selectedProvider === "BOTH") {
      setProviderChoice(selectedProvider);
    }
    if (selectedIndustry && selectedGoal) {
      setStarterContext({ id: starterId, name: starterName });
      setStep("PLATFORM");
    }
  }, []);

  const totalPlaybooks = useMemo(() => getCampaignTemplates({}).length, []);

  const industryCounts = useMemo(
    () =>
      Object.fromEntries(
        CAMPAIGN_TEMPLATE_INDUSTRIES.map((item) => [
          item.value,
          getCampaignTemplates({ industry: item.value }).length,
        ]),
      ) as Record<CampaignTemplateIndustry, number>,
    [],
  );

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
    if (sortBy === "az") {
      return [...filtered].sort((a, b) => a.name.localeCompare(b.name));
    }
    return filtered;
  }, [matchingTemplates, galleryQuery, sortBy]);

  const goalOptions = useMemo(
    () =>
      GOALS
        .map((item) => ({
          ...item,
          count: industry ? getCampaignTemplates({ industry, businessGoal: item.value }).length : 0,
        }))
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
  const stepSubtitle: Record<FlowStep, string> = {
    INDUSTRY: "We'll tailor the playbooks to how customers discover and choose businesses in your space.",
    GOAL: "Choose the outcome you care about most. Each goal filters playbooks to a tailored campaign approach.",
    PLATFORM: "Select where you want to advertise. AdSyntra keeps each platform's campaign structure separate.",
    GALLERY: "Explore a playbook before using it. Search by customer need, product type, or campaign situation.",
  };

  return (
    <Container
      maxWidth="xl"
      sx={{
        width: "100%",
        minWidth: 0,
        boxSizing: "border-box",
        py: { xs: 2, md: 3.5 },
        px: { xs: 1.5, sm: 3 },
      }}
    >
      <div className="flex flex-col gap-5">
        {/* Production SaaS Page Header */}
        <div className="relative overflow-hidden rounded-2xl border border-slate-200/80 bg-gradient-to-r from-white via-white to-blue-50/70 p-5 shadow-sm sm:p-6">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div className="max-w-2xl">
              <div className="mb-2 inline-flex items-center gap-1.5 rounded-full bg-blue-50 px-2.5 py-1 text-blue-700 ring-1 ring-blue-600/15">
                <AutoAwesomeRoundedIcon sx={{ fontSize: 14 }} />
                <span className="text-[11px] font-bold tracking-wider">CAMPAIGN PLAYBOOKS</span>
              </div>
              <Typography
                variant="h4"
                fontWeight={700}
                className="text-slate-900"
                sx={{ letterSpacing: "-0.025em", lineHeight: 1.2 }}
              >
                Better campaigns start with a better plan
              </Typography>
              <Typography variant="body2" color="text.secondary" sx={{ mt: 0.75, lineHeight: 1.6 }}>
                Pick your business and goal to explore practical playbooks with customer intent, landing-page checklists, and platform-specific ad ideas.
              </Typography>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-white/90 px-3 py-1.5 text-xs font-semibold text-slate-700 shadow-sm">
                <AutoAwesomeRoundedIcon className="text-blue-600" sx={{ fontSize: 15 }} />
                <span>{totalPlaybooks} curated {totalPlaybooks === 1 ? "playbook" : "playbooks"}</span>
              </div>
              <div className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-white/90 px-3 py-1.5 text-xs font-semibold text-slate-700 shadow-sm">
                <HubRoundedIcon className="text-blue-600" sx={{ fontSize: 15 }} />
                <span>2 ad platforms</span>
              </div>
            </div>
          </div>
        </div>

        {starterContext && (
          <Alert
            severity="info"
            variant="outlined"
            action={
              <Button
                component={Link}
                href="/dashboard/business-kit"
                color="inherit"
                size="small"
                sx={{ whiteSpace: "nowrap" }}
              >
                Business Kit
              </Button>
            }
          >
            <strong>Starting from {starterContext.name}.</strong> We have carried your business type, goal and preferred platform into this playbook flow. Review the platform choice, then choose a detailed strategy.
          </Alert>
        )}

        {/* Main Wizard Card */}
        <Card
          variant="outlined"
          className="overflow-hidden rounded-2xl border-slate-200 bg-white shadow-sm"
        >
          {/* Full-Width Horizontal Stepper Bar */}
          <div className="grid grid-cols-2 gap-2 border-b border-slate-200 bg-slate-50/90 px-4 py-3 sm:px-7 md:grid-cols-4">
            {STEPS.map((item, index) => {
              const active = item.value === step;
              const completed = index < stepNumber - 1;
              const canRevisit = index < stepNumber;
              return (
                <button
                  key={item.value}
                  type="button"
                  disabled={!canRevisit}
                  aria-current={active ? "step" : undefined}
                  onClick={() => setStep(item.value)}
                  className={[
                    "flex items-center gap-3 rounded-xl px-3 py-2 text-left transition-all duration-150",
                    active
                      ? "bg-white shadow-sm ring-1 ring-slate-200"
                      : canRevisit
                        ? "hover:bg-white/80 cursor-pointer"
                        : "cursor-not-allowed opacity-50",
                  ].join(" ")}
                >
                  {completed ? (
                    <CheckCircleRoundedIcon color="success" sx={{ fontSize: 21, flexShrink: 0 }} />
                  ) : (
                    <span
                      className={[
                        "grid h-6 w-6 shrink-0 place-items-center rounded-full text-xs font-bold transition-colors",
                        active ? "bg-blue-600 text-white shadow-sm" : "bg-slate-200/80 text-slate-600",
                      ].join(" ")}
                    >
                      {index + 1}
                    </span>
                  )}
                  <div className="min-w-0">
                    <span
                      className={[
                        "block text-[11px] font-semibold leading-tight",
                        active ? "text-blue-600" : "text-slate-500",
                      ].join(" ")}
                    >
                      Step {index + 1}
                    </span>
                    <span
                      className={[
                        "block truncate text-sm leading-tight",
                        active ? "font-bold text-slate-900" : "font-semibold text-slate-700",
                      ].join(" ")}
                    >
                      {item.label}
                    </span>
                  </div>
                </button>
              );
            })}
          </div>

          {/* Active Step Body */}
          <CardContent sx={{ p: { xs: 2.5, sm: 3.5 } }}>
            <div className="mb-6">
              <Typography variant="h5" fontWeight={700} className="text-slate-900" sx={{ letterSpacing: "-0.02em" }}>
                {stepTitle[step]}
              </Typography>
              <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>
                {stepSubtitle[step]}
              </Typography>
            </div>

            {/* Step 1: Industry */}
            {step === "INDUSTRY" && (
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {CAMPAIGN_TEMPLATE_INDUSTRIES.map((item) => {
                  const Icon = INDUSTRY_ICONS[item.value];
                  const accent = INDUSTRY_ACCENTS[item.value];
                  const count = industryCounts[item.value] ?? 0;
                  const unavailable = count === 0;
                  const selected = industry === item.value;
                  return (
                    <Card
                      key={item.value}
                      elevation={0}
                      className={optionCardClassName(selected, unavailable)}
                      sx={{ border: "none", bgcolor: "transparent" }}
                    >
                      <CardActionArea
                        disabled={unavailable}
                        aria-pressed={selected}
                        onClick={() => {
                          if (item.value !== industry) {
                            setIndustry(item.value);
                            setGoal(null);
                          }
                        }}
                        sx={cardActionAreaSx}
                      >
                        <CardContent sx={{ p: 2.5, width: "100%", height: "100%", display: "flex", flexDirection: "column", gap: 1.75 }}>
                          <div className="flex w-full items-center justify-between">
                            <Box
                              className="transition-transform duration-200 group-hover:scale-105"
                              sx={{
                                width: 42,
                                height: 42,
                                display: "grid",
                                placeItems: "center",
                                borderRadius: 2,
                                bgcolor: selected ? "primary.main" : alpha(accent, 0.1),
                                color: selected ? "#fff" : accent,
                              }}
                            >
                              <Icon fontSize="small" />
                            </Box>
                            {selected ? (
                              <span className="inline-flex items-center gap-1 rounded-full bg-blue-100/80 px-2 py-0.5 text-[11px] font-semibold text-blue-700">
                                <CheckCircleRoundedIcon sx={{ fontSize: 14 }} />
                                Selected
                              </span>
                            ) : (
                              <span className="h-5 w-5 rounded-full border border-slate-300 transition-colors group-hover:border-blue-400" />
                            )}
                          </div>

                          <div className="flex-1">
                            <Typography fontWeight={700} variant="subtitle1" className="text-slate-900" sx={{ lineHeight: 1.3 }}>
                              {item.label}
                            </Typography>
                            <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5, lineHeight: 1.55 }}>
                              {item.description}
                            </Typography>
                          </div>

                          <div className="flex w-full items-center justify-between border-t border-slate-100 pt-3">
                            <Typography variant="caption" color={selected ? "primary.main" : "text.secondary"} fontWeight={600}>
                              {count ? `${count} ${count === 1 ? "playbook" : "playbooks"}` : "Coming soon"}
                            </Typography>
                            <ArrowForwardRoundedIcon
                              className="transition-transform duration-200 group-hover:translate-x-1"
                              sx={{ fontSize: 16, color: selected ? "primary.main" : "text.disabled" }}
                            />
                          </div>
                        </CardContent>
                      </CardActionArea>
                    </Card>
                  );
                })}
              </div>
            )}

            {/* Step 2: Goal */}
            {step === "GOAL" && (
              <Stack spacing={2}>
                <div className="flex w-full flex-wrap items-center justify-between gap-2">
                  <Chip icon={<CheckCircleRoundedIcon />} color="primary" label={selectedIndustry?.label ?? industry} variant="outlined" sx={{ fontWeight: 600 }} />
                  <Button size="small" startIcon={<ArrowBackRoundedIcon />} onClick={() => setStep("INDUSTRY")} sx={{ textTransform: "none", fontWeight: 600 }}>
                    Change business type
                  </Button>
                </div>

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                  {goalOptions.map(({ value, label, description, Icon, count }) => {
                    const selected = goal === value;
                    return (
                      <Card
                        key={value}
                        elevation={0}
                        className={optionCardClassName(selected, count === 0)}
                        sx={{ border: "none", bgcolor: "transparent" }}
                      >
                        <CardActionArea
                          disabled={count === 0}
                          aria-pressed={selected}
                          onClick={() => setGoal(value)}
                          sx={cardActionAreaSx}
                        >
                          <CardContent sx={{ p: 2.5, width: "100%", height: "100%", display: "flex", flexDirection: "column", gap: 1.75 }}>
                            <div className="flex w-full items-center justify-between">
                              <Box
                                className="transition-transform duration-200 group-hover:scale-105"
                                sx={{
                                  width: 42,
                                  height: 42,
                                  display: "grid",
                                  placeItems: "center",
                                  borderRadius: 2,
                                  bgcolor: selected ? "primary.main" : (theme) => alpha(theme.palette.primary.main, 0.1),
                                  color: selected ? "#fff" : "primary.main",
                                }}
                              >
                                <Icon fontSize="small" />
                              </Box>
                              {selected ? (
                                <span className="inline-flex items-center gap-1 rounded-full bg-blue-100/80 px-2 py-0.5 text-[11px] font-semibold text-blue-700">
                                  <CheckCircleRoundedIcon sx={{ fontSize: 14 }} />
                                  Selected
                                </span>
                              ) : (
                                <span className="h-5 w-5 rounded-full border border-slate-300 transition-colors group-hover:border-blue-400" />
                              )}
                            </div>

                            <div className="flex-1">
                              <Typography fontWeight={700} variant="subtitle1" className="text-slate-900" sx={{ lineHeight: 1.3 }}>
                                {label}
                              </Typography>
                              <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5, lineHeight: 1.55 }}>
                                {description}
                              </Typography>
                            </div>

                            <div className="flex w-full items-center justify-between border-t border-slate-100 pt-3">
                              <Typography variant="caption" color={selected ? "primary.main" : "text.secondary"} fontWeight={600}>
                                {count ? `${count} matching ${count === 1 ? "playbook" : "playbooks"}` : "Coming soon"}
                              </Typography>
                              <ArrowForwardRoundedIcon
                                className="transition-transform duration-200 group-hover:translate-x-1"
                                sx={{ fontSize: 16, color: selected ? "primary.main" : "text.disabled" }}
                              />
                            </div>
                          </CardContent>
                        </CardActionArea>
                      </Card>
                    );
                  })}
                </div>
              </Stack>
            )}

            {/* Step 3: Platform */}
            {step === "PLATFORM" && (
              <Stack spacing={2}>
                <div className="flex w-full flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <Chip size="small" color="primary" variant="outlined" label={selectedIndustry?.label ?? industry} sx={{ fontWeight: 600 }} />
                    <Chip size="small" label={goal ? GOAL_LABEL_MAP[goal] : ""} variant="outlined" sx={{ fontWeight: 600 }} />
                  </div>
                  <Button size="small" startIcon={<ArrowBackRoundedIcon />} onClick={() => setStep("GOAL")} sx={{ textTransform: "none", fontWeight: 600 }}>
                    Change goal
                  </Button>
                </div>

                <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
                  {PROVIDERS.map(({ value, label, description, Icon, note }) => {
                    const selected = providerChoice === value;
                    const isPartial = value !== "googleAds";
                    const unavailable = providerCounts[value] === 0;
                    return (
                      <Card
                        key={value}
                        elevation={0}
                        className={optionCardClassName(selected, unavailable)}
                        sx={{ border: "none", bgcolor: "transparent" }}
                      >
                        <CardActionArea
                          disabled={unavailable}
                          aria-pressed={selected}
                          onClick={() => setProviderChoice(value)}
                          sx={cardActionAreaSx}
                        >
                          <CardContent sx={{ p: 2.5, width: "100%", height: "100%", display: "flex", flexDirection: "column", gap: 1.75 }}>
                            <div className="flex w-full items-center justify-between">
                              <Box
                                className="transition-transform duration-200 group-hover:scale-105"
                                sx={{
                                  width: 44,
                                  height: 44,
                                  display: "grid",
                                  placeItems: "center",
                                  borderRadius: 2,
                                  bgcolor: selected ? "primary.main" : (theme) => alpha(theme.palette.primary.main, 0.1),
                                  color: selected ? "#fff" : "primary.main",
                                }}
                              >
                                <Icon />
                              </Box>
                              {selected ? (
                                <span className="inline-flex items-center gap-1 rounded-full bg-blue-100/80 px-2 py-0.5 text-[11px] font-semibold text-blue-700">
                                  <CheckCircleRoundedIcon sx={{ fontSize: 14 }} />
                                  Selected
                                </span>
                              ) : (
                                <span className="h-5 w-5 rounded-full border border-slate-300 transition-colors group-hover:border-blue-400" />
                              )}
                            </div>

                            <div className="flex-1">
                              <Typography variant="subtitle1" fontWeight={700} className="text-slate-900">{label}</Typography>
                              <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5, lineHeight: 1.6 }}>
                                {description}
                              </Typography>
                            </div>

                            <div className="w-full border-t border-slate-100 pt-3">
                              <Chip
                                size="small"
                                color={unavailable ? "default" : isPartial ? "warning" : "success"}
                                variant="outlined"
                                label={unavailable ? "No playbook for this platform yet" : note}
                                sx={{ fontWeight: 600 }}
                              />
                            </div>
                          </CardContent>
                        </CardActionArea>
                      </Card>
                    );
                  })}
                </div>

                {providerChoice !== "googleAds" && (
                  <Alert severity="warning" sx={{ borderRadius: 2 }}>
                    Meta campaign launch is currently in preview. You can explore the full strategy, creative angles, and copy ideas here before setting up your campaign.
                  </Alert>
                )}
              </Stack>
            )}

            {/* Step 4: Gallery */}
            {step === "GALLERY" && (
              <Stack spacing={2.5}>
                <div className="flex w-full flex-wrap items-center justify-between gap-3">
                  <div className="flex flex-wrap gap-1.5">
                    <Chip size="small" color="primary" variant="outlined" label={selectedIndustry?.label ?? industry} sx={{ fontWeight: 600 }} />
                    <Chip size="small" variant="outlined" label={goal ? GOAL_LABEL_MAP[goal] : ""} sx={{ fontWeight: 600 }} />
                    <Chip size="small" variant="outlined" label={PROVIDER_LABEL_MAP[providerChoice]} sx={{ fontWeight: 600 }} />
                  </div>
                  <Button
                    size="small"
                    startIcon={<ArrowBackRoundedIcon />}
                    onClick={() => setStep("PLATFORM")}
                    sx={{ textTransform: "none", fontWeight: 600 }}
                  >
                    Change platform
                  </Button>
                </div>

                {providerChoice !== "googleAds" && (
                  <Alert severity="warning" sx={{ borderRadius: 2 }}>
                    Meta playbooks are strategy and creative previews only—selecting one here will not launch a live Meta campaign.
                  </Alert>
                )}

                {/* Search & Sort Toolbar */}
                <div className="flex w-full flex-col gap-3 sm:flex-row sm:items-center">
                  <TextField
                    value={galleryQuery}
                    onChange={(event) => setGalleryQuery(event.target.value)}
                    size="small"
                    fullWidth
                    placeholder="Search playbooks, intent, or use cases..."
                    slotProps={{
                      htmlInput: { "aria-label": "Search campaign playbooks" },
                      input: {
                        startAdornment: (
                          <InputAdornment position="start">
                            <SearchRoundedIcon color="action" />
                          </InputAdornment>
                        ),
                        endAdornment: galleryQuery ? (
                          <InputAdornment position="end">
                            <IconButton size="small" aria-label="Clear search" onClick={() => setGalleryQuery("")}>
                              <CloseRoundedIcon fontSize="small" />
                            </IconButton>
                          </InputAdornment>
                        ) : null,
                      },
                    }}
                    sx={{ minWidth: 0, "& .MuiOutlinedInput-root": { borderRadius: 2, bgcolor: "background.paper" } }}
                  />
                  <FormControl size="small" className="w-full sm:w-52 shrink-0">
                    <Select
                      value={sortBy}
                      onChange={(event) => setSortBy(event.target.value as SortBy)}
                      displayEmpty
                      startAdornment={<InputAdornment position="start"><FilterListRoundedIcon fontSize="small" /></InputAdornment>}
                      sx={{ borderRadius: 2 }}
                      inputProps={{ "aria-label": "Sort playbooks" }}
                    >
                      <MenuItem value="recommended">Recommended</MenuItem>
                      <MenuItem value="az">Name: A to Z</MenuItem>
                    </Select>
                  </FormControl>
                </div>

                <div className="flex items-center gap-1.5">
                  <Typography variant="body2" fontWeight={700}>
                    {visibleTemplates.length} {visibleTemplates.length === 1 ? "playbook" : "playbooks"}
                  </Typography>
                  <Typography variant="caption" color="text.secondary">
                    matched to your choices
                  </Typography>
                </div>

                {visibleTemplates.length ? (
                  <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
                    {visibleTemplates.map((template) => {
                      const Icon = INDUSTRY_ICONS[template.industry];
                      const accent = INDUSTRY_ACCENTS[template.industry];
                      return (
                        <Card
                          key={template.id}
                          elevation={0}
                          className="group flex h-full flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm transition-all duration-200 hover:-translate-y-0.5 hover:border-blue-400 hover:shadow-md"
                          sx={{ border: "none", bgcolor: "transparent" }}
                        >
                          <div className="h-1 w-full" style={{ backgroundColor: accent }} />
                          <CardContent sx={{ p: 2.5, height: "100%", display: "flex", flexDirection: "column", gap: 1.75 }}>
                            <div className="flex w-full items-start justify-between gap-3">
                              <div className="min-w-0">
                                <div className="mb-2 flex flex-wrap gap-1.5">
                                  {template.tags.slice(0, 2).map((tag) => (
                                    <Chip key={tag} size="small" label={tag} sx={{ bgcolor: "action.hover", fontWeight: 600 }} />
                                  ))}
                                </div>
                                <Typography variant="h6" fontWeight={700} className="text-slate-900" sx={{ lineHeight: 1.3, letterSpacing: "-0.015em" }}>
                                  {template.name}
                                </Typography>
                              </div>
                              <Box
                                className="transition-transform duration-200 group-hover:scale-105"
                                sx={{
                                  width: 40,
                                  height: 40,
                                  flexShrink: 0,
                                  display: "grid",
                                  placeItems: "center",
                                  borderRadius: 2,
                                  bgcolor: alpha(accent, 0.1),
                                  color: accent,
                                }}
                              >
                                <Icon fontSize="small" />
                              </Box>
                            </div>

                            <Typography variant="body2" color="text.secondary" sx={{ lineHeight: 1.65 }}>
                              {template.description}
                            </Typography>

                            <div
                              className="flex-1 rounded-lg bg-slate-50 p-3.5"
                              style={{ borderLeft: `3px solid ${accent}` }}
                            >
                              <Typography variant="caption" fontWeight={700} sx={{ color: accent, letterSpacing: "0.06em" }}>
                                BEST FOR
                              </Typography>
                              <Typography variant="body2" fontWeight={500} sx={{ mt: 0.35, lineHeight: 1.6 }}>
                                {template.playbook.bestFor}
                              </Typography>
                            </div>

                            <div className="flex flex-wrap gap-1.5">
                              <Chip size="small" icon={<HubRoundedIcon />} label={`${template.playbook.intentSegments.length} intent segments`} variant="outlined" />
                              <Chip size="small" icon={<ChecklistRoundedIcon />} label={`${template.playbook.landingPageChecklist.length} landing checks`} variant="outlined" />
                              <Chip size="small" icon={<LightbulbOutlinedIcon />} label={`${template.playbook.experiments.length} tests`} variant="outlined" />
                            </div>

                            <Divider />

                            <div className="mt-auto flex w-full flex-wrap items-center justify-between gap-3">
                              <div className="flex flex-wrap gap-1.5">
                                {providerFilter(providerChoice).map((provider) => {
                                  const recipe = template.providers[provider];
                                  if (!recipe) return null;
                                  return <CoverageChip key={provider} status={recipe.sourceCoverage} />;
                                })}
                              </div>
                              <Button
                                variant="contained"
                                disableElevation
                                endIcon={<ArrowForwardRoundedIcon className="transition-transform duration-200 group-hover:translate-x-0.5" />}
                                onClick={() => setPreviewTemplate(template)}
                                sx={{ borderRadius: 2, px: 2, textTransform: "none", fontWeight: 600 }}
                              >
                                Explore playbook
                              </Button>
                            </div>
                          </CardContent>
                        </Card>
                      );
                    })}
                  </div>
                ) : (
                  <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50/50 px-4 py-10 text-center">
                    <SearchRoundedIcon sx={{ fontSize: 38, color: "text.disabled" }} />
                    <Typography variant="h6" fontWeight={700} sx={{ mt: 1 }}>
                      {matchingTemplates.length === 0 ? "No reviewed playbook for this combination yet" : "No playbooks found"}
                    </Typography>
                    <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5, maxWidth: 460, mx: "auto" }}>
                      {matchingTemplates.length === 0
                        ? "We only publish playbooks that have been reviewed. Try a different goal or platform, or start from scratch."
                        : "Try another search term or clear your search to see all matching playbooks."}
                    </Typography>
                    {matchingTemplates.length === 0 ? (
                      <div className="mt-4 flex flex-wrap justify-center gap-2">
                        <Button variant="outlined" onClick={() => setStep("GOAL")} sx={{ borderRadius: 2, textTransform: "none", fontWeight: 600 }}>
                          Change goal
                        </Button>
                        <Button variant="outlined" onClick={() => setStep("PLATFORM")} sx={{ borderRadius: 2, textTransform: "none", fontWeight: 600 }}>
                          Change platform
                        </Button>
                        <Button component={Link} href="/dashboard/campaigns/new" variant="contained" disableElevation sx={{ borderRadius: 2, textTransform: "none", fontWeight: 600 }}>
                          Start from scratch
                        </Button>
                      </div>
                    ) : (
                      <Button onClick={() => setGalleryQuery("")} sx={{ mt: 1.5, textTransform: "none", fontWeight: 600 }}>
                        Clear search
                      </Button>
                    )}
                  </div>
                )}
              </Stack>
            )}
          </CardContent>

          {/* Clean Production Wizard Footer Bar */}
          <div className="flex w-full flex-col-reverse items-stretch justify-between gap-3 border-t border-slate-200 bg-slate-50/90 px-5 py-4 sm:flex-row sm:items-center sm:px-7">
            <Button
              component={Link}
              href="/dashboard/campaigns/new"
              variant="text"
              color="inherit"
              sx={{ textTransform: "none", fontWeight: 600, color: "text.secondary" }}
            >
              Start from scratch instead
            </Button>

            <div className="flex flex-wrap items-center justify-end gap-2">
              {step !== "INDUSTRY" && (
                <Button
                  variant="outlined"
                  color="inherit"
                  startIcon={<ArrowBackRoundedIcon />}
                  onClick={() => setStep(backStep[step])}
                  sx={{ borderRadius: 2, px: 2, textTransform: "none", fontWeight: 600, bgcolor: "background.paper" }}
                >
                  Back
                </Button>
              )}
              {step === "INDUSTRY" && (
                <Button
                  variant="contained"
                  disableElevation
                  disabled={!industry}
                  endIcon={<ArrowForwardRoundedIcon />}
                  onClick={() => setStep("GOAL")}
                  sx={{ borderRadius: 2, px: 2.5, textTransform: "none", fontWeight: 600 }}
                >
                  Continue
                </Button>
              )}
              {step === "GOAL" && (
                <Button
                  variant="contained"
                  disableElevation
                  disabled={!goal}
                  endIcon={<ArrowForwardRoundedIcon />}
                  onClick={() => setStep("PLATFORM")}
                  sx={{ borderRadius: 2, px: 2.5, textTransform: "none", fontWeight: 600 }}
                >
                  Choose platform
                </Button>
              )}
              {step === "PLATFORM" && (
                <Button
                  variant="contained"
                  disableElevation
                  disabled={providerCounts[providerChoice] === 0}
                  endIcon={<ArrowForwardRoundedIcon />}
                  onClick={() => {
                    setGalleryQuery("");
                    setSortBy("recommended");
                    setStep("GALLERY");
                  }}
                  sx={{ borderRadius: 2, px: 2.5, textTransform: "none", fontWeight: 600 }}
                >
                  Show playbooks
                </Button>
              )}
            </div>
          </div>
        </Card>

        <div className="flex items-center gap-2 px-1 text-slate-500">
          <CampaignOutlinedIcon fontSize="small" />
          <Typography variant="caption" sx={{ lineHeight: 1.5 }}>
            Playbooks provide strategy guidance, not guaranteed results. Budgets, schedules, targeting, and launch decisions remain under your control.
          </Typography>
        </div>
      </div>

      {previewTemplate && (
        <TemplatePreview
          key={previewTemplate.id}
          template={previewTemplate}
          providerChoice={providerChoice}
          onClose={() => setPreviewTemplate(null)}
        />
      )}
    </Container>
  );
}