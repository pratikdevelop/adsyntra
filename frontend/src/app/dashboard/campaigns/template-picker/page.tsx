"use client";

import { useMemo, useState } from "react";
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
import {
  detectBusinessIndustry,
  getTemplatesForIndustry,
  INDUSTRY_LABELS,
  OBJECTIVE_OPTIONS,
  type CampaignStarterTemplate,
  type CampaignTemplateIndustry,
} from "@/features/campaign-template-picker/campaign-template-picker.data";

const OBJECTIVE_LABELS: Record<string, string> = {
  SALES: "Sales",
  LEADS: "Leads",
  WEBSITE_TRAFFIC: "Website traffic",
  AWARENESS: "Awareness",
  ENGAGEMENT: "Engagement",
  APP_PROMOTION: "App promotion",
};

export default function CampaignTemplatePickerPage() {
  const router = useRouter();
  const [businessName, setBusinessName] = useState("");
  const [businessDescription, setBusinessDescription] = useState("");
  const [websiteUrl, setWebsiteUrl] = useState("");
  const [descriptionError, setDescriptionError] = useState("");
  const [urlError, setUrlError] = useState("");
  const [industry, setIndustry] = useState<CampaignTemplateIndustry | null>(null);
  const [objectiveFilter, setObjectiveFilter] = useState<string>("ALL");
  const [query, setQuery] = useState("");
  const [preview, setPreview] = useState<CampaignStarterTemplate | null>(null);

  const templates = useMemo(() => {
    if (!industry) return [];
    return getTemplatesForIndustry(industry)
      .filter((item) => objectiveFilter === "ALL" || item.objective === objectiveFilter)
      .filter((item) => {
        const haystack = [item.name, item.description, ...item.tags].join(" ").toLowerCase();
        return haystack.includes(query.trim().toLowerCase());
      })
      .sort((a, b) => {
        const aExact = a.industry === industry ? 0 : 1;
        const bExact = b.industry === industry ? 0 : 1;
        return aExact - bExact || a.name.localeCompare(b.name);
      });
  }, [industry, objectiveFilter, query]);

  const startBrowsing = () => {
    setDescriptionError("");
    setUrlError("");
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
    setIndustry(detectBusinessIndustry(businessDescription));
  };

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
              Add a short description and we’ll show campaign starting points that fit your business. You can browse every objective and choose the one you need.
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
                Your description is used to rank relevant templates. You can change the objective and platform while browsing.
              </Alert>
              <Box sx={{ display: "flex", justifyContent: "flex-end" }}>
                <Button
                  variant="contained"
                  size="large"
                  endIcon={<ArrowForwardRoundedIcon />}
                  onClick={startBrowsing}
                  disabled={businessDescription.trim().length < 20}
                >
                  Find templates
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
              onClick={() => setIndustry(null)}
              sx={{ mb: 1 }}
            >
              Edit business description
            </Button>
            <Typography variant="h4" fontWeight={800} sx={{ letterSpacing: "-.035em" }}>
              Choose a campaign starting point
            </Typography>
            <Typography color="text.secondary" sx={{ mt: 0.5 }}>
              Templates matched to {businessName.trim() || "your business"} · {INDUSTRY_LABELS[industry]}
            </Typography>
          </Box>
          <Chip icon={<BusinessRoundedIcon />} label={INDUSTRY_LABELS[industry]} color="primary" variant="outlined" />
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

        <Box sx={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 1 }}>
          <Typography variant="body2" fontWeight={700}>
            {templates.length} {templates.length === 1 ? "template" : "templates"}
          </Typography>
          <Button color="inherit" size="small" onClick={() => setObjectiveFilter("ALL")}>
            Clear filters
          </Button>
        </Box>

        {templates.length ? (
          <Box className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
            {templates.map((item) => (
              <Card key={item.id} variant="outlined" sx={{ borderRadius: 3, height: "100%", display: "flex", flexDirection: "column" }}>
                <CardContent sx={{ p: 2.5, display: "flex", flexDirection: "column", flex: 1 }}>
                  <Stack direction="row" spacing={0.75} useFlexGap flexWrap="wrap">
                    <Chip size="small" color="primary" label={OBJECTIVE_LABELS[item.objective]} />
                    <Chip size="small" variant="outlined" label={INDUSTRY_LABELS[item.industry]} />
                  </Stack>
                  <Typography variant="h6" fontWeight={800} sx={{ mt: 1.5, lineHeight: 1.3 }}>
                    {item.name}
                  </Typography>
                  <Typography variant="body2" color="text.secondary" sx={{ mt: 0.75, lineHeight: 1.65, flex: 1 }}>
                    {item.description}
                  </Typography>
                  <Stack direction="row" spacing={1} sx={{ mt: 1.75, mb: 2 }}>
                    {item.providers.includes("googleAds") && <Chip size="small" icon={<GoogleIcon />} label="Google Ads" variant="outlined" />}
                    {item.providers.includes("metaAds") && <Chip size="small" icon={<FacebookRoundedIcon />} label="Meta Ads" variant="outlined" />}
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
                {OBJECTIVE_LABELS[preview.objective]} · {INDUSTRY_LABELS[preview.industry]}
              </Typography>
            </DialogTitle>
            <DialogContent dividers>
              <Stack spacing={2}>
                <Typography>{preview.description}</Typography>
                <Box>
                  <Typography variant="subtitle2" fontWeight={800}>Included starting details</Typography>
                  <Stack direction="row" spacing={0.75} useFlexGap flexWrap="wrap" sx={{ mt: 1 }}>
                    <Chip size="small" label={preview.googleCampaignType.replace(/_/g, " ")} />
                    {preview.providers.map((provider) => (
                      <Chip key={provider} size="small" variant="outlined" label={provider === "googleAds" ? "Google Ads" : "Meta Ads"} />
                    ))}
                  </Stack>
                </Box>
                <Box>
                  <Typography variant="subtitle2" fontWeight={800}>Sample editable headlines</Typography>
                  {preview.googleHeadlines.map((headline) => (
                    <Typography key={headline} variant="body2" color="text.secondary">• {headline}</Typography>
                  ))}
                </Box>
                <Alert severity="info">
                  This template fills in a suggested objective, campaign type and editable draft ad copy. Budgets, dates, connected accounts and tracking resources are selected in the campaign builder, where provider capability and account readiness are checked.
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
