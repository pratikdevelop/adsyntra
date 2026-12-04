"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  Chip,
  Container,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Divider,
  InputAdornment,
  Stack,
  TextField,
  Typography,
} from "@mui/material";
import SearchRoundedIcon from "@mui/icons-material/SearchRounded";
import ArrowForwardRoundedIcon from "@mui/icons-material/ArrowForwardRounded";
import ArrowBackRoundedIcon from "@mui/icons-material/ArrowBackRounded";
import AutoAwesomeRoundedIcon from "@mui/icons-material/AutoAwesomeRounded";
import BusinessRoundedIcon from "@mui/icons-material/BusinessRounded";
import GoogleIcon from "@mui/icons-material/Google";
import FacebookRoundedIcon from "@mui/icons-material/FacebookRounded";
import LanguageRoundedIcon from "@mui/icons-material/LanguageRounded";
import { fetchCampaignTemplates } from "@/lib/campaign-template-api";
import {
  CAMPAIGN_TEMPLATE_INDUSTRY_LABELS,
  type CampaignStarterTemplate,
  type CampaignTemplateIndustry,
  type CampaignTemplateObjective,
} from "@/features/campaign-template-picker/campaign-template-picker.types";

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

function TemplateCreativeArtwork({
  template,
  businessName,
  compact = false,
}: {
  template: CampaignStarterTemplate;
  businessName?: string;
  compact?: boolean;
}) {
  const creative = template.creative;
  const brand = businessName?.trim() || "[Brand Name]";

  return (
    <Box sx={{ borderRadius: 2.5, overflow: "hidden", border: "1px solid", borderColor: "divider" }}>
      <Box
        sx={{
          position: "relative",
          aspectRatio: "4 / 5",
          minHeight: compact ? 156 : 260,
          overflow: "hidden",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          p: compact ? 1.75 : 2.5,
          background: `linear-gradient(145deg, ${creative.backgroundColor} 0%, #ffffff 100%)`,
          color: creative.textColor,
        }}
      >
        <Box
          sx={{
            position: "absolute",
            width: compact ? "70%" : "74%",
            aspectRatio: "1",
            borderRadius: creative.layout === "PROPERTY_SHOWCASE" ? "28%" : "50%",
            right: compact ? "-20%" : "-13%",
            top: compact ? "12%" : "8%",
            background: `linear-gradient(135deg, ${creative.accentColor}55, ${creative.accentColor}18)`,
            transform: "rotate(-14deg)",
          }}
        />
        <Box
          sx={{
            position: "absolute",
            width: "48%",
            height: "34%",
            right: "13%",
            top: "24%",
            borderRadius: creative.layout === "PRODUCT_HERO" ? "18px" : "48% 48% 18px 18px",
            border: "1px solid",
            borderColor: `${creative.accentColor}70`,
            background: `linear-gradient(155deg, #ffffffbb, ${creative.accentColor}35)`,
            boxShadow: "0 18px 40px rgba(20,30,40,.10)",
            transform: "rotate(7deg)",
          }}
        />
        <Box sx={{ position: "relative", zIndex: 1 }}>
          <Typography sx={{ fontSize: compact ? 9 : 10, fontWeight: 900, letterSpacing: ".16em", textTransform: "uppercase" }}>
            {brand}
          </Typography>
          <Typography sx={{ mt: compact ? 1.6 : 2.5, maxWidth: "76%", fontSize: compact ? 18 : 27, lineHeight: 1.04, fontWeight: 900, letterSpacing: "-.04em" }}>
            {creative.overlayHeadline}
          </Typography>
          <Typography sx={{ mt: 0.8, maxWidth: "68%", fontSize: compact ? 9 : 12, lineHeight: 1.45, opacity: 0.78 }}>
            {creative.overlaySupport}
          </Typography>
        </Box>
        <Stack direction="row" alignItems="center" justifyContent="space-between" sx={{ position: "relative", zIndex: 1 }}>
          <Chip
            size="small"
            label={creative.cta}
            sx={{
              height: compact ? 22 : 28,
              borderRadius: 1.5,
              fontWeight: 800,
              fontSize: compact ? 9 : 11,
              color: "#fff",
              backgroundColor: creative.accentColor,
            }}
          />
          <Typography sx={{ fontSize: compact ? 8 : 9, fontWeight: 800, letterSpacing: ".12em", opacity: 0.7 }}>
            IMAGE CONCEPT
          </Typography>
        </Stack>
      </Box>
      <Box sx={{ px: 1.5, py: 1, backgroundColor: "background.paper" }}>
        <Typography variant="caption" fontWeight={800} display="block">
          {creative.formatLabel}
        </Typography>
        <Typography variant="caption" color="text.secondary">
          {creative.aspectRatio} · {creative.style}
        </Typography>
      </Box>
    </Box>
  );
}

