"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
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
  Stack,
  Typography,
} from "@mui/material";
import AutoAwesomeRoundedIcon from "@mui/icons-material/AutoAwesomeRounded";
import BusinessRoundedIcon from "@mui/icons-material/BusinessRounded";
import EditOutlinedIcon from "@mui/icons-material/EditOutlined";
import ArrowForwardRoundedIcon from "@mui/icons-material/ArrowForwardRounded";
import LanguageRoundedIcon from "@mui/icons-material/LanguageRounded";
import TrackChangesRoundedIcon from "@mui/icons-material/TrackChangesRounded";
import CampaignRoundedIcon from "@mui/icons-material/CampaignRounded";
import StarterEditorDialog from "@/features/business-starter-kit/starter-editor-dialog";
import {
  buildStarterCampaignHref,
  DESTINATION_LABELS,
  GOAL_OPTIONS,
  INDUSTRY_LABELS,
} from "@/features/business-starter-kit/business-starter-kit.demo";
import { loadBusinessStarterKit, saveBusinessStarterKit } from "@/features/business-starter-kit/business-starter-kit.storage";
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

  return (
    <Container maxWidth="xl" sx={{ py: { xs: 2, md: 3.5 }, px: { xs: 1.5, sm: 3 } }}>
      <Stack spacing={3}>
        <Box
          sx={{
            position: "relative",
            overflow: "hidden",
            borderRadius: 4,
            border: "1px solid",
            borderColor: "divider",
            p: { xs: 2.5, md: 4 },
            background: "linear-gradient(115deg, #ffffff 0%, #eff6ff 65%, #eef2ff 100%)",
          }}
        >
          <Box sx={{ position: "absolute", right: -48, top: -72, width: 220, height: 220, borderRadius: "50%", bgcolor: "rgba(99,102,241,.08)" }} />
          <Box sx={{ position: "relative", display: "flex", flexWrap: "wrap", alignItems: "flex-end", justifyContent: "space-between", gap: 2 }}>
            <Box sx={{ maxWidth: 700 }}>
              <Chip
                icon={<AutoAwesomeRoundedIcon sx={{ fontSize: 16 }} />}
                label="BUSINESS STARTER KIT"
                size="small"
                sx={{ mb: 1.5, bgcolor: "rgba(37,99,235,.09)", color: "#1d4ed8", fontWeight: 800, letterSpacing: ".05em" }}
              />
              <Typography variant="h4" fontWeight={800} sx={{ color: "#0f172a", letterSpacing: "-.035em", lineHeight: 1.15 }}>
                Start with your business. Build campaigns from there.
              </Typography>
              <Typography color="text.secondary" sx={{ mt: 1, maxWidth: 650, lineHeight: 1.7 }}>
                Save a few useful campaign starting points for your business. Edit them now, reuse them later, and move into the detailed campaign playbooks only when you are ready.
              </Typography>
            </Box>
            <Button
              component={Link}
              href={kit ? "/dashboard/business-kit/setup?mode=edit" : "/dashboard/business-kit/setup"}
              variant="contained"
              startIcon={kit ? <EditOutlinedIcon /> : <AutoAwesomeRoundedIcon />}
              sx={{ borderRadius: 2.5, px: 2.25, py: 1.2, whiteSpace: "nowrap" }}
            >
              {kit ? "Edit business details" : "Set up my business"}
            </Button>
          </Box>
        </Box>

        <Alert severity="info" icon={<AutoAwesomeRoundedIcon fontSize="small" />}>
          Interactive UI prototype: starter suggestions are sample content and are saved only in this browser. No AI service, backend API or advertising account is being called.
        </Alert>

        {!kit ? (
          <Card variant="outlined" sx={{ borderRadius: 3, borderStyle: "dashed", bgcolor: "background.paper" }}>
            <CardContent sx={{ py: { xs: 5, md: 8 }, textAlign: "center" }}>
              <Avatar sx={{ width: 64, height: 64, mx: "auto", mb: 2, bgcolor: "primary.50", color: "primary.main" }}>
                <BusinessRoundedIcon sx={{ fontSize: 30 }} />
              </Avatar>
              <Typography variant="h5" fontWeight={800}>Your business kit starts here</Typography>
              <Typography color="text.secondary" sx={{ maxWidth: 560, mx: "auto", mt: 1, mb: 3, lineHeight: 1.7 }}>
                Tell AdSyntra what your business does. Review the suggested business profile, then get a small set of editable campaign starters tailored to that description.
              </Typography>
              <Stack direction={{ xs: "column", sm: "row" }} spacing={1.25} justifyContent="center">
                <Button component={Link} href="/dashboard/business-kit/setup" variant="contained" size="large" endIcon={<ArrowForwardRoundedIcon />}>
                  Describe my business
                </Button>
                <Button component={Link} href="/dashboard/business-kit/setup?sample=1" variant="outlined" size="large">
                  Preview with sample business
                </Button>
              </Stack>
            </CardContent>
          </Card>
        ) : (
          <>
            <Card variant="outlined" sx={{ borderRadius: 3 }}>
              <CardContent sx={{ p: { xs: 2, md: 3 } }}>
                <Box sx={{ display: "flex", flexWrap: "wrap", alignItems: "flex-start", justifyContent: "space-between", gap: 2 }}>
                  <Box sx={{ display: "flex", alignItems: "flex-start", gap: 1.5, minWidth: 0 }}>
                    <Avatar sx={{ bgcolor: "primary.50", color: "primary.main", width: 48, height: 48 }}>
                      <BusinessRoundedIcon />
                    </Avatar>
                    <Box sx={{ minWidth: 0 }}>
                      <Typography variant="overline" color="text.secondary" fontWeight={800}>YOUR BUSINESS SNAPSHOT</Typography>
                      <Typography variant="h5" fontWeight={800}>{kit.business.businessName}</Typography>
                      <Stack direction="row" spacing={0.75} useFlexGap flexWrap="wrap" sx={{ mt: 1 }}>
                        <Chip size="small" label={kit.business.industryLabel || INDUSTRY_LABELS[kit.business.industry]} />
                        <Chip size="small" variant="outlined" label={kit.business.businessModel.replace(/_/g, " ")} />
                        {kit.business.websiteUrl && (
                          <Chip size="small" variant="outlined" icon={<LanguageRoundedIcon />} label={kit.business.websiteUrl.replace(/^https?:\/\//, "").replace(/\/$/, "")} />
                        )}
                      </Stack>
                    </Box>
                  </Box>
                  <Button component={Link} href="/dashboard/business-kit/setup?mode=edit" size="small" startIcon={<EditOutlinedIcon />}>
                    Edit snapshot
                  </Button>
                </Box>
                <Divider sx={{ my: 2 }} />
                <Typography variant="body2" sx={{ lineHeight: 1.7 }}>{kit.business.description}</Typography>
                <Box className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-3">
                  <Box className="rounded-xl bg-slate-50 p-3">
                    <Typography variant="caption" color="text.secondary" fontWeight={700}>PRIMARY OFFERING</Typography>
                    <Typography variant="body2" fontWeight={700} sx={{ mt: 0.5 }}>{kit.business.primaryOffering}</Typography>
                  </Box>
                  <Box className="rounded-xl bg-slate-50 p-3">
                    <Typography variant="caption" color="text.secondary" fontWeight={700}>CUSTOMERS</Typography>
                    <Typography variant="body2" fontWeight={700} sx={{ mt: 0.5 }}>{kit.business.customerSummary}</Typography>
                  </Box>
                  <Box className="rounded-xl bg-slate-50 p-3">
                    <Typography variant="caption" color="text.secondary" fontWeight={700}>VALUE PROPOSITION</Typography>
                    <Typography variant="body2" fontWeight={700} sx={{ mt: 0.5 }}>{kit.business.valueProposition}</Typography>
                  </Box>
                </Box>
              </CardContent>
            </Card>

            <Box sx={{ display: "flex", flexWrap: "wrap", alignItems: "flex-end", justifyContent: "space-between", gap: 1.5 }}>
              <Box>
                <Typography variant="h5" fontWeight={800}>Your campaign starters</Typography>
                <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>
                  These are reusable starting configurations, not ready-to-launch campaigns.
                </Typography>
              </Box>
              <Chip label={kit.starters.length + " saved starters"} color="primary" variant="outlined" />
            </Box>

            {kit.starters.length === 0 ? (
              <Alert severity="warning">No starter configurations are saved. Edit your business details and generate suggestions again.</Alert>
            ) : (
              <Box className="grid grid-cols-1 gap-4 lg:grid-cols-2 xl:grid-cols-3">
                {kit.starters.map((starter, index) => (
                  <Card key={starter.id} variant="outlined" sx={{ borderRadius: 3, height: "100%", display: "flex", flexDirection: "column", transition: "box-shadow .18s, transform .18s", "&:hover": { boxShadow: 4, transform: "translateY(-2px)" } }}>
                    <CardContent sx={{ p: 2.5, display: "flex", flexDirection: "column", flex: 1 }}>
                      <Box sx={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 1 }}>
                        <Chip size="small" color="primary" variant="outlined" label={"STARTER " + String(index + 1).padStart(2, "0")} />
                        {starter.userEdited && <Chip size="small" color="success" label="Customized" />}
                      </Box>
                      <Typography variant="h6" fontWeight={800} sx={{ mt: 1.75, lineHeight: 1.3 }}>{starter.title}</Typography>
                      <Typography variant="body2" color="text.secondary" sx={{ mt: 0.75, minHeight: 48, lineHeight: 1.65 }}>{starter.summary}</Typography>
                      <Stack direction="row" spacing={0.75} useFlexGap flexWrap="wrap" sx={{ mt: 1.75 }}>
                        <Chip size="small" label={goalLabel(starter.goal)} />
                        <Chip size="small" variant="outlined" icon={<CampaignRoundedIcon />} label={providerLabel(starter)} />
                      </Stack>
                      <Divider sx={{ my: 2 }} />
                      <Stack spacing={1.25} sx={{ flex: 1 }}>
                        <Box sx={{ display: "flex", gap: 1, alignItems: "flex-start" }}>
                          <LanguageRoundedIcon sx={{ fontSize: 18, color: "text.secondary", mt: 0.1 }} />
                          <Box>
                            <Typography variant="caption" color="text.secondary">Suggested destination</Typography>
                            <Typography variant="body2" fontWeight={700}>{DESTINATION_LABELS[starter.destinationType]}</Typography>
                            {starter.destinationUrl && <Typography variant="caption" color="text.secondary" sx={{ overflowWrap: "anywhere" }}>{starter.destinationUrl}</Typography>}
                          </Box>
                        </Box>
                        <Box sx={{ display: "flex", gap: 1, alignItems: "flex-start" }}>
                          <TrackChangesRoundedIcon sx={{ fontSize: 18, color: "text.secondary", mt: 0.1 }} />
                          <Box>
                            <Typography variant="caption" color="text.secondary">Conversion idea</Typography>
                            <Typography variant="body2">{starter.conversionIdea}</Typography>
                          </Box>
                        </Box>
                      </Stack>
                      <Divider sx={{ my: 2 }} />
                      <Stack direction="row" spacing={1}>
                        <Button fullWidth variant="outlined" startIcon={<EditOutlinedIcon />} onClick={() => setEditingStarter(starter)}>
                          Edit
                        </Button>
                        <Button fullWidth variant="contained" component={Link} href={buildStarterCampaignHref(starter)} endIcon={<ArrowForwardRoundedIcon />}>
                          Use starter
                        </Button>
                      </Stack>
                    </CardContent>
                  </Card>
                ))}
              </Box>
            )}

            <Card variant="outlined" sx={{ borderRadius: 3, bgcolor: "rgba(239,246,255,.55)" }}>
              <CardContent sx={{ display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: 2 }}>
                <Box sx={{ maxWidth: 650 }}>
                  <Typography fontWeight={800}>Ready to create a specific campaign?</Typography>
                  <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>
                    Pick a saved starter to open the detailed playbook gallery, or explore the full catalogue and choose a different approach.
                  </Typography>
                </Box>
                <Button component={Link} href="/dashboard/campaigns/templates" variant="outlined" endIcon={<ArrowForwardRoundedIcon />}>
                  Browse all playbooks
                </Button>
              </CardContent>
            </Card>
          </>
        )}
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
