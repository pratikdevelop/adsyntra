"use client";

import Link from "next/link";
import { useEffect, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import {
  Alert,
  Avatar,
  Box,
  Button,
  Card,
  CardContent,
  CircularProgress,
  Container,
  Stack,
  TextField,
  Typography,
} from "@mui/material";
import ArrowBackRoundedIcon from "@mui/icons-material/ArrowBackRounded";
import ArrowForwardRoundedIcon from "@mui/icons-material/ArrowForwardRounded";
import AutoAwesomeRoundedIcon from "@mui/icons-material/AutoAwesomeRounded";
import BusinessRoundedIcon from "@mui/icons-material/BusinessRounded";
import LanguageRoundedIcon from "@mui/icons-material/LanguageRounded";
import {
  createBusinessSnapshot,
  createStarterSuggestions,
} from "@/features/business-starter-kit/business-starter-kit.demo";
import {
  loadBusinessStarterKit,
  saveBusinessStarterKit,
} from "@/features/business-starter-kit/business-starter-kit.storage";
import type { BusinessStarterKit } from "@/features/business-starter-kit/business-starter-kit.types";

export default function BusinessStarterKitSetupPage() {
  const router = useRouter();
  const [loaded, setLoaded] = useState(false);
  const [businessName, setBusinessName] = useState("");
  const [description, setDescription] = useState("");
  const [websiteUrl, setWebsiteUrl] = useState("");
  const [existingKit, setExistingKit] = useState<BusinessStarterKit | null>(null);
  const [urlError, setUrlError] = useState("");
  const [descriptionError, setDescriptionError] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    const currentKit = loadBusinessStarterKit();
    const params = new URLSearchParams(window.location.search);

    if (params.get("mode") === "edit" && currentKit) {
      setExistingKit(currentKit);
      setBusinessName(currentKit.business.businessName === "Your business" ? "" : currentKit.business.businessName);
      setDescription(currentKit.business.description);
      setWebsiteUrl(currentKit.business.websiteUrl);
    } else if (params.get("sample") === "1") {
      setBusinessName("BrightHome Services");
      setDescription(
        "We provide home cleaning and deep-cleaning services for homes and small offices. Customers can request a quote through our website.",
      );
      setWebsiteUrl("https://brighthome.example");
    }

    setLoaded(true);
  }, []);

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setUrlError("");
    setDescriptionError("");

    const trimmedDescription = description.trim();
    if (trimmedDescription.length < 20) {
      setDescriptionError("Please describe your business in at least 20 characters.");
      return;
    }

    const trimmedWebsite = websiteUrl.trim();
    if (trimmedWebsite) {
      try {
        const parsed = new URL(trimmedWebsite);
        if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
          throw new Error("Unsupported protocol");
        }
      } catch {
        setUrlError("Enter a valid website URL, including https://.");
        return;
      }
    }

    setSaving(true);
    const now = new Date().toISOString();
    const business = createBusinessSnapshot({
      businessName,
      description: trimmedDescription,
      websiteUrl: trimmedWebsite,
    });

    if (existingKit) {
      saveBusinessStarterKit({
        ...existingKit,
        business: { ...business, reviewedAt: now },
        updatedAt: now,
      });
    } else {
      saveBusinessStarterKit({
        schemaVersion: 1,
        business: { ...business, reviewedAt: now },
        starters: createStarterSuggestions({ ...business, reviewedAt: now }),
        savedAt: now,
        updatedAt: now,
        demoMode: true,
      });
    }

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
    <Container maxWidth="md" sx={{ py: { xs: 3, md: 6 }, px: { xs: 1.5, sm: 3 } }}>
      <Stack spacing={3}>
        <Button
          component={Link}
          href="/dashboard/business-kit"
          color="inherit"
          startIcon={<ArrowBackRoundedIcon />}
          sx={{ alignSelf: "flex-start" }}
        >
          Back
        </Button>

        <Box sx={{ display: "flex", alignItems: "center", gap: 1.5 }}>
          <Avatar sx={{ width: 48, height: 48, bgcolor: "primary.50", color: "primary.main" }}>
            <BusinessRoundedIcon />
          </Avatar>
          <Box>
            <Typography variant="overline" color="primary.main" fontWeight={800}>
              BUSINESS SETUP
            </Typography>
            <Typography variant="h4" fontWeight={800} sx={{ letterSpacing: "-.03em", lineHeight: 1.15 }}>
              {existingKit ? "Update your business" : "Tell us about your business"}
            </Typography>
          </Box>
        </Box>

        <Typography color="text.secondary" sx={{ lineHeight: 1.7, maxWidth: 680 }}>
          A short description is enough to get started. AdSyntra will suggest a few useful campaign starting points that you can edit whenever you need.
        </Typography>

        <Card variant="outlined" sx={{ borderRadius: 3 }}>
          <CardContent sx={{ p: { xs: 2, md: 3.5 } }}>
            <Box component="form" onSubmit={handleSubmit}>
              <Stack spacing={2.5}>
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
                  label="What does your business do?"
                  value={description}
                  onChange={(event) => {
                    setDescription(event.target.value);
                    setDescriptionError("");
                  }}
                  placeholder="We provide home cleaning and deep-cleaning services for homes and small offices. Our customers can request a quote online."
                  error={Boolean(descriptionError)}
                  helperText={descriptionError || "Mention what you offer and who your customers are. That's all we need for now."}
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
                  helperText={urlError || "You can add this later too."}
                  InputProps={{
                    startAdornment: <LanguageRoundedIcon sx={{ color: "text.secondary", mr: 1, fontSize: 19 }} />,
                  }}
                />

                <Alert severity="info" icon={<AutoAwesomeRoundedIcon fontSize="small" />}>
                  You don't need to choose an industry, goal or advertising platform here. We'll suggest a simple starting point based on your description.
                </Alert>

                <Box sx={{ display: "flex", justifyContent: "flex-end" }}>
                  <Button
                    type="submit"
                    variant="contained"
                    size="large"
                    disabled={saving || description.trim().length < 20}
                    endIcon={<ArrowForwardRoundedIcon />}
                    sx={{ borderRadius: 2.5, px: 2.5, py: 1.2 }}
                  >
                    {saving ? "Saving..." : existingKit ? "Save business details" : "Show my campaign starters"}
                  </Button>
                </Box>
              </Stack>
            </Box>
          </CardContent>
        </Card>
      </Stack>
    </Container>
  );
}
