"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowForwardRounded,
  AutoAwesomeRounded,
  CheckCircleOutlineRounded,
  EditNoteRounded,
} from "@mui/icons-material";
import {
  Box,
  Breadcrumbs,
  Button,
  Card,
  CardContent,
  Chip,
  Stack,
  Typography,
} from "@mui/material";

const startOptions = [
  {
    title: "Start with a template",
    description:
      "Answer a few questions about your business and choose a campaign blueprint that fits your goal.",
    icon: AutoAwesomeRounded,
    accent: "primary" as const,
    badge: "Template-assisted setup",
    features: [
      "Business-personalized template suggestions",
      "Suggested campaign structure and ad copy",
      "Creative formats and targeting ideas",
    ],
    action: "Browse templates",
    onChoose: (router: ReturnType<typeof useRouter>) =>
      router.push("/dashboard/campaigns/template-picker"),
  },
  {
    title: "Build from scratch",
    description:
      "Start with your saved Business Profile. Adsyntra will research your business and prepare campaign copy and creative drafts before opening the builder.",
    icon: EditNoteRounded,
    accent: "default" as const,
    badge: "AI-assisted setup",
    features: [
      "Business context from your saved profile",
      "AI-generated draft copy for connected ad platforms",
      "Review and edit everything before launch",
    ],
    action: "Prepare campaign",
    onChoose: (router: ReturnType<typeof useRouter>) => {
      const draftId = typeof globalThis.crypto?.randomUUID === "function"
        ? globalThis.crypto.randomUUID()
        : "manual-" + Date.now() + "-" + Math.random().toString(36).slice(2, 10);
      router.push("/dashboard/campaigns/new?aiSetup=1&draftId=" + encodeURIComponent(draftId));
    },
  },
];

