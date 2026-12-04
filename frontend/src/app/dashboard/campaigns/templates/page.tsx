"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import {
  Alert, Box, Button, Card, CardActionArea, CardContent, Chip, Container,
  Dialog, DialogActions, DialogContent, DialogTitle, Divider, Stack, Typography,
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
import { CAMPAIGN_TEMPLATE_INDUSTRIES, getCampaignTemplates } from "@/features/campaign-templates/campaign-template.catalog";
import type { CampaignTemplate, CampaignTemplateIndustry, CampaignTemplateProvider } from "@/features/campaign-templates/campaign-template.types";
import type { Objective } from "@/types/campaign-creation.type";

type FlowStep = "INDUSTRY" | "GOAL" | "PLATFORM" | "GALLERY";
type ProviderChoice = CampaignTemplateProvider | "BOTH";

const INDUSTRY_ICONS = {
  ECOMMERCE: ShoppingBagOutlinedIcon,
  LOCAL_SERVICES: StorefrontOutlinedIcon,
  EDUCATION: SchoolOutlinedIcon,
  REAL_ESTATE: HomeWorkOutlinedIcon,
  SAAS: CloudOutlinedIcon,
  HOSPITALITY: HotelOutlinedIcon,
} satisfies Record<CampaignTemplateIndustry, typeof ShoppingBagOutlinedIcon>;

const GOALS: Array<{ value: Objective; label: string; description: string; Icon: typeof TrendingUpRoundedIcon }> = [
  { value: "SALES", label: "Sell products", description: "Reach people ready to compare or purchase.", Icon: TrendingUpRoundedIcon },
  { value: "LEADS", label: "Get enquiries", description: "Generate quote requests, admissions, property visits or demos.", Icon: PersonAddAltRoundedIcon },
  { value: "WEBSITE_TRAFFIC", label: "Bring relevant visitors", description: "Help people discover a collection, service or product page.", Icon: LanguageRoundedIcon },
  { value: "AWARENESS", label: "Build awareness", description: "Introduce a brand or offer to a wider audience.", Icon: VisibilityOutlinedIcon },
  { value: "ENGAGEMENT", label: "Increase engagement", description: "Encourage useful interactions with content or a business.", Icon: ForumOutlinedIcon },
  { value: "APP_PROMOTION", label: "Promote an app", description: "Encourage app discovery, installs or in-app actions.", Icon: PhoneAndroidRoundedIcon },
];

const PROVIDERS: Array<{ value: ProviderChoice; label: string; description: string; Icon: typeof SearchRoundedIcon }> = [
  { value: "googleAds", label: "Google Ads", description: "Search-led plans using the workflow currently implemented in source.", Icon: SearchRoundedIcon },
  { value: "metaAds", label: "Meta Ads", description: "Strategy and creative preview. Campaign creation is currently partial and gated.", Icon: FacebookRoundedIcon },
  { value: "BOTH", label: "Google + Meta", description: "One shared business plan with two independent provider recipes. Meta remains gated.", Icon: HubRoundedIcon },
];

function providerFilter(choice: ProviderChoice): CampaignTemplateProvider[] {
  return choice === "BOTH" ? ["googleAds", "metaAds"] : [choice];
}

function CoverageChip({ status }: { status: string }) {
  const partial = status === "PARTIAL";
  return (
    <Chip
      size="small"
      color={partial ? "warning" : "success"}
      variant="outlined"
      label={partial ? "Partial · review only" : "Workflow exists in source"}
    />
  );
}

function Bullets({ items }: { items: string[] }) {
  return (
    <Box component="ul" sx={{ m: 0, pl: 2.25, "& li": { mb: 0.65 }, color: "text.secondary" }}>
      {items.map((item) => <Typography key={item} component="li" variant="body2">{item}</Typography>)}
    </Box>
  );
}

