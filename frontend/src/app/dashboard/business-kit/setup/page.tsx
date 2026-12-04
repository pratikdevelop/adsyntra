"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  Alert,
  Avatar,
  Box,
  Button,
  Card,
  CardContent,
  Chip,
  CircularProgress,
  Container,
  Divider,
  FormControl,
  InputLabel,
  LinearProgress,
  MenuItem,
  Select,
  Stack,
  Step,
  StepLabel,
  Stepper,
  TextField,
  Typography,
} from "@mui/material";
import AutoAwesomeRoundedIcon from "@mui/icons-material/AutoAwesomeRounded";
import ArrowBackRoundedIcon from "@mui/icons-material/ArrowBackRounded";
import ArrowForwardRoundedIcon from "@mui/icons-material/ArrowForwardRounded";
import BusinessRoundedIcon from "@mui/icons-material/BusinessRounded";
import EditOutlinedIcon from "@mui/icons-material/EditOutlined";
import LanguageRoundedIcon from "@mui/icons-material/LanguageRounded";
import StarterEditorDialog from "@/features/business-starter-kit/starter-editor-dialog";
import {
  BUSINESS_MODEL_LABELS,
  createBusinessSnapshot,
  createStarterSuggestions,
  DESTINATION_LABELS,
  GOAL_OPTIONS,
  INDUSTRY_LABELS,
} from "@/features/business-starter-kit/business-starter-kit.demo";
import {
  loadBusinessStarterKit,
  saveBusinessStarterKit,
} from "@/features/business-starter-kit/business-starter-kit.storage";
import type {
  BusinessSnapshot,
  BusinessStarterKit,
  BusinessStarterConfiguration,
} from "@/features/business-starter-kit/business-starter-kit.types";
import type { CampaignTemplateIndustry } from "@/features/campaign-templates/campaign-template.types";
import type { BusinessModel } from "@/features/business-starter-kit/business-starter-kit.types";

const STEPS = ["Describe business", "Review snapshot", "Starter kit"];

