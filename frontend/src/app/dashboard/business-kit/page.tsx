"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import {
  Avatar,
  Box,
  Button,
  Card,
  CardContent,
  Chip,
  CircularProgress,
  Container,
  Stack,
  Typography,
} from "@mui/material";
import ArrowForwardRoundedIcon from "@mui/icons-material/ArrowForwardRounded";
import AutoAwesomeRoundedIcon from "@mui/icons-material/AutoAwesomeRounded";
import BusinessRoundedIcon from "@mui/icons-material/BusinessRounded";
import CampaignRoundedIcon from "@mui/icons-material/CampaignRounded";
import EditOutlinedIcon from "@mui/icons-material/EditOutlined";
import StarterEditorDialog from "@/features/business-starter-kit/starter-editor-dialog";
import {
  buildStarterCampaignHref,
  GOAL_OPTIONS,
  INDUSTRY_LABELS,
} from "@/features/business-starter-kit/business-starter-kit.demo";
import {
  loadBusinessStarterKit,
  saveBusinessStarterKit,
} from "@/features/business-starter-kit/business-starter-kit.storage";
import type {
  BusinessStarterKit,
  BusinessStarterConfiguration,
} from "@/features/business-starter-kit/business-starter-kit.types";

function goalLabel(value: string): string {
  return GOAL_OPTIONS.find((goal) => goal.value === value)?.label ?? value.replace(/_/g, " ");
}

function providerLabel(starter: BusinessStarterConfiguration): string {
  if (starter.providers.length > 1) return "Google Ads + Meta Ads";
  return starter.providers[0] === "metaAds" ? "Meta Ads" : "Google Ads";
}