function TemplatePreview({ template, providerChoice, onClose }: {
  template: CampaignTemplate | null;
  providerChoice: ProviderChoice;
  onClose: () => void;
}) {
  if (!template) return null;
  const playbook = template.playbook;
  const providers = providerFilter(providerChoice);

  return (
    <Dialog open fullWidth maxWidth="md" onClose={onClose} scroll="paper">
      <DialogTitle>
        <Stack spacing={1}>
          <Stack direction="row" flexWrap="wrap" gap={0.75}>
            <Chip size="small" color="primary" label={template.industry.replaceAll("_", " ")} />
            <Chip size="small" variant="outlined" label={template.businessGoal.replaceAll("_", " ")} />
          </Stack>
          <Typography variant="h5" fontWeight={800}>{template.name}</Typography>
          <Typography variant="body2" color="text.secondary">{template.description}</Typography>
        </Stack>
      </DialogTitle>
      <DialogContent dividers>
        <Stack spacing={2.75}>
          <Box>
            <Typography variant="subtitle1" fontWeight={800}>Who this is for</Typography>
            <Typography variant="body2" sx={{ mt: 0.5 }}>{playbook.bestFor}</Typography>
            <Typography variant="body2" color="text.secondary" sx={{ mt: 1 }}>{playbook.businessScenario}</Typography>
            <Alert severity="info" icon={<LightbulbOutlinedIcon />} sx={{ mt: 1.5 }}>
              <Typography variant="body2"><strong>Customer journey:</strong> {playbook.customerJourney}</Typography>
            </Alert>
          </Box>
          <Divider />
          <Box>
            <Typography variant="subtitle1" fontWeight={800}>Campaign structure and customer intent</Typography>
            <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5, mb: 1.5 }}>
              These are intent segments and example searches, not preselected audiences or targeting IDs.
            </Typography>
            <Box sx={{ display: "grid", gridTemplateColumns: { xs: "1fr", md: "repeat(2, minmax(0, 1fr))" }, gap: 1.5 }}>
              {playbook.intentSegments.map((segment) => (
                <Card key={segment.name} variant="outlined" sx={{ borderRadius: 2 }}>
                  <CardContent>
                    <Typography fontWeight={800}>{segment.name}</Typography>
                    <Typography variant="body2" color="text.secondary" sx={{ my: 1 }}>{segment.intent}</Typography>
                    <Typography variant="caption" fontWeight={800}>Example searches</Typography>
                    <Bullets items={segment.exampleSearches} />
                    <Typography variant="caption" fontWeight={800} sx={{ display: "block", mt: 1 }}>Message angle</Typography>
                    <Typography variant="body2" color="text.secondary">{segment.messageAngle}</Typography>
                    {segment.negativeKeywordThemes?.length ? (
                      <Typography variant="body2" color="text.secondary" sx={{ mt: 1 }}>
                        <strong>Review excluding:</strong> {segment.negativeKeywordThemes.join(", ")}
                      </Typography>
                    ) : null}
                  </CardContent>
                </Card>
              ))}
            </Box>
          </Box>
          <Divider />
          <Box sx={{ display: "grid", gridTemplateColumns: { xs: "1fr", md: "1fr 1fr" }, gap: 2 }}>
            <Box>
              <Typography variant="subtitle1" fontWeight={800}>Landing-page checklist</Typography>
              <Bullets items={playbook.landingPageChecklist} />
            </Box>
            <Box>
              <Typography variant="subtitle1" fontWeight={800}>Measurement plan</Typography>
              <Typography variant="body2" sx={{ mt: 0.75 }}><strong>Primary conversion:</strong> {playbook.primaryConversion}</Typography>
              <Typography variant="caption" fontWeight={800} sx={{ display: "block", mt: 1.25 }}>Quality signals</Typography>
              <Bullets items={playbook.qualitySignals} />
            </Box>
          </Box>
          <Divider />
          <Box sx={{ display: "grid", gridTemplateColumns: { xs: "1fr", md: "1fr 1fr" }, gap: 2 }}>
            <Box>
              <Typography variant="subtitle1" fontWeight={800}>Creative angles</Typography>
              <Bullets items={playbook.creativeAngles} />
            </Box>
            <Box>
              <Typography variant="subtitle1" fontWeight={800}>Experiments to run</Typography>
              <Bullets items={playbook.experiments} />
            </Box>
          </Box>
          <Alert severity="warning" icon={<FactCheckOutlinedIcon />}>
            <Typography variant="body2" fontWeight={800}>Avoid these mistakes</Typography>
            <Bullets items={playbook.avoid} />
          </Alert>
          <Divider />
          <Box>
            <Typography variant="subtitle1" fontWeight={800}>Provider-specific setup</Typography>
            <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5, mb: 1.25 }}>
              Google and Meta have separate campaign recipes. A shared brief does not mean identical settings.
            </Typography>
            <Stack spacing={1.5}>
              {providers.map((provider) => {
                const recipe = template.providers[provider];
                if (!recipe) return null;
                return (
                  <Card key={provider} variant="outlined" sx={{ borderRadius: 2 }}>
                    <CardContent>
                      <Stack direction="row" justifyContent="space-between" alignItems="center" flexWrap="wrap" gap={1}>
                        <Typography fontWeight={800}>{provider === "googleAds" ? "Google Ads · Search" : "Meta Ads · Single image"}</Typography>
                        <CoverageChip status={recipe.sourceCoverage} />
                      </Stack>
                      <Typography variant="body2" color="text.secondary" sx={{ mt: 1 }}>{recipe.readinessNote}</Typography>
                      <Typography variant="caption" fontWeight={800} sx={{ display: "block", mt: 1.25 }}>Suggested headlines</Typography>
                      <Bullets items={recipe.creative.headlines} />
                      <Typography variant="caption" fontWeight={800} sx={{ display: "block", mt: 1 }}>Suggested descriptions and primary text</Typography>
                      <Bullets items={[...recipe.creative.descriptions, ...(recipe.creative.primaryTexts ?? [])]} />
                      {recipe.creative.keywordThemes?.length ? (
                        <>
                          <Typography variant="caption" fontWeight={800} sx={{ display: "block", mt: 1 }}>Keyword themes</Typography>
                          <Bullets items={recipe.creative.keywordThemes} />
                        </>
                      ) : null}
                      {recipe.creative.creativeDirection && (
                        <Typography variant="body2" color="text.secondary" sx={{ mt: 1 }}><strong>Creative direction:</strong> {recipe.creative.creativeDirection}</Typography>
                      )}
                    </CardContent>
                  </Card>
                );
              })}
            </Stack>
          </Box>
          <Divider />
          <Box sx={{ display: "grid", gridTemplateColumns: { xs: "1fr", md: "1fr 1fr" }, gap: 2 }}>
            <Box>
              <Typography variant="subtitle1" fontWeight={800}>You must provide</Typography>
              <Bullets items={template.requiredUserInputs} />
            </Box>
            <Box>
              <Typography variant="subtitle1" fontWeight={800}>Account resources</Typography>
              <Bullets items={template.requiredAccountResources} />
            </Box>
          </Box>
          {template.warnings.length > 0 && <Alert severity="info"><Bullets items={template.warnings} /></Alert>}
        </Stack>
      </DialogContent>
      <DialogActions sx={{ px: 3, py: 2, justifyContent: "space-between" }}>
        <Typography variant="caption" color="text.secondary">Planning guidance only · no campaign is created or published</Typography>
        <Button onClick={onClose} variant="contained">Close preview</Button>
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

  const matchingTemplates = useMemo(() => {
    if (!industry || !goal) return [];
    return getCampaignTemplates({ industry, businessGoal: goal, providers: providerFilter(providerChoice) });
  }, [industry, goal, providerChoice]);

  const selectedIndustry = CAMPAIGN_TEMPLATE_INDUSTRIES.find((item) => item.value === industry);
  const stepNumber = (["INDUSTRY", "GOAL", "PLATFORM", "GALLERY"] as FlowStep[]).indexOf(step) + 1;
  const backStep: Record<FlowStep, FlowStep> = {
    INDUSTRY: "INDUSTRY",
    GOAL: "INDUSTRY",
    PLATFORM: "GOAL",
    GALLERY: "PLATFORM",
  };

  return (
    <Container maxWidth="lg" sx={{ py: { xs: 3, md: 5 } }}>
      <Stack spacing={3}>
        <Box>
          <Stack direction="row" spacing={1} alignItems="center" sx={{ mb: 1 }}>
            <AutoAwesomeRoundedIcon color="primary" />
            <Typography variant="overline" color="primary.main" fontWeight={700}>ADSYNTRA CAMPAIGN PLAYBOOKS</Typography>
          </Stack>
          <Typography variant="h4" fontWeight={800} sx={{ letterSpacing: "-0.03em" }}>Start with a plan that fits your business</Typography>
          <Typography color="text.secondary" sx={{ mt: 1, maxWidth: 760 }}>
            These are not just prewritten ads. Each playbook gives you customer-intent segments, example searches,
            landing-page guidance, measurement ideas and creative tests for a specific business situation.
          </Typography>
        </Box>

        <Card variant="outlined" sx={{ borderRadius: 3 }}>
          <CardContent sx={{ p: { xs: 2, md: 3 } }}>
            <Stack direction={{ xs: "column", sm: "row" }} justifyContent="space-between" alignItems={{ xs: "stretch", sm: "center" }} gap={1}>
              <Box>
                <Typography variant="caption" color="text.secondary" fontWeight={700}>STEP {stepNumber} OF 4</Typography>
                <Typography variant="h6" fontWeight={800}>
                  {step === "INDUSTRY" && "What type of business are you marketing?"}
                  {step === "GOAL" && "What outcome do you need?"}
                  {step === "PLATFORM" && "Which ad platform do you want to plan for?"}
                  {step === "GALLERY" && "Choose a playbook for your situation"}
                </Typography>
              </Box>
              <Stack direction="row" spacing={0.75} flexWrap="wrap">
                {["Business", "Goal", "Platform", "Playbooks"].map((label, index) => (
                  <Chip key={label} size="small" color={index + 1 === stepNumber ? "primary" : index + 1 < stepNumber ? "success" : "default"} variant={index + 1 === stepNumber ? "filled" : "outlined"} label={label} />
                ))}
              </Stack>
            </Stack>
            <Divider sx={{ my: 2.5 }} />

            {step === "INDUSTRY" && (
              <Box sx={{ display: "grid", gridTemplateColumns: { xs: "1fr", sm: "repeat(2, minmax(0, 1fr))", lg: "repeat(3, minmax(0, 1fr))" }, gap: 2 }}>
                {CAMPAIGN_TEMPLATE_INDUSTRIES.map((item) => {
                  const Icon = INDUSTRY_ICONS[item.value];
                  const count = getCampaignTemplates({ industry: item.value }).length;
                  const selected = industry === item.value;
                  return (
                    <Card key={item.value} variant="outlined" sx={{ borderRadius: 2, borderColor: selected ? "primary.main" : "divider", bgcolor: selected ? "action.selected" : "background.paper" }}>
                      <CardActionArea onClick={() => { setIndustry(item.value); setGoal(null); }} sx={{ height: "100%" }}>
                        <CardContent sx={{ p: 2.25 }}>
                          <Stack spacing={1.5}>
                            <Stack direction="row" justifyContent="space-between" alignItems="center">
                              <Box sx={{ width: 42, height: 42, display: "grid", placeItems: "center", borderRadius: 2, bgcolor: "action.selected", color: "primary.main" }}><Icon /></Box>
                              {selected && <CheckCircleRoundedIcon color="primary" />}
                            </Stack>
                            <Box>
                              <Typography fontWeight={750}>{item.label}</Typography>
                              <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5, minHeight: 40 }}>{item.description}</Typography>
                            </Box>
                            <Typography variant="caption" color="text.secondary">{count ? count + " focused playbook" + (count === 1 ? "" : "s") : "No playbook yet"}</Typography>
                          </Stack>
                        </CardContent>
                      </CardActionArea>
                    </Card>
                  );
                })}
              </Box>
            )}

            {step === "GOAL" && (
              <Stack spacing={2}>
                <Stack direction="row" justifyContent="space-between" alignItems="center" flexWrap="wrap" gap={1}>
                  <Chip icon={<CheckCircleRoundedIcon />} color="success" label={selectedIndustry?.label ?? industry} variant="outlined" />
                  <Button size="small" startIcon={<ArrowBackRoundedIcon />} onClick={() => setStep("INDUSTRY")}>Change business type</Button>
                </Stack>
                <Box sx={{ display: "grid", gridTemplateColumns: { xs: "1fr", sm: "repeat(2, minmax(0, 1fr))", lg: "repeat(3, minmax(0, 1fr))" }, gap: 2 }}>
                  {GOALS.map(({ value, label, description, Icon }) => {
                    const selected = goal === value;
                    const count = getCampaignTemplates({ industry: industry!, businessGoal: value }).length;
                    return (
                      <Card key={value} variant="outlined" sx={{ borderRadius: 2, borderColor: selected ? "primary.main" : "divider", bgcolor: selected ? "action.selected" : "background.paper" }}>
                        <CardActionArea onClick={() => setGoal(value)} sx={{ height: "100%" }}>
                          <CardContent sx={{ p: 2.25 }}>
                            <Stack spacing={1.5}>
                              <Stack direction="row" justifyContent="space-between" alignItems="center">
                                <Box sx={{ width: 42, height: 42, display: "grid", placeItems: "center", borderRadius: 2, bgcolor: "action.selected", color: "primary.main" }}><Icon /></Box>
                                {selected && <CheckCircleRoundedIcon color="primary" />}
                              </Stack>
                              <Box>
                                <Typography fontWeight={750}>{label}</Typography>
                                <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5, minHeight: 40 }}>{description}</Typography>
                              </Box>
                              <Typography variant="caption" color="text.secondary">{count ? count + " matching playbook" + (count === 1 ? "" : "s") : "Not available yet"}</Typography>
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
                <Alert severity="info">
                  <strong>{selectedIndustry?.label}</strong> · <strong>{GOALS.find((item) => item.value === goal)?.label}</strong>
                  <br />
                  Provider recipes are evaluated separately. Meta campaign creation is currently partial in source.
                </Alert>
                <Box sx={{ display: "grid", gridTemplateColumns: { xs: "1fr", md: "repeat(3, minmax(0, 1fr))" }, gap: 2 }}>
                  {PROVIDERS.map(({ value, label, description, Icon }) => {
                    const selected = providerChoice === value;
                    return (
                      <Card key={value} variant="outlined" sx={{ borderRadius: 2, borderColor: selected ? "primary.main" : "divider", bgcolor: selected ? "action.selected" : "background.paper" }}>
                        <CardActionArea onClick={() => setProviderChoice(value)} sx={{ height: "100%" }}>
                          <CardContent sx={{ p: 2.5 }}>
                            <Stack spacing={1.5}>
                              <Stack direction="row" justifyContent="space-between" alignItems="center">
                                <Box sx={{ width: 44, height: 44, display: "grid", placeItems: "center", borderRadius: 2, bgcolor: "action.selected", color: "primary.main" }}><Icon /></Box>
                                {selected && <CheckCircleRoundedIcon color="primary" />}
                              </Stack>
                              <Typography fontWeight={800}>{label}</Typography>
                              <Typography variant="body2" color="text.secondary" sx={{ minHeight: 66 }}>{description}</Typography>
                              {value !== "googleAds" && <Chip size="small" color="warning" variant="outlined" label="Meta setup gated" sx={{ alignSelf: "flex-start" }} />}
                            </Stack>
                          </CardContent>
                        </CardActionArea>
                      </Card>
                    );
                  })}
                </Box>
              </Stack>
            )}

            {step === "GALLERY" && (
              <Stack spacing={2.5}>
                <Stack direction={{ xs: "column", sm: "row" }} justifyContent="space-between" alignItems={{ xs: "stretch", sm: "center" }} gap={1}>
                  <Stack direction="row" flexWrap="wrap" gap={0.75}>
                    <Chip size="small" color="primary" label={selectedIndustry?.label ?? industry} />
                    <Chip size="small" variant="outlined" label={GOALS.find((item) => item.value === goal)?.label ?? goal} />
                    <Chip size="small" variant="outlined" label={PROVIDERS.find((item) => item.value === providerChoice)?.label} />
                  </Stack>
                  <Button size="small" startIcon={<ArrowBackRoundedIcon />} onClick={() => setStep("PLATFORM")}>Change platform</Button>
                </Stack>
                {providerChoice !== "googleAds" && (
                  <Alert severity="warning">
                    Meta playbooks are strategy/creative previews only. The existing capability registry marks Meta campaign creation as partial; this screen does not imply a campaign can be launched.
                  </Alert>
                )}
                {matchingTemplates.length ? (
                  <Box sx={{ display: "grid", gridTemplateColumns: { xs: "1fr", lg: "repeat(2, minmax(0, 1fr))" }, gap: 2 }}>
                    {matchingTemplates.map((template) => (
                      <Card key={template.id} variant="outlined" sx={{ borderRadius: 2.5, height: "100%" }}>
                        <CardContent sx={{ p: 2.5, height: "100%", display: "flex", flexDirection: "column" }}>
                          <Stack direction="row" justifyContent="space-between" alignItems="flex-start" gap={1}>
                            <Box>
                              <Typography variant="h6" fontWeight={800}>{template.name}</Typography>
                              <Typography variant="body2" color="text.secondary" sx={{ mt: 0.75 }}>{template.description}</Typography>
                            </Box>
                            <Chip size="small" color="primary" variant="outlined" label={template.businessGoal.replaceAll("_", " ")} />
                          </Stack>
                          <Box sx={{ my: 2, p: 1.5, borderRadius: 2, bgcolor: "action.hover" }}>
                            <Typography variant="caption" fontWeight={800} color="text.secondary">BEST FOR</Typography>
                            <Typography variant="body2" sx={{ mt: 0.5 }}>{template.playbook.bestFor}</Typography>
                          </Box>
                          <Typography variant="body2" color="text.secondary">{template.playbook.businessScenario}</Typography>
                          <Divider sx={{ my: 1.75 }} />
                          <Stack direction="row" flexWrap="wrap" gap={0.75}>
                            <Chip size="small" icon={<HubRoundedIcon />} label={template.playbook.intentSegments.length + " intent segments"} />
                            <Chip size="small" icon={<FactCheckOutlinedIcon />} label={template.playbook.landingPageChecklist.length + " landing checks"} />
                            <Chip size="small" icon={<LightbulbOutlinedIcon />} label={template.playbook.experiments.length + " test ideas"} />
                          </Stack>
                          <Box sx={{ mt: "auto", pt: 2 }}>
                            <Stack direction="row" justifyContent="space-between" alignItems="center" flexWrap="wrap" gap={1}>
                              <Stack direction="row" gap={0.75} flexWrap="wrap">
                                {providerFilter(providerChoice).map((provider) => {
                                  const recipe = template.providers[provider];
                                  if (!recipe) return null;
                                  return (
                                    <Box key={provider}>
                                      <CoverageChip status={recipe.sourceCoverage} />
                                    </Box>
                                  );
                                })}
                              </Stack>
                              <Button variant="contained" endIcon={<ArrowForwardRoundedIcon />} onClick={() => setPreviewTemplate(template)}>View campaign plan</Button>
                            </Stack>
                          </Box>
                        </CardContent>
                      </Card>
                    ))}
                  </Box>
                ) : (
                  <Alert severity="info">There is no reviewed playbook for this combination yet. You can still start from scratch in the campaign builder.</Alert>
                )}
              </Stack>
            )}

            <Divider sx={{ my: 2.5 }} />
            <Stack direction={{ xs: "column-reverse", sm: "row" }} justifyContent="space-between" alignItems={{ xs: "stretch", sm: "center" }} gap={1.5}>
              <Button component={Link} href="/dashboard/campaigns/new" variant="text" color="inherit">Start from scratch instead</Button>
              {step !== "INDUSTRY" && <Button variant="text" color="inherit" startIcon={<ArrowBackRoundedIcon />} onClick={() => setStep(backStep[step])}>Back</Button>}
              {step === "INDUSTRY" && <Button variant="contained" disabled={!industry} endIcon={<ArrowForwardRoundedIcon />} onClick={() => setStep("GOAL")}>Continue</Button>}
              {step === "GOAL" && <Button variant="contained" disabled={!goal} endIcon={<ArrowForwardRoundedIcon />} onClick={() => setStep("PLATFORM")}>Choose platform</Button>}
              {step === "PLATFORM" && <Button variant="contained" endIcon={<ArrowForwardRoundedIcon />} onClick={() => setStep("GALLERY")}>Show playbooks</Button>}
              {step === "GALLERY" && <Box />}
            </Stack>
          </CardContent>
        </Card>

        <Stack direction="row" spacing={1} alignItems="flex-start" color="text.secondary">
          <CampaignOutlinedIcon fontSize="small" sx={{ mt: 0.2 }} />
          <Typography variant="caption">
            Playbooks are strategy guidance, not guaranteed results. Budgets, schedules, account IDs, targeting resources and launch decisions remain with the user and the existing validation flow.
          </Typography>
        </Stack>
      </Stack>

      <TemplatePreview template={previewTemplate} providerChoice={providerChoice} onClose={() => setPreviewTemplate(null)} />
    </Container>
  );
}
