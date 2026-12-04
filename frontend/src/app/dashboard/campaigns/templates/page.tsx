"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import {
  Alert,
  Box,
  Button,
  Card,
  CardActionArea,
  CardContent,
  Chip,
  Container,
  Divider,
  Stack,
  Typography,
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
import {
  CAMPAIGN_TEMPLATE_INDUSTRIES,
  getCampaignTemplates,
} from "@/features/campaign-templates/campaign-template.catalog";
import type {
  CampaignTemplateIndustry,
} from "@/features/campaign-templates/campaign-template.types";
import type { Objective } from "@/types/campaign-creation.type";

const INDUSTRY_ICONS = {
  ECOMMERCE: ShoppingBagOutlinedIcon,
  LOCAL_SERVICES: StorefrontOutlinedIcon,
  EDUCATION: SchoolOutlinedIcon,
  REAL_ESTATE: HomeWorkOutlinedIcon,
  SAAS: CloudOutlinedIcon,
  HOSPITALITY: HotelOutlinedIcon,
} satisfies Record<CampaignTemplateIndustry, typeof ShoppingBagOutlinedIcon>;

const GOALS: Array<{
  value: Objective;
  label: string;
  description: string;
  Icon: typeof TrendingUpRoundedIcon;
}> = [
  { value: "SALES", label: "Get more sales", description: "Promote products or services and encourage purchases.", Icon: TrendingUpRoundedIcon },
  { value: "LEADS", label: "Generate leads", description: "Get enquiries, demo requests, calls or admission requests.", Icon: PersonAddAltRoundedIcon },
  { value: "WEBSITE_TRAFFIC", label: "Increase website traffic", description: "Bring relevant visitors to your website or landing page.", Icon: LanguageRoundedIcon },
  { value: "AWARENESS", label: "Build brand awareness", description: "Introduce your brand, product or service to more people.", Icon: VisibilityOutlinedIcon },
  { value: "ENGAGEMENT", label: "Increase engagement", description: "Encourage people to interact with your content or business.", Icon: ForumOutlinedIcon },
  { value: "APP_PROMOTION", label: "Promote an app", description: "Encourage app discovery, installs or in-app actions.", Icon: PhoneAndroidRoundedIcon },
];