function MetaFeedAdPreview({
  template,
  businessName,
}: {
  template: CampaignStarterTemplate;
  businessName?: string;
}) {
  return (
    <Box sx={{ width: "100%", maxWidth: 360, mx: "auto", border: "1px solid", borderColor: "divider", borderRadius: 3, overflow: "hidden", backgroundColor: "background.paper" }}>
      <Box sx={{ p: 1.75 }}>
        <Typography variant="caption" color="text.secondary" fontWeight={700}>
          META FEED AD PREVIEW
        </Typography>
        <Typography variant="body2" fontWeight={800} sx={{ mt: 0.5 }}>
          {businessName?.trim() || "[Brand Name]"}
        </Typography>
        <Typography variant="body2" sx={{ mt: 1, lineHeight: 1.55 }}>
          {template.metaPrimaryText}
        </Typography>
      </Box>
      <Box sx={{ px: 1.5 }}>
        <TemplateCreativeArtwork template={template} businessName={businessName} compact />
      </Box>
      <Box sx={{ p: 1.75 }}>
        <Typography variant="caption" color="text.secondary">
          {template.metaDescription}
        </Typography>
        <Typography variant="body2" fontWeight={900} sx={{ mt: 0.25 }}>
          {template.metaHeadline}
        </Typography>
        <Box sx={{ mt: 1.25, py: 1, px: 1.5, borderRadius: 1.5, backgroundColor: "action.hover", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <Typography variant="caption" color="text.secondary">Sponsored</Typography>
          <Typography variant="caption" fontWeight={900}>{template.creative.cta}</Typography>
        </Box>
      </Box>
    </Box>
  );
}

function GoogleSearchAdPreview({ template }: { template: CampaignStarterTemplate }) {
  return (
    <Box sx={{ border: "1px solid", borderColor: "divider", borderRadius: 3, p: 2 }}>
      <Typography variant="caption" color="text.secondary" fontWeight={800}>
        GOOGLE SEARCH AD PREVIEW
      </Typography>
      <Typography variant="caption" display="block" sx={{ mt: 1, color: "success.dark", fontWeight: 800 }}>
        Ad · {template.googleCampaignType.replace(/_/g, " ")}
      </Typography>
      <Typography sx={{ mt: 0.5, color: "primary.main", fontWeight: 700, fontSize: 17 }}>
        {template.googleHeadlines.slice(0, 3).join(" | ")}
      </Typography>
      <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5, lineHeight: 1.6 }}>
        {template.googleDescriptions.join(" ")}
      </Typography>
      <Typography variant="caption" color="text.secondary" display="block" sx={{ mt: 1 }}>
        Destination URL will be added in the campaign builder.
      </Typography>
    </Box>
  );
}