export default function CampaignStartPage() {
  const router = useRouter();

  return (
    <Box
      className="min-h-full w-full bg-slate-50/70 px-3 py-5 sm:px-5 lg:px-7"
      sx={{
        width: "100%",
        maxWidth: 1800,
        mx: "auto",
        boxSizing: "border-box",
      }}
    >
      <Stack spacing={{ xs: 3, md: 4 }}>
        <Breadcrumbs
          separator="›"
          aria-label="Breadcrumb"
          sx={{
            "& .MuiBreadcrumbs-separator": { color: "text.disabled", mx: 1 },
          }}
        >
          <Link
            href="/dashboard/campaigns"
            className="text-sm font-medium text-slate-500 no-underline hover:text-slate-800"
          >
            Campaigns
          </Link>
          <Typography color="text.primary" sx={{ fontSize: 13, fontWeight: 600 }}>
            New campaign
          </Typography>
        </Breadcrumbs>

        <Box
          sx={{
            display: "flex",
            flexDirection: { xs: "column", sm: "row" },
            alignItems: { xs: "flex-start", sm: "center" },
            justifyContent: "space-between",
            gap: 2,
            borderBottom: "1px solid",
            borderColor: "divider",
            pb: 3,
          }}
        >
          <Box>
            <Typography
              component="h1"
              variant="h4"
              sx={{
                fontSize: { xs: "1.65rem", md: "2rem" },
                fontWeight: 800,
                letterSpacing: "-0.035em",
                color: "text.primary",
              }}
            >
              Create a campaign
            </Typography>
            <Typography
              color="text.secondary"
              sx={{ mt: 0.75, maxWidth: 680, fontSize: 14, lineHeight: 1.7 }}
            >
              Choose how you want to get started. You can review your campaign
              settings before sending anything to an advertising platform.
            </Typography>
          </Box>
        </Box>

        <Box sx={{ width: "100%", maxWidth: 1120, mx: "auto" }}>
          <Box sx={{ mb: 2.5 }}>
            <Typography variant="h6" sx={{ fontWeight: 750, fontSize: 17 }}>
              Choose a starting point
            </Typography>
            <Typography color="text.secondary" sx={{ mt: 0.5, fontSize: 13 }}>
              Select the workflow that best matches how you want to create your campaign.
            </Typography>
          </Box>

          <Box
            sx={{
              display: "grid",
              gridTemplateColumns: {
                xs: "minmax(0, 1fr)",
                md: "repeat(2, minmax(0, 1fr))",
              },
              gap: 2.5,
              alignItems: "stretch",
            }}
          >
            {startOptions.map((option) => {
              const OptionIcon = option.icon;
              return (
                <Card
                  key={option.title}
                  variant="outlined"
                  sx={{
                    display: "flex",
                    height: "100%",
                    minHeight: { xs: 0, md: 340 },
                    borderRadius: 3,
                    borderColor: "divider",
                    bgcolor: "background.paper",
                    boxShadow: "0 1px 2px rgba(15, 23, 42, 0.04)",
                    transition:
                      "border-color 160ms ease, box-shadow 160ms ease, transform 160ms ease",
                    "&:hover": {
                      borderColor:
                        option.accent === "primary" ? "primary.main" : "text.secondary",
                      boxShadow: "0 10px 28px rgba(15, 23, 42, 0.08)",
                      transform: "translateY(-2px)",
                    },
                  }}
                >
                  <CardContent
                    sx={{
                      display: "flex",
                      flex: 1,
                      flexDirection: "column",
                      alignItems: "stretch",
                      p: { xs: 2.5, md: 3 },
                      "&:last-child": { pb: { xs: 2.5, md: 3 } },
                    }}
                  >
                    <Stack
                      direction="row"
                      alignItems="center"
                      justifyContent="space-between"
                      spacing={2}
                      sx={{ mb: 2.5 }}
                    >
                      <Box
                        sx={{
                          display: "grid",
                          placeItems: "center",
                          width: 46,
                          height: 46,
                          borderRadius: 2.5,
                          color:
                            option.accent === "primary"
                              ? "primary.main"
                              : "text.secondary",
                          bgcolor:
                            option.accent === "primary"
                              ? "action.selected"
                              : "action.hover",
                        }}
                      >
                        <OptionIcon sx={{ fontSize: 23 }} />
                      </Box>
                      <Chip
                        size="small"
                        label={option.badge}
                        variant="outlined"
                        color={option.accent === "primary" ? "primary" : "default"}
                        sx={{ fontWeight: 600, fontSize: 11 }}
                      />
                    </Stack>

                    <Typography
                      component="h2"
                      variant="h6"
                      sx={{ fontSize: 18, fontWeight: 800, color: "text.primary" }}
                    >
                      {option.title}
                    </Typography>
                    <Typography
                      color="text.secondary"
                      sx={{ mt: 1, minHeight: { md: 48 }, fontSize: 13.5, lineHeight: 1.7 }}
                    >
                      {option.description}
                    </Typography>

                    <Stack spacing={1.35} sx={{ mt: 2.5, mb: 3, flex: 1 }}>
                      {option.features.map((feature) => (
                        <Stack
                          key={feature}
                          direction="row"
                          spacing={1.1}
                          alignItems="flex-start"
                        >
                          <CheckCircleOutlineRounded
                            sx={{
                              mt: "2px",
                              flexShrink: 0,
                              fontSize: 17,
                              color:
                                option.accent === "primary"
                                  ? "primary.main"
                                  : "success.main",
                            }}
                          />
                          <Typography
                            color="text.secondary"
                            sx={{ fontSize: 13, lineHeight: 1.5 }}
                          >
                            {feature}
                          </Typography>
                        </Stack>
                      ))}
                    </Stack>

                    <Button
                      fullWidth
                      variant={option.accent === "primary" ? "contained" : "outlined"}
                      color={option.accent === "primary" ? "primary" : "inherit"}
                      endIcon={<ArrowForwardRounded />}
                      onClick={() => option.onChoose(router)}
                      disableElevation
                      sx={{
                        minHeight: 44,
                        borderRadius: 2,
                        textTransform: "none",
                        fontWeight: 700,
                      }}
                    >
                      {option.action}
                    </Button>
                  </CardContent>
                </Card>
              );
            })}
          </Box>

          <Typography
            color="text.secondary"
            sx={{ mt: 2.5, textAlign: "center", fontSize: 12 }}
          >
            Both options let you review campaign details before launch.
          </Typography>
        </Box>
      </Stack>
    </Box>
  );
}
