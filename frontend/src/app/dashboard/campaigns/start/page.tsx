"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowBackRounded,
  ArrowForwardRounded,
  AutoAwesomeRounded,
  EditNoteRounded,
} from "@mui/icons-material";
import {
  Box,
  Button,
  Card,
  CardContent,
  Container,
  Stack,
  Typography,
} from "@mui/material";

export default function CampaignStartPage() {
  const router = useRouter();

  return (
    <Container maxWidth="md" sx={{ py: { xs: 3, md: 6 } }}>
      <Stack spacing={{ xs: 3, md: 4 }}>
        <Box>
          <Button
            component={Link}
            href="/dashboard/campaigns"
            color="inherit"
            startIcon={<ArrowBackRounded />}
            sx={{
              mb: 3,
              px: 0,
              textTransform: "none",
              fontWeight: 600,
              color: "text.secondary",
              "&:hover": { bgcolor: "transparent", color: "text.primary" },
            }}
          >
            Back to campaigns
          </Button>

          <Typography
            variant="overline"
            sx={{ color: "primary.main", fontWeight: 800, letterSpacing: 1.2 }}
          >
            CAMPAIGN CREATION
          </Typography>
          <Typography
            component="h1"
            variant="h4"
            sx={{ mt: 0.5, fontWeight: 800, letterSpacing: "-0.03em" }}
          >
            How would you like to create your campaign?
          </Typography>
          <Typography
            color="text.secondary"
            sx={{ mt: 1, maxWidth: 650, lineHeight: 1.7 }}
          >
            Start with a ready-made campaign template tailored to your business,
            or build a campaign from a blank setup.
          </Typography>
        </Box>

        <Box
          sx={{
            display: "grid",
            gridTemplateColumns: { xs: "1fr", md: "repeat(2, minmax(0, 1fr))" },
            gap: 2.5,
          }}
        >
          <Card
            variant="outlined"
            sx={{
              display: "flex",
              minHeight: 280,
              borderRadius: 3,
              borderColor: "divider",
              transition: "border-color 160ms ease, box-shadow 160ms ease, transform 160ms ease",
              "&:hover": {
                borderColor: "primary.main",
                boxShadow: "0 12px 32px rgba(37, 99, 235, 0.10)",
                transform: "translateY(-2px)",
              },
            }}
          >
            <CardContent
              sx={{
                display: "flex",
                flex: 1,
                flexDirection: "column",
                alignItems: "flex-start",
                p: { xs: 2.5, md: 3 },
                "&:last-child": { pb: { xs: 2.5, md: 3 } },
              }}
            >
              <Box
                sx={{
                  display: "grid",
                  placeItems: "center",
                  width: 48,
                  height: 48,
                  mb: 2.5,
                  borderRadius: 2.5,
                  color: "primary.main",
                  bgcolor: "primary.50",
                }}
              >
                <AutoAwesomeRounded />
              </Box>
              <Typography variant="h6" sx={{ fontWeight: 800 }}>
                Use an existing template
              </Typography>
              <Typography color="text.secondary" sx={{ mt: 1, mb: 3, lineHeight: 1.7 }}>
                Tell us briefly about your business and browse campaign templates
                with suggested structure, messaging and creative direction.
              </Typography>
              <Box sx={{ flex: 1 }} />
              <Button
                variant="contained"
                endIcon={<ArrowForwardRounded />}
                onClick={() => router.push("/dashboard/campaigns/template-picker")}
                disableElevation
                sx={{ borderRadius: 2.5, px: 2.5, py: 1, textTransform: "none", fontWeight: 700 }}
              >
                Browse templates
              </Button>
            </CardContent>
          </Card>

          <Card
            variant="outlined"
            sx={{
              display: "flex",
              minHeight: 280,
              borderRadius: 3,
              borderColor: "divider",
              transition: "border-color 160ms ease, box-shadow 160ms ease, transform 160ms ease",
              "&:hover": {
                borderColor: "text.secondary",
                boxShadow: "0 12px 32px rgba(15, 23, 42, 0.08)",
                transform: "translateY(-2px)",
              },
            }}
          >
            <CardContent
              sx={{
                display: "flex",
                flex: 1,
                flexDirection: "column",
                alignItems: "flex-start",
                p: { xs: 2.5, md: 3 },
                "&:last-child": { pb: { xs: 2.5, md: 3 } },
              }}
            >
              <Box
                sx={{
                  display: "grid",
                  placeItems: "center",
                  width: 48,
                  height: 48,
                  mb: 2.5,
                  borderRadius: 2.5,
                  color: "text.secondary",
                  bgcolor: "action.hover",
                }}
              >
                <EditNoteRounded />
              </Box>
              <Typography variant="h6" sx={{ fontWeight: 800 }}>
                Start from scratch
              </Typography>
              <Typography color="text.secondary" sx={{ mt: 1, mb: 3, lineHeight: 1.7 }}>
                Open the campaign builder with a blank setup and configure the
                campaign, providers, targeting, budget and creatives yourself.
              </Typography>
              <Box sx={{ flex: 1 }} />
              <Button
                variant="outlined"
                color="inherit"
                endIcon={<ArrowForwardRounded />}
                onClick={() => router.push("/dashboard/campaigns/new")}
                sx={{ borderRadius: 2.5, px: 2.5, py: 1, textTransform: "none", fontWeight: 700 }}
              >
                Start building
              </Button>
            </CardContent>
          </Card>
        </Box>
      </Stack>
    </Container>
  );
}