export default function CampaignTemplatePickerPage() {
  const router = useRouter();
  const [businessName, setBusinessName] = useState("");
  const [businessDescription, setBusinessDescription] = useState("");
  const [websiteUrl, setWebsiteUrl] = useState("");
  const [descriptionError, setDescriptionError] = useState("");
  const [urlError, setUrlError] = useState("");
  const [industry, setIndustry] = useState<CampaignTemplateIndustry | null>(null);
  const [industryLabel, setIndustryLabel] = useState("");
  const [objectiveFilter, setObjectiveFilter] = useState<CampaignTemplateObjective | "ALL">("ALL");
  const [query, setQuery] = useState("");
  const [templates, setTemplates] = useState<CampaignStarterTemplate[]>([]);
  const [loadingTemplates, setLoadingTemplates] = useState(false);
  const [catalogError, setCatalogError] = useState("");
  const [preview, setPreview] = useState<CampaignStarterTemplate | null>(null);
  const lastLoadedQueryKey = useRef("");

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
      } catch {
        setUrlError("Enter a valid website URL, including https://.");
        return;
      }
    }

    setLoadingTemplates(true);
    try {
      const result = await fetchCampaignTemplates({
        businessName: businessName.trim(),
        businessDescription: businessDescription.trim(),
      });
      lastLoadedQueryKey.current = JSON.stringify({ businessName: businessName.trim(), businessDescription: businessDescription.trim(), objective: "ALL", search: "" });
      setIndustry(result.matching.industry);
      setIndustryLabel(result.matching.industryLabel);
      setTemplates(result.templates);
    } catch (error) {
      setCatalogError(
        error instanceof Error ? error.message : "Unable to load campaign templates.",
      );
    } finally {
      setLoadingTemplates(false);
    }
  };

  useEffect(() => {
    if (!industry) return;

    const requestKey = JSON.stringify({ businessName: businessName.trim(), businessDescription: businessDescription.trim(), objective: objectiveFilter, search: query.trim() });
    if (lastLoadedQueryKey.current === requestKey) return;

    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      setLoadingTemplates(true);
      setCatalogError("");
      try {
        const result = await fetchCampaignTemplates({
          businessName: businessName.trim(),
          businessDescription: businessDescription.trim(),
          objective: objectiveFilter,
          query,
        }, controller.signal);

        if (!controller.signal.aborted) {
          lastLoadedQueryKey.current = requestKey;
          setIndustryLabel(result.matching.industryLabel);
          setTemplates(result.templates);
        }
      } catch (error) {
        if (!controller.signal.aborted) {
          setCatalogError(
            error instanceof Error ? error.message : "Unable to refresh campaign templates.",
          );
        }
      } finally {
        if (!controller.signal.aborted) setLoadingTemplates(false);
      }
    }, 250);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [industry, businessName, businessDescription, objectiveFilter, query]);

  const useTemplate = (item: CampaignStarterTemplate) => {
    const params = new URLSearchParams();
    params.set("fromTemplate", "1");
    params.set("templateId", item.id);
    params.set("templateName", item.name);
    params.set("industry", item.industry);
    params.set("objective", item.objective);
    params.set("providers", item.providers.join(","));
    params.set("campaignName", item.name + (businessName.trim() ? " - " + businessName.trim() : ""));
    params.set("businessName", businessName.trim());
    params.set("businessDescription", businessDescription.trim());
    params.set("websiteUrl", websiteUrl.trim());
    params.set("googleCampaignType", item.googleCampaignType);
    params.set("googlePerformanceGoal", item.googlePerformanceGoal);
    params.set("metaOptimizationGoal", item.metaOptimizationGoal);
    params.set("googleHeadlines", item.googleHeadlines.join("\n"));
    params.set("googleDescriptions", item.googleDescriptions.join("\n"));
    params.set("metaPrimaryText", item.metaPrimaryText);
    params.set("metaHeadline", item.metaHeadline);
    params.set("metaDescription", item.metaDescription);
    params.set("metaCreativeFormat", item.creative.format);
    params.set("metaCallToAction", item.creative.metaCallToAction);
    params.set(
      "creativePrompt",
      [
        item.creative.imagePrompt,
        businessName.trim() ? `Brand name: ${businessName.trim()}.` : "",
        `Business description from advertiser: ${businessDescription.trim()}`,
        "Keep the actual product or service accurate to this business. Do not invent prices, discounts, guarantees, awards or customer claims.",
      ].filter(Boolean).join("\n").slice(0, 2000),
    );
    params.set("creativeStyle", item.creative.style);
    params.set("creativeAspectRatio", item.creative.aspectRatio);
    params.set("googleCreativeAspectRatio", item.creative.googleAspectRatio);
    router.push("/dashboard/campaigns/new?" + params.toString());
  };

  if (!industry) {
    return (
      <Container maxWidth="md" sx={{ py: { xs: 3, md: 6 }, px: { xs: 1.5, sm: 3 } }}>
        <Button
          onClick={() => router.push("/dashboard/campaigns")}
          color="inherit"
          startIcon={<ArrowBackRoundedIcon />}
          sx={{ mb: 2 }}
        >
          Back to campaigns
        </Button>
        <Card variant="outlined" sx={{ borderRadius: 4 }}>
          <CardContent sx={{ p: { xs: 2.5, md: 4 } }}>
            <Chip icon={<AutoAwesomeRoundedIcon />} label="TEMPLATE FINDER" color="primary" size="small" sx={{ mb: 2 }} />
            <Typography variant="h4" fontWeight={800} sx={{ letterSpacing: "-.035em", lineHeight: 1.15 }}>
              What does your business do?
            </Typography>
            <Typography color="text.secondary" sx={{ mt: 1, mb: 3, lineHeight: 1.7, maxWidth: 680 }}>
              Add a short description and we’ll show campaign and ad creative templates that fit your business. Preview the sample ad, copy and visual direction before choosing one.
            </Typography>
            <Stack spacing={2}>
              <TextField
                fullWidth
                label="Business name (optional)"
                value={businessName}
                onChange={(event) => setBusinessName(event.target.value)}
                placeholder="e.g. BrightHome Services"
              />
              <TextField
                fullWidth
                required
                multiline
                minRows={4}
                maxRows={7}
                label="Briefly describe your business"
                value={businessDescription}
                onChange={(event) => {
                  setBusinessDescription(event.target.value);
                  setDescriptionError("");
                }}
                inputProps={{ maxLength: 500 }}
                placeholder="We provide home cleaning and deep-cleaning services for homes and small offices. Customers can request a quote online."
                error={Boolean(descriptionError)}
                helperText={descriptionError || "Tell us what you offer and who your customers are. 1–3 sentences is enough."}
              />
              <TextField
                fullWidth
                label="Website (optional)"
                value={websiteUrl}
                onChange={(event) => {
                  setWebsiteUrl(event.target.value);
                  setUrlError("");
                }}
                placeholder="https://yourbusiness.com"
                error={Boolean(urlError)}
                helperText={urlError || "Used as a suggested destination in the campaign builder."}
                InputProps={{ startAdornment: <InputAdornment position="start"><LanguageRoundedIcon color="action" fontSize="small" /></InputAdornment> }}
              />
              <Alert severity="info">
                Your description is matched by the AdSyntra API against its business-industry catalog. You can change the objective and search the catalog while browsing.
              </Alert>
              {catalogError && <Alert severity="error">{catalogError}</Alert>}
              <Box sx={{ display: "flex", justifyContent: "flex-end" }}>
                <Button
                  variant="contained"
                  size="large"
                  endIcon={<ArrowForwardRoundedIcon />}
                  onClick={() => void startBrowsing()}
                  disabled={businessDescription.trim().length < 20 || loadingTemplates}
                >
                  {loadingTemplates ? "Finding templates…" : "Find templates"}
                </Button>
              </Box>
            </Stack>
          </CardContent>
        </Card>
      </Container>
    );
  }

  return (
    <Container maxWidth="xl" sx={{ py: { xs: 2.5, md: 4 }, px: { xs: 1.5, sm: 3 } }}>
      <Stack spacing={3}>
        <Box sx={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 2, flexWrap: "wrap" }}>
          <Box>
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
              }}
              sx={{ mb: 1 }}
            >
              Edit business description
            </Button>
            <Typography variant="h4" fontWeight={800} sx={{ letterSpacing: "-.035em" }}>
              Choose a campaign starting point
            </Typography>
            <Typography color="text.secondary" sx={{ mt: 0.5 }}>
              Templates matched to {businessName.trim() || "your business"} · {industryLabel || CAMPAIGN_TEMPLATE_CAMPAIGN_TEMPLATE_INDUSTRY_LABELS[industry]}
            </Typography>
          </Box>
          <Chip icon={<BusinessRoundedIcon />} label={industryLabel || CAMPAIGN_TEMPLATE_CAMPAIGN_TEMPLATE_INDUSTRY_LABELS[industry]} color="primary" variant="outlined" />
        </Box>

        <Stack direction="row" spacing={1} useFlexGap flexWrap="wrap">
          {OBJECTIVE_OPTIONS.map((option) => (
            <Chip
              key={option.value}
              label={option.label}
              color={objectiveFilter === option.value ? "primary" : "default"}
              variant={objectiveFilter === option.value ? "filled" : "outlined"}
              onClick={() => setObjectiveFilter(option.value)}
              clickable
            />
          ))}
        </Stack>

        <TextField
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          size="small"
          fullWidth
          placeholder="Search templates by goal, campaign type or use case..."
          InputProps={{
            startAdornment: (
              <InputAdornment position="start">
                <SearchRoundedIcon color="action" />
              </InputAdornment>
            ),
          }}
        />

        {catalogError && <Alert severity="error">{catalogError}</Alert>}
        {loadingTemplates && <Alert severity="info">Updating matches from the template catalog…</Alert>}

        <Box sx={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 1 }}>
          <Typography variant="body2" fontWeight={700}>
            {templates.length} {templates.length === 1 ? "template" : "templates"}
          </Typography>
          <Button color="inherit" size="small" onClick={() => { setObjectiveFilter("ALL"); setQuery(""); }}>
            Clear filters
          </Button>
        </Box>

        {templates.length ? (
          <Box className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
            {templates.map((item) => (
              <Card key={item.id} variant="outlined" sx={{ borderRadius: 3, height: "100%", display: "flex", flexDirection: "column" }}>
                <Box sx={{ px: 2, pt: 2 }}>
                  <TemplateCreativeArtwork template={item} businessName={businessName} compact />
                </Box>
                <CardContent sx={{ p: 2.5, display: "flex", flexDirection: "column", flex: 1 }}>
                  <Stack direction="row" spacing={0.75} useFlexGap flexWrap="wrap">
                    <Chip size="small" color="primary" label={OBJECTIVE_LABELS[item.objective]} />
                    <Chip size="small" variant="outlined" label={CAMPAIGN_TEMPLATE_INDUSTRY_LABELS[item.industry]} />
                  </Stack>
                  <Typography variant="h6" fontWeight={800} sx={{ mt: 1.5, lineHeight: 1.3 }}>
                    {item.name}
                  </Typography>
                  <Typography variant="body2" color="text.secondary" sx={{ mt: 0.75, lineHeight: 1.65, flex: 1 }}>
                    {item.description}
                  </Typography>
                  <Stack direction="row" spacing={1} useFlexGap flexWrap="wrap" sx={{ mt: 1.75, mb: 2 }}>
                    {item.providers.includes("googleAds") && <Chip size="small" icon={<GoogleIcon />} label="Google Ads" variant="outlined" />}
                    {item.providers.includes("metaAds") && <Chip size="small" icon={<FacebookRoundedIcon />} label="Meta Ads" variant="outlined" />}
                    <Chip size="small" label={item.creative.formatLabel} variant="outlined" />
                  </Stack>
                  <Divider sx={{ mb: 1.75 }} />
                  <Stack direction="row" spacing={1}>
                    <Button fullWidth variant="outlined" onClick={() => setPreview(item)}>
                      Preview
                    </Button>
                    <Button fullWidth variant="contained" endIcon={<ArrowForwardRoundedIcon />} onClick={() => useTemplate(item)}>
                      Use template
                    </Button>
                  </Stack>
                </CardContent>
              </Card>
            ))}
          </Box>
        ) : (
          <Card variant="outlined" sx={{ borderStyle: "dashed", borderRadius: 3 }}>
            <CardContent sx={{ py: 6, textAlign: "center" }}>
              <Typography variant="h6" fontWeight={800}>No matching templates</Typography>
              <Typography color="text.secondary" sx={{ mt: 0.75 }}>
                Try another objective or clear the search.
              </Typography>
              <Button sx={{ mt: 2 }} onClick={() => { setObjectiveFilter("ALL"); setQuery(""); }}>
                Show all templates
              </Button>
            </CardContent>
          </Card>
        )}
      </Stack>

      <Dialog open={Boolean(preview)} onClose={() => setPreview(null)} fullWidth maxWidth="sm">
        {preview && (
          <>
            <DialogTitle sx={{ pr: 6 }}>
              {preview.name}
              <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>
                {OBJECTIVE_LABELS[preview.objective]} · {CAMPAIGN_TEMPLATE_INDUSTRY_LABELS[preview.industry]}
              </Typography>
            </DialogTitle>
            <DialogContent dividers>
              <Stack spacing={2.5}>
                <Typography>{preview.description}</Typography>
                <Box>
                  <Typography variant="subtitle2" fontWeight={800}>Creative concept preview</Typography>
                  <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5, mb: 1.5 }}>
                    This is the layout and copy direction included in the template. The final image is generated or selected by you in the campaign builder.
                  </Typography>
                  <MetaFeedAdPreview template={preview} businessName={businessName} />
                </Box>
                {preview.providers.includes("googleAds") && preview.googleCampaignType === "SEARCH" && (
                  <GoogleSearchAdPreview template={preview} />
                )}
                <Box>
                  <Typography variant="subtitle2" fontWeight={800}>Creative production brief</Typography>
                  <Stack direction="row" spacing={0.75} useFlexGap flexWrap="wrap" sx={{ mt: 1, mb: 1 }}>
                    <Chip size="small" label={preview.creative.formatLabel} />
                    <Chip size="small" label={`Aspect ratio ${preview.creative.aspectRatio}`} />
                    <Chip size="small" label={preview.creative.style} />
                    <Chip size="small" label={preview.creative.layout.replace(/_/g, " ")} />
                  </Stack>
                  <Typography variant="body2" color="text.secondary" sx={{ lineHeight: 1.65 }}>
                    {preview.creative.visualDirection}
                  </Typography>
                </Box>
                <Box>
                  <Typography variant="subtitle2" fontWeight={800}>Included ad copy</Typography>
                  <Typography variant="caption" color="text.secondary" display="block" sx={{ mt: 1 }}>META PRIMARY TEXT</Typography>
                  <Typography variant="body2">{preview.metaPrimaryText}</Typography>
                  <Typography variant="caption" color="text.secondary" display="block" sx={{ mt: 1 }}>META HEADLINE</Typography>
                  <Typography variant="body2">{preview.metaHeadline}</Typography>
                  <Typography variant="caption" color="text.secondary" display="block" sx={{ mt: 1 }}>GOOGLE HEADLINES</Typography>
                  {preview.googleHeadlines.map((headline) => (
                    <Typography key={headline} variant="body2" color="text.secondary">• {headline}</Typography>
                  ))}
                </Box>
                <Alert severity="info">
                  When you use this template, the campaign builder receives the editable ad copy, creative brief, visual style and image ratio. In AI Creative Studio you can generate image variations, save and attach a chosen asset, or select your own media from Asset Library. Budgets, schedules, accounts and tracking resources are not prefilled.
                </Alert>
              </Stack>
            </DialogContent>
            <DialogActions sx={{ p: 2 }}>
              <Button color="inherit" onClick={() => setPreview(null)}>Close</Button>
              <Button variant="contained" endIcon={<ArrowForwardRoundedIcon />} onClick={() => useTemplate(preview)}>
                Customize this template
              </Button>
            </DialogActions>
          </>
        )}
      </Dialog>
    </Container>
  );
}