export default function CampaignTemplateStartPage() {
  const [industry, setIndustry] = useState<CampaignTemplateIndustry | null>(null);
  const [goal, setGoal] = useState<Objective | null>(null);

  const matchingTemplates = useMemo(() => {
    if (!industry || !goal) return [];
    return getCampaignTemplates({ industry, businessGoal: goal });
  }, [industry, goal]);

  const availableGoals = useMemo(() => {
    if (!industry) return [];
    const supported = new Set(
      getCampaignTemplates({ industry }).map((template) => template.businessGoal),
    );
    return GOALS.filter((item) => supported.has(item.value));
  }, [industry]);

  const selectedIndustry = CAMPAIGN_TEMPLATE_INDUSTRIES.find(
    (item) => item.value === industry,
  );

  return (
    <Container maxWidth="lg" sx={{ py: { xs: 3, md: 5 } }}>
      <Stack spacing={3}>
        <Box>
          <Stack direction="row" spacing={1} alignItems="center" sx={{ mb: 1 }}>
            <AutoAwesomeRoundedIcon color="primary" />
            <Typography variant="overline" color="primary.main" fontWeight={700}>
              ADSYNTRA TEMPLATE LIBRARY
            </Typography>
          </Stack>
          <Typography variant="h4" fontWeight={800} sx={{ letterSpacing: "-0.03em" }}>
            Start with a campaign template
          </Typography>
          <Typography color="text.secondary" sx={{ mt: 1, maxWidth: 720 }}>
            Choose the type of business you run, then tell us what you want to achieve.
            We’ll use those choices to find relevant Google Ads and Meta Ads starting points.
          </Typography>
        </Box>

        <Card variant="outlined" sx={{ borderRadius: 3 }}>
          <CardContent sx={{ p: { xs: 2, md: 3 } }}>
            <Stack direction="row" alignItems="center" justifyContent="space-between" spacing={2}>
              <Box>
                <Typography variant="caption" color="text.secondary" fontWeight={700}>
                  STEP {industry ? "2" : "1"} OF 2
                </Typography>
                <Typography variant="h6" fontWeight={750}>
                  {industry ? "What is your business goal?" : "Which industry describes your business?"}
                </Typography>
              </Box>
              <Stack direction="row" spacing={1} alignItems="center">
                <Chip size="small" color={industry ? "success" : "primary"} label="Industry" />
                <Box sx={{ width: 18, height: 1, bgcolor: "divider" }} />
                <Chip size="small" color={goal ? "success" : industry ? "primary" : "default"} label="Goal" />
              </Stack>
            </Stack>
            <Divider sx={{ my: 2.5 }} />

            {!industry ? (
              <Box sx={{ display: "grid", gridTemplateColumns: { xs: "1fr", sm: "repeat(2, minmax(0, 1fr))", lg: "repeat(3, minmax(0, 1fr))" }, gap: 2 }}>
                {CAMPAIGN_TEMPLATE_INDUSTRIES.map((item) => {
                  const Icon = INDUSTRY_ICONS[item.value];
                  const count = getCampaignTemplates({ industry: item.value }).length;
                  return (
                    <Card key={item.value} variant="outlined" sx={{ borderRadius: 2, transition: "border-color .15s, background .15s", "&:hover": { borderColor: "primary.main", bgcolor: "action.hover" } }}>
                      <CardActionArea onClick={() => { setIndustry(item.value); setGoal(null); }} sx={{ height: "100%" }}>
                        <CardContent sx={{ p: 2.25 }}>
                          <Stack spacing={1.5}>
                            <Box sx={{ width: 42, height: 42, display: "grid", placeItems: "center", borderRadius: 2, bgcolor: "action.selected", color: "primary.main" }}>
                              <Icon />
                            </Box>
                            <Box>
                              <Typography fontWeight={700}>{item.label}</Typography>
                              <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5, minHeight: 40 }}>
                                {item.description}
                              </Typography>
                            </Box>
                            <Stack direction="row" justifyContent="space-between" alignItems="center">
                              <Typography variant="caption" color="text.secondary">
                                {count ? `${count} starter ${count === 1 ? "template" : "templates"}` : "Templates planned"}
                              </Typography>
                              <ArrowForwardRoundedIcon fontSize="small" color="action" />
                            </Stack>
                          </Stack>
                        </CardContent>
                      </CardActionArea>
                    </Card>
                  );
                })}
              </Box>
            ) : (
              <Stack spacing={2.5}>
                <Stack direction="row" alignItems="center" justifyContent="space-between" flexWrap="wrap" gap={1}>
                  <Chip
                    icon={<CheckCircleRoundedIcon />}
                    color="success"
                    label={selectedIndustry?.label ?? industry}
                    variant="outlined"
                  />
                  <Button size="small" startIcon={<ArrowBackRoundedIcon />} onClick={() => { setIndustry(null); setGoal(null); }}>
                    Change industry
                  </Button>
                </Stack>

                <Box sx={{ display: "grid", gridTemplateColumns: { xs: "1fr", sm: "repeat(2, minmax(0, 1fr))", lg: "repeat(3, minmax(0, 1fr))" }, gap: 2 }}>
                  {availableGoals.map(({ value, label, description, Icon }) => {
                    const selected = goal === value;
                    const count = getCampaignTemplates({ industry, businessGoal: value }).length;
                    return (
                      <Card key={value} variant="outlined" sx={{ borderRadius: 2, borderColor: selected ? "primary.main" : "divider", bgcolor: selected ? "action.selected" : "background.paper" }}>
                        <CardActionArea onClick={() => setGoal(value)} sx={{ height: "100%" }}>
                          <CardContent sx={{ p: 2.25 }}>
                            <Stack spacing={1.5}>
                              <Stack direction="row" justifyContent="space-between" alignItems="center">
                                <Box sx={{ width: 42, height: 42, display: "grid", placeItems: "center", borderRadius: 2, bgcolor: "action.selected", color: "primary.main" }}>
                                  <Icon />
                                </Box>
                                {selected && <CheckCircleRoundedIcon color="primary" />}
                              </Stack>
                              <Box>
                                <Typography fontWeight={700}>{label}</Typography>
                                <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5, minHeight: 40 }}>
                                  {description}
                                </Typography>
                              </Box>
                              <Typography variant="caption" color="text.secondary">
                                {count ? `${count} matching starter ${count === 1 ? "template" : "templates"}` : "No curated template yet"}
                              </Typography>
                            </Stack>
                          </CardContent>
                        </CardActionArea>
                      </Card>
                    );
                  })}
                </Box>

                {goal && (
                  <Alert severity="success" icon={<CheckCircleRoundedIcon />}>
                    <Typography fontWeight={700}>
                      {matchingTemplates.length
                        ? `${matchingTemplates.length} starter ${matchingTemplates.length === 1 ? "template" : "templates"} found`
                        : "No curated template for this goal yet"}
                    </Typography>
                    {matchingTemplates.length ? (
                      <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap sx={{ mt: 1 }}>
                        {matchingTemplates.map((template) => (
                          <Chip
                            key={template.id}
                            size="small"
                            variant="outlined"
                            label={template.name}
                          />
                        ))}
                      </Stack>
                    ) : (
                      <Typography variant="body2" sx={{ mt: 0.5 }}>
                        You can still create a campaign from scratch while we expand the template catalog.
                      </Typography>
                    )}
                  </Alert>
                )}

                <Divider />
                <Stack direction={{ xs: "column", sm: "row" }} alignItems={{ xs: "stretch", sm: "center" }} justifyContent="space-between" gap={1.5}>
                  <Button component={Link} href="/dashboard/campaigns/new" variant="text" color="inherit">
                    Start from scratch instead
                  </Button>
                  <Button variant="contained" disabled={!goal} endIcon={<ArrowForwardRoundedIcon />}>
                    Template gallery — next step
                  </Button>
                </Stack>
                <Typography variant="caption" color="text.secondary">
                  The selection screen is ready. Template gallery, platform filtering and preview are the next implementation phase; no campaign is created from this screen.
                </Typography>
              </Stack>
            )}
          </CardContent>
        </Card>

        <Stack direction="row" spacing={1} alignItems="center" color="text.secondary">
          <CampaignOutlinedIcon fontSize="small" />
          <Typography variant="caption">
            Templates are editable starting points. Budgets, schedules and connected account resources will always be confirmed in the campaign builder.
          </Typography>
        </Stack>
      </Stack>
    </Container>
  );
}