export default function BusinessStarterKitPage() {
  const [kit, setKit] = useState<BusinessStarterKit | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [editingStarter, setEditingStarter] = useState<BusinessStarterConfiguration | null>(null);

  useEffect(() => {
    setKit(loadBusinessStarterKit());
    setLoaded(true);
  }, []);

  const saveStarter = (updated: BusinessStarterConfiguration) => {
    if (!kit) return;
    const nextKit = {
      ...kit,
      starters: kit.starters.map((item) => item.id === updated.id ? updated : item),
      updatedAt: new Date().toISOString(),
    };
    saveBusinessStarterKit(nextKit);
    setKit(nextKit);
    setEditingStarter(null);
  };

  if (!loaded) {
    return (
      <div className="flex min-h-[60vh] items-center justify-center">
        <CircularProgress size={28} />
      </div>
    );
  }

  if (!kit) {
    return (
      <Container maxWidth="md" sx={{ py: { xs: 4, md: 8 }, px: { xs: 1.5, sm: 3 } }}>
        <Card variant="outlined" sx={{ borderRadius: 4 }}>
          <CardContent sx={{ textAlign: "center", px: { xs: 2.5, md: 6 }, py: { xs: 5, md: 8 } }}>
            <Avatar sx={{ width: 56, height: 56, mx: "auto", mb: 2, bgcolor: "primary.50", color: "primary.main" }}>
              <BusinessRoundedIcon />
            </Avatar>
            <Typography variant="h4" fontWeight={800} sx={{ letterSpacing: "-.03em" }}>
              Let's start with your business
            </Typography>
            <Typography color="text.secondary" sx={{ maxWidth: 520, mx: "auto", mt: 1.25, mb: 3, lineHeight: 1.7 }}>
              Tell us what you do. We'll suggest a few campaign ideas you can use now or customize later.
            </Typography>
            <Stack direction={{ xs: "column", sm: "row" }} spacing={1.25} justifyContent="center">
              <Button component={Link} href="/dashboard/business-kit/setup" variant="contained" size="large" endIcon={<ArrowForwardRoundedIcon />}>
                Describe my business
              </Button>
              <Button component={Link} href="/dashboard/business-kit/setup?sample=1" variant="outlined" size="large">
                View an example
              </Button>
            </Stack>
          </CardContent>
        </Card>
      </Container>
    );
  }

  return (
    <Container maxWidth="lg" sx={{ py: { xs: 2.5, md: 4 }, px: { xs: 1.5, sm: 3 } }}>
      <Stack spacing={3}>
        <Box sx={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 2, flexWrap: "wrap" }}>
          <Box sx={{ display: "flex", alignItems: "center", gap: 1.5, minWidth: 0 }}>
            <Avatar sx={{ width: 44, height: 44, bgcolor: "primary.50", color: "primary.main" }}>
              <BusinessRoundedIcon />
            </Avatar>
            <Box sx={{ minWidth: 0 }}>
              <Typography variant="overline" color="text.secondary" fontWeight={800}>
                YOUR BUSINESS
              </Typography>
              <Typography variant="h5" fontWeight={800} sx={{ lineHeight: 1.2 }}>
                {kit.business.businessName}
              </Typography>
              <Chip size="small" sx={{ mt: 0.75 }} label={kit.business.industryLabel || INDUSTRY_LABELS[kit.business.industry]} />
            </Box>
          </Box>
          <Button
            component={Link}
            href="/dashboard/business-kit/setup?mode=edit"
            variant="outlined"
            color="inherit"
            size="small"
            startIcon={<EditOutlinedIcon />}
          >
            Edit business
          </Button>
        </Box>

        <Box>
          <Typography variant="h4" fontWeight={800} sx={{ letterSpacing: "-.03em" }}>
            What would you like to promote?
          </Typography>
          <Typography color="text.secondary" sx={{ mt: 0.75, lineHeight: 1.65 }}>
            Pick an idea to get started. You can change its details before creating a campaign.
          </Typography>
        </Box>

        {kit.starters.length > 0 ? (
          <Box className="grid grid-cols-1 gap-3 md:grid-cols-2">
            {kit.starters.map((starter) => (
              <Card key={starter.id} variant="outlined" sx={{ borderRadius: 3, height: "100%" }}>
                <CardContent sx={{ p: { xs: 2, md: 2.5 }, display: "flex", flexDirection: "column", height: "100%" }}>
                  <Typography variant="h6" fontWeight={800} sx={{ lineHeight: 1.3 }}>
                    {starter.title}
                  </Typography>
                  <Typography variant="body2" color="text.secondary" sx={{ mt: 0.75, lineHeight: 1.65, flex: 1 }}>
                    {starter.summary}
                  </Typography>
                  <Stack direction="row" spacing={0.75} useFlexGap flexWrap="wrap" sx={{ mt: 1.75, mb: 2 }}>
                    <Chip size="small" label={goalLabel(starter.goal)} />
                    <Chip size="small" variant="outlined" icon={<CampaignRoundedIcon />} label={providerLabel(starter)} />
                  </Stack>
                  <Stack direction={{ xs: "column-reverse", sm: "row" }} spacing={1}>
                    <Button
                      variant="outlined"
                      color="inherit"
                      startIcon={<EditOutlinedIcon />}
                      onClick={() => setEditingStarter(starter)}
                      sx={{ flex: 1 }}
                    >
                      Customize
                    </Button>
                    <Button
                      variant="contained"
                      component={Link}
                      href={buildStarterCampaignHref(starter)}
                      endIcon={<ArrowForwardRoundedIcon />}
                      sx={{ flex: 1 }}
                    >
                      Start with this
                    </Button>
                  </Stack>
                </CardContent>
              </Card>
            ))}
          </Box>
        ) : (
          <Card variant="outlined" sx={{ borderRadius: 3 }}>
            <CardContent>
              <Typography fontWeight={700}>No saved campaign ideas yet</Typography>
              <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5, mb: 2 }}>
                You can browse the playbooks and choose a starting point.
              </Typography>
              <Button component={Link} href="/dashboard/campaigns/templates" variant="contained">
                Browse campaign ideas
              </Button>
            </CardContent>
          </Card>
        )}

        <Box sx={{ pt: 0.5 }}>
          <Button
            component={Link}
            href="/dashboard/campaigns/templates"
            color="inherit"
            endIcon={<ArrowForwardRoundedIcon />}
            sx={{ textTransform: "none", fontWeight: 700 }}
          >
            Browse all campaign playbooks
          </Button>
        </Box>

        <Typography variant="caption" color="text.secondary">
          These are editable starting ideas, not live campaigns. Budget, schedule and final launch settings are chosen later.
        </Typography>
      </Stack>

      <StarterEditorDialog
        open={Boolean(editingStarter)}
        starter={editingStarter}
        onClose={() => setEditingStarter(null)}
        onSave={saveStarter}
      />
    </Container>
  );
}