export default function BusinessStarterKitSetupPage() {
  const router = useRouter();
  const [loaded, setLoaded] = useState(false);
  const [step, setStep] = useState(0);
  const [businessName, setBusinessName] = useState("");
  const [description, setDescription] = useState("");
  const [websiteUrl, setWebsiteUrl] = useState("");
  const [snapshot, setSnapshot] = useState<BusinessSnapshot | null>(null);
  const [starters, setStarters] = useState<BusinessStarterConfiguration[]>([]);
  const [editingStarter, setEditingStarter] = useState<BusinessStarterConfiguration | null>(null);
  const [isEditingProfile, setIsEditingProfile] = useState(false);
  const [existingKit, setExistingKit] = useState<BusinessStarterKit | null>(null);
  const [urlError, setUrlError] = useState("");

  useEffect(() => {
    const currentKit = loadBusinessStarterKit();
    const params = new URLSearchParams(window.location.search);

    if (params.get("mode") === "edit" && currentKit) {
      setExistingKit(currentKit);
      setIsEditingProfile(true);
      setBusinessName(currentKit.business.businessName);
      setDescription(currentKit.business.description);
      setWebsiteUrl(currentKit.business.websiteUrl);
      setSnapshot(currentKit.business);
      setStarters(currentKit.starters);
      setStep(1);
    } else if (params.get("sample") === "1") {
      setBusinessName("BrightHome Services");
      setDescription("We provide home cleaning and deep-cleaning services for homes and small offices. Customers can request a quote through our website.");
      setWebsiteUrl("https://brighthome.example");
    }
    setLoaded(true);
  }, []);

  const progress = useMemo(() => ((step + 1) / STEPS.length) * 100, [step]);

  const handleBuildSnapshot = () => {
    setUrlError("");
    if (websiteUrl.trim() && !/^https?:\/\//i.test(websiteUrl.trim())) {
      setUrlError("Enter a complete website URL beginning with https:// or http://.");
      return;
    }
    const nextSnapshot = createBusinessSnapshot({ businessName, description, websiteUrl });
    setSnapshot(nextSnapshot);
    setStep(1);
  };

  const updateSnapshot = (patch: Partial<BusinessSnapshot>) => {
    setSnapshot((current) => {
      if (!current) return current;
      const industry = patch.industry ?? current.industry;
      return {
        ...current,
        ...patch,
        industry,
        industryLabel: INDUSTRY_LABELS[industry],
      };
    });
  };

  const handleConfirmSnapshot = () => {
    if (!snapshot) return;

    if (isEditingProfile && existingKit) {
      const updated: BusinessStarterKit = {
        ...existingKit,
        business: { ...snapshot, reviewedAt: new Date().toISOString() },
        updatedAt: new Date().toISOString(),
      };
      saveBusinessStarterKit(updated);
      router.push("/dashboard/business-kit");
      return;
    }

    setStarters(createStarterSuggestions({ ...snapshot, reviewedAt: new Date().toISOString() }));
    setStep(2);
  };

  const handleSaveStarter = (updated: BusinessStarterConfiguration) => {
    setStarters((current) => current.map((item) => item.id === updated.id ? updated : item));
    setEditingStarter(null);
  };

  const handleSaveKit = () => {
    if (!snapshot) return;
    const now = new Date().toISOString();
    const current: BusinessStarterKit = {
      schemaVersion: 1,
      business: { ...snapshot, reviewedAt: snapshot.reviewedAt ?? now },
      starters,
      savedAt: existingKit?.savedAt ?? now,
      updatedAt: now,
      demoMode: true,
    };
    saveBusinessStarterKit(current);
    router.push("/dashboard/business-kit");
  };

  if (!loaded) {
    return (
      <div className="flex min-h-[60vh] items-center justify-center">
        <CircularProgress size={28} />
      </div>
    );
  }

  return (
    <Container maxWidth="lg" sx={{ py: { xs: 2, md: 3.5 }, px: { xs: 1.5, sm: 3 } }}>
      <Stack spacing={3}>
        <Box sx={{ display: "flex", alignItems: "center", gap: 1.25 }}>
          <Avatar sx={{ bgcolor: "primary.50", color: "primary.main", width: 44, height: 44 }}>
            <BusinessRoundedIcon />
          </Avatar>
          <Box>
            <Typography variant="overline" fontWeight={800} color="primary.main">BUSINESS SETUP</Typography>
            <Typography variant="h5" fontWeight={800} sx={{ lineHeight: 1.2 }}>
              {isEditingProfile ? "Update your business snapshot" : "Let's understand your business"}
            </Typography>
          </Box>
        </Box>

        <Card variant="outlined" sx={{ borderRadius: 3, overflow: "hidden" }}>
          <Box sx={{ px: { xs: 2, md: 3 }, pt: 2.5, pb: 2, bgcolor: "grey.50" }}>
            <Stepper activeStep={step} alternativeLabel>
              {STEPS.map((label) => (
                <Step key={label}><StepLabel>{label}</StepLabel></Step>
              ))}
            </Stepper>
            <LinearProgress variant="determinate" value={progress} sx={{ mt: 2, height: 4, borderRadius: 5 }} />
          </Box>
          <CardContent sx={{ p: { xs: 2, md: 4 } }}>
            {step === 0 && (
              <Stack spacing={2.5} sx={{ maxWidth: 760, mx: "auto" }}>
                <Box>
                  <Typography variant="h4" fontWeight={800} sx={{ letterSpacing: "-.03em", lineHeight: 1.15 }}>
                    What does your business do?
                  </Typography>
                  <Typography color="text.secondary" sx={{ mt: 1, lineHeight: 1.7 }}>
                    Describe what you offer, who you serve and what customers can do next. AdSyntra will use this as a starting point for your business snapshot.
                  </Typography>
                </Box>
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
                  minRows={5}
                  label="Business description"
                  value={description}
                  onChange={(event) => setDescription(event.target.value)}
                  placeholder="We provide home cleaning and deep-cleaning services for homes and small offices. Customers can request a quote through our website."
                  helperText="Include your main products or services, the customers you help and the action they can take."
                />
                <TextField
                  fullWidth
                  label="Website URL (optional)"
                  value={websiteUrl}
                  onChange={(event) => { setWebsiteUrl(event.target.value); setUrlError(""); }}
                  placeholder="https://yourbusiness.com"
                  error={Boolean(urlError)}
                  helperText={urlError || "A website can help identify useful pages later. You can skip this for now."}
                  InputProps={{
                    startAdornment: <LanguageRoundedIcon sx={{ color: "text.secondary", mr: 1, fontSize: 19 }} />,
                  }}
                />
                <Box sx={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", gap: 1.5, pt: 1 }}>
                  <Button component={Link} href="/dashboard/business-kit" color="inherit" startIcon={<ArrowBackRoundedIcon />}>
                    Back to Business Kit
                  </Button>
                  <Stack direction="row" spacing={1}>
                    <Button variant="text" onClick={() => { setBusinessName("BrightHome Services"); setDescription("We provide home cleaning and deep-cleaning services for homes and small offices. Customers can request a quote through our website."); setWebsiteUrl("https://brighthome.example"); }}>
                      Load example
                    </Button>
                    <Button variant="contained" onClick={handleBuildSnapshot} disabled={description.trim().length < 20} endIcon={<ArrowForwardRoundedIcon />}>
                      Build business snapshot
                    </Button>
                  </Stack>
                </Box>
              </Stack>
            )}

            {step === 1 && snapshot && (
              <Stack spacing={2.5}>
                <Box>
                  <Chip icon={<AutoAwesomeRoundedIcon />} label="SUGGESTED FROM YOUR DESCRIPTION" color="primary" size="small" sx={{ mb: 1.25, fontWeight: 800 }} />
                  <Typography variant="h4" fontWeight={800} sx={{ letterSpacing: "-.03em", lineHeight: 1.15 }}>
                    Review your business snapshot
                  </Typography>
                  <Typography color="text.secondary" sx={{ mt: 1 }}>
                    Check these details before AdSyntra prepares your starter configurations. Everything below is editable.
                  </Typography>
                </Box>
                <Alert severity="info">
                  These are prototype suggestions derived from simple demo rules. In production, this step will use your approved Business Profile and evidence-backed website research.
                </Alert>
                <Box className="grid grid-cols-1 gap-4 md:grid-cols-2">
                  <TextField label="Business name" value={snapshot.businessName} onChange={(event) => updateSnapshot({ businessName: event.target.value })} fullWidth />
                  <FormControl fullWidth>
                    <InputLabel id="business-industry-label">Business type</InputLabel>
                    <Select
                      labelId="business-industry-label"
                      label="Business type"
                      value={snapshot.industry}
                      onChange={(event) => updateSnapshot({ industry: event.target.value as CampaignTemplateIndustry })}
                    >
                      {Object.entries(INDUSTRY_LABELS).map(([value, label]) => (
                        <MenuItem key={value} value={value}>{label}</MenuItem>
                      ))}
                    </Select>
                  </FormControl>
                  <FormControl fullWidth>
                    <InputLabel id="business-model-label">Business model</InputLabel>
                    <Select
                      labelId="business-model-label"
                      label="Business model"
                      value={snapshot.businessModel}
                      onChange={(event) => updateSnapshot({ businessModel: event.target.value as BusinessModel })}
                    >
                      {Object.entries(BUSINESS_MODEL_LABELS).map(([value, label]) => (
                        <MenuItem key={value} value={value}>{label}</MenuItem>
                      ))}
                    </Select>
                  </FormControl>
                  <TextField label="Main product or service" value={snapshot.primaryOffering} onChange={(event) => updateSnapshot({ primaryOffering: event.target.value })} fullWidth />
                  <Box className="md:col-span-2">
                    <TextField label="Who are your customers?" value={snapshot.customerSummary} onChange={(event) => updateSnapshot({ customerSummary: event.target.value })} fullWidth multiline minRows={2} />
                  </Box>
                  <Box className="md:col-span-2">
                    <TextField label="What value do you provide?" value={snapshot.valueProposition} onChange={(event) => updateSnapshot({ valueProposition: event.target.value })} fullWidth multiline minRows={2} />
                  </Box>
                  <Box className="md:col-span-2">
                    <TextField label="Business description" value={snapshot.description} onChange={(event) => updateSnapshot({ description: event.target.value })} fullWidth multiline minRows={3} />
                  </Box>
                  <Box className="md:col-span-2">
                    <TextField label="Website URL" value={snapshot.websiteUrl} onChange={(event) => updateSnapshot({ websiteUrl: event.target.value })} fullWidth />
                  </Box>
                </Box>
                <Divider />
                <Stack direction={{ xs: "column", sm: "row" }} justifyContent="space-between" spacing={1}>
                  <Button onClick={() => setStep(0)} color="inherit" startIcon={<ArrowBackRoundedIcon />}>Back to description</Button>
                  <Button variant="contained" onClick={handleConfirmSnapshot} endIcon={<ArrowForwardRoundedIcon />}>
                    {isEditingProfile ? "Save business details" : "Confirm and create starter kit"}
                  </Button>
                </Stack>
              </Stack>
            )}

            {step === 2 && snapshot && (
              <Stack spacing={2.5}>
                <Box>
                  <Chip icon={<AutoAwesomeRoundedIcon />} label="BUSINESS-SPECIFIC STARTERS" color="primary" size="small" sx={{ mb: 1.25, fontWeight: 800 }} />
                  <Typography variant="h4" fontWeight={800} sx={{ letterSpacing: "-.03em", lineHeight: 1.15 }}>
                    Starting points for {snapshot.businessName}
                  </Typography>
                  <Typography color="text.secondary" sx={{ mt: 1 }}>
                    We have prepared a few basic directions for your business. Edit any one of them or save the kit for later.
                  </Typography>
                </Box>
                <Alert severity="warning">
                  Starter configurations are not campaigns. Provider eligibility, account resources, budget, schedule and final campaign settings will be handled in the campaign flow.
                </Alert>
                <Box className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                  {starters.map((starter, index) => (
                    <Card key={starter.id} variant="outlined" sx={{ borderRadius: 3 }}>
                      <CardContent sx={{ p: 2.5 }}>
                        <Stack direction="row" justifyContent="space-between" alignItems="center" gap={1}>
                          <Chip size="small" label={"STARTER " + String(index + 1).padStart(2, "0")} color="primary" variant="outlined" />
                          {starter.userEdited && <Chip size="small" label="Customized" color="success" />}
                        </Stack>
                        <Typography variant="h6" fontWeight={800} sx={{ mt: 1.5 }}>{starter.title}</Typography>
                        <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5, lineHeight: 1.65 }}>{starter.summary}</Typography>
                        <Stack direction="row" spacing={0.75} useFlexGap flexWrap="wrap" sx={{ mt: 1.5 }}>
                          <Chip size="small" label={GOAL_OPTIONS.find((goal) => goal.value === starter.goal)?.label ?? starter.goal} />
                          <Chip size="small" variant="outlined" label={starter.providers.length > 1 ? "Google + Meta" : starter.providers[0] === "metaAds" ? "Meta Ads" : "Google Ads"} />
                          <Chip size="small" variant="outlined" label={DESTINATION_LABELS[starter.destinationType]} />
                        </Stack>
                        <Divider sx={{ my: 1.75 }} />
                        <Typography variant="caption" color="text.secondary" fontWeight={700}>CONVERSION IDEA</Typography>
                        <Typography variant="body2" sx={{ mt: 0.5 }}>{starter.conversionIdea}</Typography>
                        <Button sx={{ mt: 1.5 }} startIcon={<EditOutlinedIcon />} onClick={() => setEditingStarter(starter)}>Edit this starter</Button>
                      </CardContent>
                    </Card>
                  ))}
                </Box>
                <Divider />
                <Stack direction={{ xs: "column", sm: "row" }} justifyContent="space-between" spacing={1}>
                  <Button onClick={() => setStep(1)} color="inherit" startIcon={<ArrowBackRoundedIcon />}>Back to snapshot</Button>
                  <Button variant="contained" onClick={handleSaveKit} disabled={starters.length === 0} endIcon={<ArrowForwardRoundedIcon />}>
                    Save Business Starter Kit
                  </Button>
                </Stack>
              </Stack>
            )}
          </CardContent>
        </Card>
      </Stack>

      <StarterEditorDialog
        open={Boolean(editingStarter)}
        starter={editingStarter}
        onClose={() => setEditingStarter(null)}
        onSave={handleSaveStarter}
      />
    </Container>
  );
}
