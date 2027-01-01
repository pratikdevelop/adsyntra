"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useAuth } from "@clerk/nextjs";
import {
  Alert,
  Avatar,
  Box,
  Button,
  Card,
  CardContent,
  Chip,
  CircularProgress,
  GlobalStyles,
  MenuItem,
  Skeleton,
  Snackbar,
  TextField,
  Typography,
} from "@mui/material";
import GeneralSettingsIcon from "@mui/icons-material/TuneRounded";
import NotificationsNoneRoundedIcon from "@mui/icons-material/NotificationsNoneRounded";
import DashboardCustomizeRoundedIcon from "@mui/icons-material/DashboardCustomizeRounded";
import PrivacyTipOutlinedIcon from "@mui/icons-material/PrivacyTipOutlined";
import CableOutlinedIcon from "@mui/icons-material/CableOutlined";
import CreditCardOutlinedIcon from "@mui/icons-material/CreditCardOutlined";
import CheckCircleRoundedIcon from "@mui/icons-material/CheckCircleRounded";
import SaveRoundedIcon from "@mui/icons-material/SaveRounded";
import StorefrontRoundedIcon from "@mui/icons-material/StorefrontRounded";
import ArrowOutwardRoundedIcon from "@mui/icons-material/ArrowOutwardRounded";
import { authenticatedApiRequest } from "@/lib/api";

type SectionKey = "general" | "business" | "notifications" | "workspace" | "privacy";
type UserSettings = {
  appearance: { theme: "system" | "light" | "dark" };
  localization: {
    timezone: string;
    locale: string;
    dateFormat: "locale" | "DD/MM/YYYY" | "MM/DD/YYYY" | "YYYY-MM-DD";
  };
  dashboard: {
    defaultDateRange: "7d" | "30d" | "90d";
    defaultProvider: "googleAds" | "metaAds" | "lastUsed";
    defaultLandingPage: "overview" | "campaigns";
  };
};

type BusinessProfile = {
  businessName: string;
  brandName?: string;
  industry: { code: string; label: string };
  businessModel: "STORE_FRONT" | "SERVICE_AREA" | "HYBRID" | "ONLINE_ONLY";
  websiteUrl?: string;
  landingPageUrl?: string;
  productPriceRange?: string;
  monthlyAdBudget?: number;
  targetLocations: string[];
  preferredLanguages: string[];
  businessEmail: string;
  phoneE164?: string;
  countryCode: string;
  timezone: string;
  currency: string;
  description?: string;
  serviceAreas: string[];
  address?: {
    line1: string;
    line2?: string;
    locality: string;
    administrativeArea?: string;
    postalCode?: string;
    countryCode: string;
  };
  marketingContext?: {
    productOrService?: string;
    targetCustomer?: string;
    differentiator?: string;
    workflow?: string;
  };
};

type ApiResponse = { success: boolean; message?: string; settings: UserSettings };
type BusinessProfileApiResponse = {
  success: boolean;
  message?: string;
  profile?: BusinessProfile | null;
};
type ToastState = { open: boolean; message: string; severity: "success" | "error" | "info" };

const DEFAULT_SETTINGS: UserSettings = {
  appearance: { theme: "system" },
  localization: { timezone: "UTC", locale: "en", dateFormat: "locale" },
  dashboard: { defaultDateRange: "30d", defaultProvider: "lastUsed", defaultLandingPage: "overview" },
};

const EMPTY_BUSINESS_PROFILE: BusinessProfile = {
  businessName: "",
  brandName: "",
  industry: { code: "", label: "" },
  businessModel: "ONLINE_ONLY",
  websiteUrl: "",
  landingPageUrl: "",
  productPriceRange: "",
  monthlyAdBudget: undefined,
  targetLocations: [],
  preferredLanguages: [],
  businessEmail: "",
  phoneE164: "",
  countryCode: "IN",
  timezone: "Asia/Kolkata",
  currency: "INR",
  description: "",
  serviceAreas: [],
  marketingContext: {
    productOrService: "",
    targetCustomer: "",
    differentiator: "",
    workflow: "",
  },
};

const SECTIONS: Array<{ key: SectionKey; label: string; description: string; icon: typeof GeneralSettingsIcon }> = [
  { key: "general", label: "General", description: "Appearance & regional preferences", icon: GeneralSettingsIcon },
  { key: "business", label: "Business", description: "Brand, website & advertising context", icon: StorefrontRoundedIcon },
  { key: "workspace", label: "Workspace", description: "Dashboard defaults", icon: DashboardCustomizeRoundedIcon },
  { key: "notifications", label: "Notifications", description: "Alerts and product updates", icon: NotificationsNoneRoundedIcon },
  { key: "privacy", label: "Data & privacy", description: "Your information and account data", icon: PrivacyTipOutlinedIcon },
];

/* ========================================================================== */
/*  Animations                                                                */
/* ========================================================================== */

const GLOBAL_ANIMATIONS = {
  "@keyframes stFadeUp": {
    from: { opacity: 0, transform: "translateY(10px)" },
    to: { opacity: 1, transform: "translateY(0)" },
  },
  "@keyframes stFadeIn": {
    from: { opacity: 0 },
    to: { opacity: 1 },
  },
  "@keyframes stSpin": {
    to: { transform: "rotate(360deg)" },
  },
  "@media (prefers-reduced-motion: reduce)": {
    "*, *::before, *::after": {
      animationDuration: "0.01ms !important",
      animationIterationCount: "1 !important",
      transitionDuration: "0.01ms !important",
    },
  },
};

const reveal = (delay = 0) => ({
  animation: "stFadeUp 0.45s cubic-bezier(0.16, 1, 0.3, 1) both",
  animationDelay: `${delay}ms`,
});

/* ========================================================================== */
/*  Shared styling                                                            */
/* ========================================================================== */

const fieldSx = {
  "& .MuiOutlinedInput-root": {
    borderRadius: 1.5,
    fontSize: 13,
    bgcolor: "#F8FAFC",
    transition: "background-color .15s, border-color .15s",
    "& fieldset": { borderColor: "#E2E8F0" },
    "&:hover fieldset": { borderColor: "#CBD5E1" },
    "&.Mui-focused": { bgcolor: "#FFFFFF" },
    "&.Mui-focused fieldset": { borderColor: "#4F46E5", borderWidth: 1 },
    "& .MuiSelect-select": { py: 1 },
  },
  "& .MuiInputBase-input": { fontSize: 13 },
  "& .MuiInputLabel-root": { fontSize: 13 },
  "& .MuiFormHelperText-root": { fontSize: 11, mx: 0, mt: 0.75, lineHeight: 1.4 },
};

const cardSx = {
  borderRadius: 2,
  borderColor: "#E2E8F0",
  transition: "box-shadow .2s, border-color .2s",
  "&:hover": { boxShadow: "0 6px 20px rgba(15,23,42,.05)", borderColor: "#CBD5E1" },
};

/* ========================================================================== */
/*  Reusable card with header                                                 */
/* ========================================================================== */

function SettingsCard({
  title,
  description,
  icon,
  children,
}: {
  title: string;
  description?: string;
  icon?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <Card variant="outlined" sx={cardSx}>
      <CardContent sx={{ p: { xs: 2.25, sm: 3 }, "&:last-child": { pb: { xs: 2.25, sm: 3 } } }}>
        <Box sx={{ display: "flex", alignItems: "flex-start", gap: 1.5, mb: description ? 0.75 : 2.5 }}>
          {icon && (
            <Box
              sx={{
                width: 32,
                height: 32,
                borderRadius: 1.25,
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                bgcolor: "#EEF2FF",
                color: "#4F46E5",
                flexShrink: 0,
              }}
            >
              {icon}
            </Box>
          )}
          <Box sx={{ minWidth: 0 }}>
            <Typography
              sx={{
                fontSize: 15,
                fontWeight: 700,
                letterSpacing: "-0.01em",
                color: "text.primary",
                lineHeight: 1.35,
              }}
            >
              {title}
            </Typography>
            {description && (
              <Typography sx={{ mt: 0.25, fontSize: 13, color: "text.secondary", lineHeight: 1.55 }}>
                {description}
              </Typography>
            )}
          </Box>
        </Box>
        {description && <Box sx={{ height: 1.5 }} />}
        {children}
      </CardContent>
    </Card>
  );
}

/* ========================================================================== */
/*  Save bar                                                                  */
/* ========================================================================== */

function SaveBar({
  label,
  dirty,
  saving,
  onDiscard,
  onSave,
  saveLabel,
}: {
  label: string;
  dirty: boolean;
  saving: boolean;
  onDiscard: () => void;
  onSave: () => void;
  saveLabel: string;
}) {
  return (
    <Box
      sx={{
        display: "flex",
        flexWrap: "wrap",
        alignItems: "center",
        justifyContent: "space-between",
        gap: 2,
        p: 2.25,
        borderRadius: 2,
        border: dirty ? "1px solid #C7D2FE" : "1px solid #E2E8F0",
        bgcolor: dirty ? "#F5F7FF" : "#FFFFFF",
        transition: "background-color .25s, border-color .25s, box-shadow .25s",
        boxShadow: dirty ? "0 6px 20px rgba(79,70,229,.08)" : "none",
      }}
    >
      <Box sx={{ display: "flex", alignItems: "center", gap: 1.25, minWidth: 0 }}>
        <Box
          sx={{
            width: 6,
            height: 6,
            borderRadius: "50%",
            bgcolor: dirty ? "#F59E0B" : "#10B981",
            transition: "background-color .25s",
            flexShrink: 0,
          }}
        />
        <Box sx={{ minWidth: 0 }}>
          <Typography sx={{ fontSize: 13, fontWeight: 700, color: "text.primary" }}>
            {label}
          </Typography>
          <Typography sx={{ fontSize: 12, color: "text.secondary", lineHeight: 1.45 }}>
            {dirty ? "You have unsaved changes." : "All changes are saved."}
          </Typography>
        </Box>
      </Box>
      <Box sx={{ display: "flex", alignItems: "center", gap: 1 }}>
        {dirty && (
          <Button
            variant="text"
            color="inherit"
            disabled={saving}
            onClick={onDiscard}
            sx={{
              borderRadius: 1.5,
              textTransform: "none",
              fontWeight: 600,
              fontSize: 12,
              color: "#64748B",
              "&:hover": { bgcolor: "#F1F5F9", color: "#0F172A" },
            }}
          >
            Discard
          </Button>
        )}
        <Button
          variant="contained"
          disableElevation
          disabled={!dirty || saving}
          startIcon={
            saving ? (
              <CircularProgress size={14} color="inherit" />
            ) : (
              <SaveRoundedIcon sx={{ fontSize: 16 }} />
            )
          }
          onClick={onSave}
          sx={{
            borderRadius: 1.5,
            textTransform: "none",
            fontWeight: 700,
            fontSize: 13,
            px: 2.25,
            bgcolor: "#4F46E5",
            boxShadow: "0 1px 2px rgba(15,23,42,.08)",
            "&:hover": {
              bgcolor: "#4338CA",
              boxShadow: "0 2px 8px rgba(79,70,229,.25)",
            },
            "&.Mui-disabled": { bgcolor: "#E2E8F0", color: "#94A3B8" },
          }}
        >
          {saving ? "Saving…" : saveLabel}
        </Button>
      </Box>
    </Box>
  );
}

/* ========================================================================== */
/*  Main page                                                                 */
/* ========================================================================== */

export default function SettingsPage() {
  const { getToken, isLoaded, isSignedIn } = useAuth();
  const [activeSection, setActiveSection] = useState<SectionKey>("general");
  const [settings, setSettings] = useState<UserSettings>(DEFAULT_SETTINGS);
  const [savedSettings, setSavedSettings] = useState<UserSettings>(DEFAULT_SETTINGS);
  const [businessProfile, setBusinessProfile] = useState<BusinessProfile>(EMPTY_BUSINESS_PROFILE);
  const [savedBusinessProfile, setSavedBusinessProfile] = useState<BusinessProfile>(EMPTY_BUSINESS_PROFILE);
  const [hasBusinessProfile, setHasBusinessProfile] = useState(false);
  const [loading, setLoading] = useState(true);
  const [savingSection, setSavingSection] = useState<"general" | "business" | "workspace" | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [toast, setToast] = useState<ToastState>({ open: false, message: "", severity: "success" });

  const showToast = useCallback((message: string, severity: ToastState["severity"] = "success") => {
    setToast({ open: true, message, severity });
  }, []);

  const loadSettings = useCallback(async () => {
    if (!isLoaded || !isSignedIn) return;
    setLoading(true);
    setLoadError(null);
    try {
      const token = await getToken();
      if (!token) throw new Error("Your session has expired. Please sign in again.");
      const [settingsResponse, businessResponse] = await Promise.all([
        authenticatedApiRequest("/api/user-settings", token) as Promise<ApiResponse>,
        authenticatedApiRequest("/api/onboarding/business-profile", token) as Promise<BusinessProfileApiResponse>,
      ]);
      if (!settingsResponse?.success || !settingsResponse.settings) throw new Error("The settings service returned an invalid response.");
      setSettings(settingsResponse.settings);
      setSavedSettings(settingsResponse.settings);

      if (businessResponse?.success && businessResponse.profile) {
        const profile = {
          ...EMPTY_BUSINESS_PROFILE,
          ...businessResponse.profile,
          industry: businessResponse.profile.industry ?? EMPTY_BUSINESS_PROFILE.industry,
          targetLocations: businessResponse.profile.targetLocations ?? [],
          preferredLanguages: businessResponse.profile.preferredLanguages ?? [],
          serviceAreas: businessResponse.profile.serviceAreas ?? [],
          marketingContext: {
            ...EMPTY_BUSINESS_PROFILE.marketingContext,
            ...(businessResponse.profile.marketingContext ?? {}),
          },
        };
        setBusinessProfile(profile);
        setSavedBusinessProfile(profile);
        setHasBusinessProfile(true);
      } else {
        setBusinessProfile(EMPTY_BUSINESS_PROFILE);
        setSavedBusinessProfile(EMPTY_BUSINESS_PROFILE);
        setHasBusinessProfile(false);
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : "Unable to load your settings.";
      setLoadError(message);
      showToast(message, "error");
    } finally {
      setLoading(false);
    }
  }, [getToken, isLoaded, isSignedIn, showToast]);

  useEffect(() => {
    void loadSettings();
  }, [loadSettings]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const root = document.documentElement;
    const applyTheme = () => {
      const resolved =
        settings.appearance.theme === "system"
          ? window.matchMedia("(prefers-color-scheme: dark)").matches
            ? "dark"
            : "light"
          : settings.appearance.theme;
      root.dataset.theme = resolved;
    };
    applyTheme();
    const media = window.matchMedia("(prefers-color-scheme: dark)");
    if (settings.appearance.theme !== "system") return;
    media.addEventListener("change", applyTheme);
    return () => media.removeEventListener("change", applyTheme);
  }, [settings.appearance.theme]);

  const sectionDirty = useMemo(
    () => ({
      general:
        JSON.stringify({ appearance: settings.appearance, localization: settings.localization }) !==
        JSON.stringify({ appearance: savedSettings.appearance, localization: savedSettings.localization }),
      business: JSON.stringify(businessProfile) !== JSON.stringify(savedBusinessProfile),
      workspace: JSON.stringify(settings.dashboard) !== JSON.stringify(savedSettings.dashboard),
    }),
    [settings, savedSettings, businessProfile, savedBusinessProfile],
  );

  const saveSection = async (section: "general" | "business" | "workspace") => {
    setSavingSection(section);
    try {
      const token = await getToken();
      if (!token) throw new Error("Your session has expired. Please sign in again.");
      if (section === "business") {
        const payload = {
          ...businessProfile,
          monthlyAdBudget:
            businessProfile.monthlyAdBudget === undefined || Number.isNaN(businessProfile.monthlyAdBudget)
              ? null
              : businessProfile.monthlyAdBudget,
          brandName: businessProfile.brandName?.trim() || null,
          websiteUrl: businessProfile.websiteUrl?.trim() || null,
          landingPageUrl: businessProfile.landingPageUrl?.trim() || null,
          productPriceRange: businessProfile.productPriceRange?.trim() || null,
          phoneE164: businessProfile.phoneE164?.trim() || null,
          description: businessProfile.description?.trim() || null,
        };
        const response = (await authenticatedApiRequest("/api/onboarding/business-profile", token, {
          method: hasBusinessProfile ? "PATCH" : "POST",
          body: JSON.stringify(payload),
        })) as BusinessProfileApiResponse;
        if (!response?.success || !response.profile) {
          throw new Error(response?.message || "The business profile could not be saved.");
        }
        const profile = {
          ...EMPTY_BUSINESS_PROFILE,
          ...response.profile,
          industry: response.profile.industry ?? EMPTY_BUSINESS_PROFILE.industry,
          targetLocations: response.profile.targetLocations ?? [],
          preferredLanguages: response.profile.preferredLanguages ?? [],
          serviceAreas: response.profile.serviceAreas ?? [],
          marketingContext: {
            ...EMPTY_BUSINESS_PROFILE.marketingContext,
            ...(response.profile.marketingContext ?? {}),
          },
        };
        setBusinessProfile(profile);
        setSavedBusinessProfile(profile);
        setHasBusinessProfile(true);
        showToast(response.message || "Business profile saved.", "success");
        return;
      }

      const payload =
        section === "general"
          ? { appearance: settings.appearance, localization: settings.localization }
          : { dashboard: settings.dashboard };
      const response = (await authenticatedApiRequest("/api/user-settings", token, {
        method: "PATCH",
        body: JSON.stringify(payload),
      })) as ApiResponse;
      if (!response?.success || !response.settings)
        throw new Error(response?.message || "Your settings could not be saved.");
      setSettings(response.settings);
      setSavedSettings(response.settings);
      if (section === "general" && typeof window !== "undefined") {
        window.dispatchEvent(
          new CustomEvent("adsyntra:theme-preference", {
            detail: { theme: response.settings.appearance.theme },
          }),
        );
      }
      showToast(response.message || "Settings saved successfully.", "success");
    } catch (error) {
      showToast(error instanceof Error ? error.message : "Unable to save settings.", "error");
    } finally {
      setSavingSection(null);
    }
  };

  const updateAppearance = (theme: UserSettings["appearance"]["theme"]) => {
    setSettings((current) => ({ ...current, appearance: { ...current.appearance, theme } }));
  };
  const updateLocalization = <K extends keyof UserSettings["localization"]>(
    key: K,
    value: UserSettings["localization"][K],
  ) => {
    setSettings((current) => ({
      ...current,
      localization: { ...current.localization, [key]: value },
    }));
  };
  const updateDashboard = <K extends keyof UserSettings["dashboard"]>(
    key: K,
    value: UserSettings["dashboard"][K],
  ) => {
    setSettings((current) => ({ ...current, dashboard: { ...current.dashboard, [key]: value } }));
  };

  const updateBusinessProfile = <K extends keyof BusinessProfile>(key: K, value: BusinessProfile[K]) => {
    setBusinessProfile((current) => {
      const next = { ...current, [key]: value };
      if (key === "countryCode" && current.address) {
        next.address = { ...current.address, countryCode: String(value).toUpperCase() };
      }
      return next;
    });
  };

  const updateBusinessMarketingContext = (
    key: "productOrService" | "targetCustomer" | "differentiator" | "workflow",
    value: string,
  ) => {
    setBusinessProfile((current) => ({
      ...current,
      marketingContext: {
        ...EMPTY_BUSINESS_PROFILE.marketingContext,
        ...(current.marketingContext ?? {}),
        [key]: value,
      },
    }));
  };

  const updateBusinessAddress = (
    key: "line1" | "line2" | "locality" | "administrativeArea" | "postalCode",
    value: string,
  ) => {
    setBusinessProfile((current) => ({
      ...current,
      address: {
        line1: current.address?.line1 ?? "",
        line2: current.address?.line2,
        locality: current.address?.locality ?? "",
        administrativeArea: current.address?.administrativeArea,
        postalCode: current.address?.postalCode,
        countryCode: current.countryCode,
        [key]: value,
      },
    }));
  };

  const splitCsv = (value: string) =>
    value
      .split(",")
      .map((item) => item.trim())
      .filter(Boolean);

  const discardSection = (section: "general" | "business" | "workspace") => {
    if (section === "general") {
      setSettings((current) => ({
        ...current,
        appearance: savedSettings.appearance,
        localization: savedSettings.localization,
      }));
      return;
    }
    if (section === "business") {
      setBusinessProfile(savedBusinessProfile);
      return;
    }
    setSettings((current) => ({ ...current, dashboard: savedSettings.dashboard }));
  };

  const currentSection = SECTIONS.find((section) => section.key === activeSection) ?? SECTIONS[0]!;
  const SectionIcon = currentSection.icon;

  /* ── Loading ─────────────────────────────────────── */
  if (!isLoaded || (isSignedIn && loading)) {
    return (
      <>
        <GlobalStyles styles={GLOBAL_ANIMATIONS} />
        <Box sx={{ mx: "auto", maxWidth: 1280, display: "flex", flexDirection: "column", gap: 3, pb: 5 }}>
          <Box>
            <Skeleton variant="text" width={160} height={18} />
            <Skeleton variant="text" width={200} height={40} sx={{ mt: 0.5 }} />
            <Skeleton variant="text" width="60%" height={18} sx={{ mt: 0.5 }} />
          </Box>
          <Box sx={{ display: "grid", gap: 2.5, gridTemplateColumns: { xs: "1fr", lg: "250px minmax(0, 1fr)" } }}>
            <Skeleton variant="rounded" height={280} />
            <Box sx={{ display: "flex", flexDirection: "column", gap: 2 }}>
              <Skeleton variant="rounded" height={120} />
              <Skeleton variant="rounded" height={220} />
              <Skeleton variant="rounded" height={80} />
            </Box>
          </Box>
        </Box>
      </>
    );
  }

  if (!isSignedIn) {
    return (
      <>
        <GlobalStyles styles={GLOBAL_ANIMATIONS} />
        <Card variant="outlined" sx={{ maxWidth: 900, mx: "auto", borderRadius: 2, borderColor: "#E2E8F0" }}>
          <CardContent>
            <Alert severity="info" sx={{ borderRadius: 1.5 }}>
              Sign in to manage your AdSyntra preferences.
            </Alert>
          </CardContent>
        </Card>
      </>
    );
  }

  return (
    <>
      <GlobalStyles styles={GLOBAL_ANIMATIONS} />
      <Box sx={{ mx: "auto", maxWidth: 1280, display: "flex", flexDirection: "column", gap: 3, pb: 5 }}>
        {/* ── Header ───────────────────────────────────── */}
        <Box
          sx={{
            ...reveal(0),
            display: "flex",
            flexDirection: { xs: "column", sm: "row" },
            alignItems: { sm: "flex-end" },
            justifyContent: "space-between",
            gap: 2,
          }}
        >
          <Box sx={{ minWidth: 0 }}>
            <Typography
              sx={{
                fontSize: 11,
                fontWeight: 700,
                letterSpacing: "0.14em",
                textTransform: "uppercase",
                color: "#4F46E5",
              }}
            >
              AdSyntra · Account
            </Typography>
            <Typography
              component="h1"
              sx={{
                mt: 0.5,
                fontSize: { xs: 22, sm: 28 },
                fontWeight: 800,
                letterSpacing: "-0.03em",
                color: "text.primary",
                lineHeight: 1.15,
              }}
            >
              Settings
            </Typography>
            <Typography sx={{ mt: 1, maxWidth: 680, fontSize: 14, color: "text.secondary", lineHeight: 1.65 }}>
              Control how AdSyntra looks, how your workspace opens, and how you manage your account.
            </Typography>
          </Box>
          <Box sx={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 1 }}>
            <Button
              component={Link}
              href="/dashboard/profile"
              variant="outlined"
              size="small"
              endIcon={<ArrowOutwardRoundedIcon sx={{ fontSize: 14 }} />}
              sx={{
                borderRadius: 1.5,
                textTransform: "none",
                fontWeight: 600,
                fontSize: 12,
                borderColor: "#E2E8F0",
                color: "#334155",
                "&:hover": { borderColor: "#CBD5E1", bgcolor: "#F8FAFC" },
              }}
            >
              My profile
            </Button>
            <Box
              component="span"
              sx={{
                display: "inline-flex",
                alignItems: "center",
                gap: 0.75,
                px: 1,
                py: 0.4,
                borderRadius: 999,
                bgcolor: "#ECFDF5",
                color: "#047857",
                fontSize: 11,
                fontWeight: 700,
              }}
            >
              <CheckCircleRoundedIcon sx={{ fontSize: 13 }} />
              Private to your account
            </Box>
          </Box>
        </Box>

        {loadError && (
          <Alert
            severity="error"
            sx={{ ...reveal(60), borderRadius: 2, alignItems: "center" }}
            action={
              <Button
                color="inherit"
                size="small"
                onClick={() => void loadSettings()}
                sx={{ textTransform: "none", fontWeight: 700, fontSize: 12 }}
              >
                Retry
              </Button>
            }
          >
            {loadError}
          </Alert>
        )}

        {/* ── Grid ─────────────────────────────────────── */}
        <Box
          sx={{
            ...reveal(60),
            display: "grid",
            gap: 2.5,
            gridTemplateColumns: { xs: "1fr", lg: "250px minmax(0, 1fr)" },
          }}
        >
          {/* ── Sidebar ─────────────────────────────── */}
          <aside style={{ alignSelf: "start", position: "sticky", top: 88 }}>
            <Box sx={{ display: "flex", flexDirection: "column", gap: 2 }}>
              <Card variant="outlined" sx={{ borderRadius: 2, borderColor: "#E2E8F0", p: 1 }}>
                {/* Desktop nav */}
                <Box sx={{ display: { xs: "none", lg: "block" } }}>
                  {SECTIONS.map((section) => {
                    const Icon = section.icon;
                    const active = activeSection === section.key;
                    return (
                      <Box
                        key={section.key}
                        component="button"
                        type="button"
                        onClick={() => setActiveSection(section.key)}
                        sx={{
                          position: "relative",
                          display: "flex",
                          alignItems: "center",
                          gap: 1.5,
                          width: "100%",
                          textAlign: "left",
                          px: 1.5,
                          py: 1.25,
                          borderRadius: 1.5,
                          border: 0,
                          cursor: "pointer",
                          bgcolor: active ? "#EEF2FF" : "transparent",
                          color: active ? "#4338CA" : "#475569",
                          transition: "background-color .2s, color .2s",
                          "&:hover": {
                            bgcolor: active ? "#EEF2FF" : "#F8FAFC",
                            color: active ? "#4338CA" : "#0F172A",
                          },
                          "&::before": {
                            content: '""',
                            position: "absolute",
                            left: 0,
                            top: "50%",
                            transform: "translateY(-50%)",
                            width: 3,
                            height: active ? "60%" : 0,
                            bgcolor: "#4F46E5",
                            borderRadius: 1,
                            transition: "height .2s",
                          },
                        }}
                      >
                        <Box
                          sx={{
                            width: 30,
                            height: 30,
                            borderRadius: 1,
                            display: "flex",
                            alignItems: "center",
                            justifyContent: "center",
                            bgcolor: active ? "#FFFFFF" : "#F1F5F9",
                            color: active ? "#4F46E5" : "#64748B",
                            flexShrink: 0,
                            transition: "background-color .2s, color .2s",
                          }}
                        >
                          <Icon sx={{ fontSize: 16 }} />
                        </Box>
                        <Box sx={{ minWidth: 0, flex: 1 }}>
                          <Typography
                            sx={{
                              fontSize: 13,
                              fontWeight: 700,
                              color: "inherit",
                              lineHeight: 1.3,
                            }}
                          >
                            {section.label}
                          </Typography>
                          <Typography
                            sx={{
                              mt: 0.25,
                              fontSize: 10.5,
                              color: active ? "#6366F1" : "#94A3B8",
                              lineHeight: 1.35,
                            }}
                          >
                            {section.description}
                          </Typography>
                        </Box>
                      </Box>
                    );
                  })}
                </Box>

                {/* Mobile select */}
                <Box sx={{ display: { xs: "block", lg: "none" }, p: 0.75 }}>
                  <TextField
                    select
                    fullWidth
                    size="small"
                    label="Settings section"
                    value={activeSection}
                    onChange={(event) => setActiveSection(event.target.value as SectionKey)}
                    sx={fieldSx}
                  >
                    {SECTIONS.map((section) => (
                      <MenuItem key={section.key} value={section.key} sx={{ fontSize: 13 }}>
                        {section.label}
                      </MenuItem>
                    ))}
                  </TextField>
                </Box>
              </Card>

              {/* Connected services card */}
              <Card
                variant="outlined"
                sx={{
                  borderRadius: 2,
                  borderColor: "#E2E8F0",
                  background: "linear-gradient(135deg, #EEF2FF 0%, #FFFFFF 100%)",
                }}
              >
                <CardContent sx={{ p: 2.25, "&:last-child": { pb: 2.25 } }}>
                  <Box sx={{ display: "flex", alignItems: "center", gap: 1.25 }}>
                    <Avatar sx={{ width: 28, height: 28, bgcolor: "#FFFFFF", color: "#4F46E5", boxShadow: "0 1px 2px rgba(15,23,42,.06)" }}>
                      <CableOutlinedIcon sx={{ fontSize: 15 }} />
                    </Avatar>
                    <Typography sx={{ fontSize: 13, fontWeight: 700, color: "text.primary" }}>
                      Connected services
                    </Typography>
                  </Box>
                  <Typography sx={{ mt: 1, fontSize: 11.5, color: "text.secondary", lineHeight: 1.55 }}>
                    Manage advertising account connections and billing in their dedicated workspaces.
                  </Typography>
                  <Button
                    component={Link}
                    href="/dashboard/provider"
                    fullWidth
                    variant="outlined"
                    size="small"
                    endIcon={<ArrowOutwardRoundedIcon sx={{ fontSize: 13 }} />}
                    sx={{
                      mt: 1.75,
                      justifyContent: "space-between",
                      textTransform: "none",
                      fontWeight: 600,
                      fontSize: 12,
                      borderRadius: 1.5,
                      borderColor: "#E2E8F0",
                      color: "#334155",
                      bgcolor: "#FFFFFF",
                      "&:hover": { borderColor: "#C7D2FE", bgcolor: "#FFFFFF", color: "#4338CA" },
                    }}
                  >
                    Provider settings
                  </Button>
                  <Button
                    component={Link}
                    href="/dashboard/billing"
                    fullWidth
                    variant="outlined"
                    size="small"
                    endIcon={<ArrowOutwardRoundedIcon sx={{ fontSize: 13 }} />}
                    sx={{
                      mt: 1,
                      justifyContent: "space-between",
                      textTransform: "none",
                      fontWeight: 600,
                      fontSize: 12,
                      borderRadius: 1.5,
                      borderColor: "#E2E8F0",
                      color: "#334155",
                      bgcolor: "#FFFFFF",
                      "&:hover": { borderColor: "#C7D2FE", bgcolor: "#FFFFFF", color: "#4338CA" },
                    }}
                  >
                    Billing &amp; plan
                  </Button>
                </CardContent>
              </Card>
            </Box>
          </aside>

          {/* ── Section content ─────────────────────── */}
          <Box sx={{ minWidth: 0, display: "flex", flexDirection: "column", gap: 2 }}>
            {/* Section header */}
            <Box
              key={`header-${activeSection}`}
              sx={{
                ...reveal(0),
                display: "flex",
                alignItems: "center",
                gap: 1.5,
              }}
            >
              <Box
                sx={{
                  width: 42,
                  height: 42,
                  borderRadius: 1.75,
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  bgcolor: "#EEF2FF",
                  color: "#4F46E5",
                  flexShrink: 0,
                }}
              >
                <SectionIcon sx={{ fontSize: 22 }} />
              </Box>
              <Box sx={{ minWidth: 0 }}>
                <Typography
                  component="h2"
                  sx={{
                    fontSize: 18,
                    fontWeight: 800,
                    letterSpacing: "-0.02em",
                    color: "text.primary",
                    lineHeight: 1.25,
                  }}
                >
                  {currentSection.label}
                </Typography>
                <Typography sx={{ mt: 0.25, fontSize: 13, color: "text.secondary" }}>
                  {currentSection.description}
                </Typography>
              </Box>
            </Box>

            {/* General */}
            {activeSection === "general" && (
              <Box key="general" sx={{ ...reveal(60), display: "flex", flexDirection: "column", gap: 2 }}>
                <SettingsCard
                  title="Appearance"
                  description="Choose how AdSyntra is displayed across your workspace."
                  icon={<GeneralSettingsIcon sx={{ fontSize: 16 }} />}
                >
                  <Box sx={{ display: "grid", gap: 2, gridTemplateColumns: { xs: "1fr", sm: "1fr 1fr" } }}>
                    <TextField
                      select
                      fullWidth
                      label="Theme"
                      size="small"
                      value={settings.appearance.theme}
                      onChange={(event) =>
                        updateAppearance(event.target.value as UserSettings["appearance"]["theme"])
                      }
                      sx={fieldSx}
                    >
                      <MenuItem value="system" sx={{ fontSize: 13 }}>
                        Use system preference
                      </MenuItem>
                      <MenuItem value="light" sx={{ fontSize: 13 }}>
                        Light
                      </MenuItem>
                      <MenuItem value="dark" sx={{ fontSize: 13 }}>
                        Dark
                      </MenuItem>
                    </TextField>
                    <Box
                      sx={{
                        p: 1.5,
                        borderRadius: 1.5,
                        border: "1px solid #E2E8F0",
                        bgcolor: "#F8FAFC",
                      }}
                    >
                      <Typography
                        sx={{
                          fontSize: 10,
                          fontWeight: 700,
                          letterSpacing: "0.06em",
                          textTransform: "uppercase",
                          color: "text.secondary",
                        }}
                      >
                        Current preview
                      </Typography>
                      <Box sx={{ mt: 1, display: "flex", alignItems: "center", gap: 1.25 }}>
                        <Box
                          sx={{
                            width: 28,
                            height: 28,
                            borderRadius: 1,
                            border: "1px solid #E2E8F0",
                            bgcolor:
                              settings.appearance.theme === "dark"
                                ? "#0F172A"
                                : settings.appearance.theme === "light"
                                  ? "#FFFFFF"
                                  : "linear-gradient(135deg, #FFFFFF 50%, #0F172A 50%)",
                          }}
                        />
                        <Typography sx={{ fontSize: 12, fontWeight: 600, color: "#334155" }}>
                          {settings.appearance.theme === "system"
                            ? "Follows your device"
                            : `${settings.appearance.theme[0]!.toUpperCase()}${settings.appearance.theme.slice(1)} appearance`}
                        </Typography>
                      </Box>
                    </Box>
                  </Box>
                </SettingsCard>

                <SettingsCard
                  title="Regional preferences"
                  description="These values control date and time formatting in preference-aware AdSyntra screens."
                  icon={<GeneralSettingsIcon sx={{ fontSize: 16 }} />}
                >
                  <Box sx={{ display: "grid", gap: 2, gridTemplateColumns: { xs: "1fr", sm: "1fr 1fr" } }}>
                    <TextField
                      fullWidth
                      size="small"
                      label="Timezone"
                      value={settings.localization.timezone}
                      onChange={(event) => updateLocalization("timezone", event.target.value)}
                      helperText="Use an IANA name, for example Asia/Kolkata."
                      sx={fieldSx}
                    />
                    <TextField
                      fullWidth
                      size="small"
                      label="Locale"
                      value={settings.localization.locale}
                      onChange={(event) => updateLocalization("locale", event.target.value)}
                      helperText="For example en-IN, en-US or en-GB."
                      sx={fieldSx}
                    />
                    <TextField
                      select
                      fullWidth
                      size="small"
                      label="Date format"
                      value={settings.localization.dateFormat}
                      onChange={(event) =>
                        updateLocalization(
                          "dateFormat",
                          event.target.value as UserSettings["localization"]["dateFormat"],
                        )
                      }
                      sx={fieldSx}
                    >
                      <MenuItem value="locale" sx={{ fontSize: 13 }}>
                        Use locale default
                      </MenuItem>
                      <MenuItem value="DD/MM/YYYY" sx={{ fontSize: 13 }}>
                        DD/MM/YYYY
                      </MenuItem>
                      <MenuItem value="MM/DD/YYYY" sx={{ fontSize: 13 }}>
                        MM/DD/YYYY
                      </MenuItem>
                      <MenuItem value="YYYY-MM-DD" sx={{ fontSize: 13 }}>
                        YYYY-MM-DD
                      </MenuItem>
                    </TextField>
                  </Box>
                </SettingsCard>

                <SaveBar
                  label="General preferences"
                  dirty={sectionDirty.general}
                  saving={savingSection === "general"}
                  onDiscard={() => discardSection("general")}
                  onSave={() => void saveSection("general")}
                  saveLabel="Save changes"
                />
              </Box>
            )}

            {/* Business */}
            {activeSection === "business" && (
              <Box key="business" sx={{ ...reveal(60), display: "flex", flexDirection: "column", gap: 2 }}>
                <SettingsCard
                  title="Business details"
                  description="These details are reused by campaign creation and AI planning. Keep them accurate and keep provider credentials in Provider Settings."
                  icon={<StorefrontRoundedIcon sx={{ fontSize: 16 }} />}
                >
                  {!hasBusinessProfile && (
                    <Alert severity="info" sx={{ mb: 2, borderRadius: 1.5, fontSize: 12 }}>
                      No saved business profile was found. Complete the required fields and save to create it.
                    </Alert>
                  )}
                  <Box sx={{ display: "grid", gap: 2, gridTemplateColumns: { xs: "1fr", sm: "1fr 1fr" } }}>
                    <TextField required fullWidth size="small" label="Business name" value={businessProfile.businessName} onChange={(event) => updateBusinessProfile("businessName", event.target.value)} inputProps={{ maxLength: 160 }} sx={fieldSx} />
                    <TextField fullWidth size="small" label="Brand name" value={businessProfile.brandName ?? ""} onChange={(event) => updateBusinessProfile("brandName", event.target.value)} inputProps={{ maxLength: 160 }} sx={fieldSx} />
                    <TextField required fullWidth size="small" label="Industry" value={businessProfile.industry.label} onChange={(event) => updateBusinessProfile("industry", { code: businessProfile.industry.code || "OTHER", label: event.target.value })} inputProps={{ maxLength: 120 }} sx={fieldSx} />
                    <TextField select required fullWidth size="small" label="Business model" value={businessProfile.businessModel} onChange={(event) => updateBusinessProfile("businessModel", event.target.value as BusinessProfile["businessModel"])} sx={fieldSx}>
                      <MenuItem value="STORE_FRONT" sx={{ fontSize: 13 }}>Storefront</MenuItem>
                      <MenuItem value="SERVICE_AREA" sx={{ fontSize: 13 }}>Service area</MenuItem>
                      <MenuItem value="HYBRID" sx={{ fontSize: 13 }}>Hybrid</MenuItem>
                      <MenuItem value="ONLINE_ONLY" sx={{ fontSize: 13 }}>Online only</MenuItem>
                    </TextField>
                    <TextField fullWidth size="small" label="Website" value={businessProfile.websiteUrl ?? ""} onChange={(event) => updateBusinessProfile("websiteUrl", event.target.value)} inputProps={{ maxLength: 2048 }} helperText="Use a full HTTP or HTTPS URL." sx={fieldSx} />
                    <TextField fullWidth size="small" label="Landing page" value={businessProfile.landingPageUrl ?? ""} onChange={(event) => updateBusinessProfile("landingPageUrl", event.target.value)} inputProps={{ maxLength: 2048 }} sx={fieldSx} />
                    <TextField required fullWidth size="small" label="Business email" value={businessProfile.businessEmail} onChange={(event) => updateBusinessProfile("businessEmail", event.target.value)} inputProps={{ maxLength: 320 }} sx={fieldSx} />
                    <TextField fullWidth size="small" label="Phone" value={businessProfile.phoneE164 ?? ""} onChange={(event) => updateBusinessProfile("phoneE164", event.target.value)} helperText="International format, for example +919876543210." inputProps={{ maxLength: 16 }} sx={fieldSx} />
                    <TextField required fullWidth size="small" label="Country code" value={businessProfile.countryCode} onChange={(event) => updateBusinessProfile("countryCode", event.target.value.toUpperCase())} inputProps={{ maxLength: 2 }} helperText="Two-letter ISO country code." sx={fieldSx} />
                    <TextField required fullWidth size="small" label="Timezone" value={businessProfile.timezone} onChange={(event) => updateBusinessProfile("timezone", event.target.value)} helperText="IANA timezone, for example Asia/Kolkata." sx={fieldSx} />
                    <TextField required fullWidth size="small" label="Currency" value={businessProfile.currency} onChange={(event) => updateBusinessProfile("currency", event.target.value.toUpperCase())} inputProps={{ maxLength: 3 }} helperText="Three-letter ISO currency code." sx={fieldSx} />
                    <TextField fullWidth size="small" label="Typical product or service price range" value={businessProfile.productPriceRange ?? ""} onChange={(event) => updateBusinessProfile("productPriceRange", event.target.value)} inputProps={{ maxLength: 120 }} sx={fieldSx} />
                    <TextField fullWidth size="small" type="number" label="Monthly ad budget" value={businessProfile.monthlyAdBudget ?? ""} onChange={(event) => updateBusinessProfile("monthlyAdBudget", event.target.value === "" ? undefined : Number(event.target.value))} inputProps={{ min: 0, max: 1000000000, step: "0.01" }} sx={fieldSx} />
                    <TextField fullWidth size="small" label="Target locations" value={(businessProfile.targetLocations ?? []).join(", ")} onChange={(event) => updateBusinessProfile("targetLocations", splitCsv(event.target.value))} helperText="Comma-separated locations." sx={fieldSx} />
                    <TextField fullWidth size="small" label="Preferred languages" value={(businessProfile.preferredLanguages ?? []).join(", ")} onChange={(event) => updateBusinessProfile("preferredLanguages", splitCsv(event.target.value))} helperText="Comma-separated, for example English, Hindi." sx={fieldSx} />
                    <TextField fullWidth size="small" label="Service areas" value={(businessProfile.serviceAreas ?? []).join(", ")} onChange={(event) => updateBusinessProfile("serviceAreas", splitCsv(event.target.value))} helperText="Required for service-area businesses." sx={fieldSx} />
                    <TextField fullWidth multiline minRows={3} size="small" label="Business description" value={businessProfile.description ?? ""} onChange={(event) => updateBusinessProfile("description", event.target.value)} inputProps={{ maxLength: 2000 }} sx={{ ...fieldSx, gridColumn: { xs: "1", sm: "1 / -1" } }} />
                  </Box>
                </SettingsCard>

                <SettingsCard
                  title="Marketing context"
                  description="This context helps AI suggest relevant campaign strategy. It is planning information, not a guarantee of provider eligibility."
                  icon={<DashboardCustomizeRoundedIcon sx={{ fontSize: 16 }} />}
                >
                  <Box sx={{ display: "grid", gap: 2, gridTemplateColumns: { xs: "1fr", sm: "1fr 1fr" } }}>
                    <TextField fullWidth multiline minRows={2} size="small" label="Products or services" value={businessProfile.marketingContext?.productOrService ?? ""} onChange={(event) => updateBusinessMarketingContext("productOrService", event.target.value)} inputProps={{ maxLength: 500 }} sx={fieldSx} />
                    <TextField fullWidth multiline minRows={2} size="small" label="Target customer" value={businessProfile.marketingContext?.targetCustomer ?? ""} onChange={(event) => updateBusinessMarketingContext("targetCustomer", event.target.value)} inputProps={{ maxLength: 500 }} sx={fieldSx} />
                    <TextField fullWidth multiline minRows={2} size="small" label="Differentiator" value={businessProfile.marketingContext?.differentiator ?? ""} onChange={(event) => updateBusinessMarketingContext("differentiator", event.target.value)} inputProps={{ maxLength: 500 }} sx={fieldSx} />
                    <TextField fullWidth multiline minRows={2} size="small" label="Sales or service workflow" value={businessProfile.marketingContext?.workflow ?? ""} onChange={(event) => updateBusinessMarketingContext("workflow", event.target.value)} inputProps={{ maxLength: 500 }} sx={fieldSx} />
                  </Box>
                </SettingsCard>

                {(businessProfile.businessModel === "STORE_FRONT" || businessProfile.businessModel === "HYBRID") && (
                  <SettingsCard
                    title="Business address"
                    description="Required for storefront and hybrid business profiles."
                    icon={<StorefrontRoundedIcon sx={{ fontSize: 16 }} />}
                  >
                    <Box sx={{ display: "grid", gap: 2, gridTemplateColumns: { xs: "1fr", sm: "1fr 1fr" } }}>
                      <TextField required fullWidth size="small" label="Address line 1" value={businessProfile.address?.line1 ?? ""} onChange={(event) => updateBusinessAddress("line1", event.target.value)} inputProps={{ maxLength: 200 }} sx={fieldSx} />
                      <TextField fullWidth size="small" label="Address line 2" value={businessProfile.address?.line2 ?? ""} onChange={(event) => updateBusinessAddress("line2", event.target.value)} inputProps={{ maxLength: 200 }} sx={fieldSx} />
                      <TextField required fullWidth size="small" label="City or locality" value={businessProfile.address?.locality ?? ""} onChange={(event) => updateBusinessAddress("locality", event.target.value)} inputProps={{ maxLength: 120 }} sx={fieldSx} />
                      <TextField fullWidth size="small" label="State or administrative area" value={businessProfile.address?.administrativeArea ?? ""} onChange={(event) => updateBusinessAddress("administrativeArea", event.target.value)} inputProps={{ maxLength: 120 }} sx={fieldSx} />
                      <TextField fullWidth size="small" label="Postal code" value={businessProfile.address?.postalCode ?? ""} onChange={(event) => updateBusinessAddress("postalCode", event.target.value)} inputProps={{ maxLength: 32 }} sx={fieldSx} />
                    </Box>
                  </SettingsCard>
                )}

                <SaveBar
                  label="Business profile"
                  dirty={sectionDirty.business}
                  saving={savingSection === "business"}
                  onDiscard={() => discardSection("business")}
                  onSave={() => void saveSection("business")}
                  saveLabel="Save business details"
                />
              </Box>
            )}

            {/* Workspace */}
            {activeSection === "workspace" && (
              <Box key="workspace" sx={{ ...reveal(60), display: "flex", flexDirection: "column", gap: 2 }}>
                <SettingsCard
                  title="Dashboard defaults"
                  description="Choose the initial reporting context when you open your AdSyntra workspace."
                  icon={<DashboardCustomizeRoundedIcon sx={{ fontSize: 16 }} />}
                >
                  <Box sx={{ display: "grid", gap: 2, gridTemplateColumns: { xs: "1fr", sm: "1fr 1fr" } }}>
                    <TextField select fullWidth size="small" label="Default reporting range" value={settings.dashboard.defaultDateRange} onChange={(event) => updateDashboard("defaultDateRange", event.target.value as UserSettings["dashboard"]["defaultDateRange"])} sx={fieldSx}>
                      <MenuItem value="7d" sx={{ fontSize: 13 }}>Last 7 days</MenuItem>
                      <MenuItem value="30d" sx={{ fontSize: 13 }}>Last 30 days</MenuItem>
                      <MenuItem value="90d" sx={{ fontSize: 13 }}>Last 90 days</MenuItem>
                    </TextField>
                    <TextField select fullWidth size="small" label="Default advertising provider" value={settings.dashboard.defaultProvider} onChange={(event) => updateDashboard("defaultProvider", event.target.value as UserSettings["dashboard"]["defaultProvider"])} sx={fieldSx}>
                      <MenuItem value="lastUsed" sx={{ fontSize: 13 }}>Last used provider</MenuItem>
                      <MenuItem value="googleAds" sx={{ fontSize: 13 }}>Google Ads</MenuItem>
                      <MenuItem value="metaAds" sx={{ fontSize: 13 }}>Meta Ads</MenuItem>
                    </TextField>
                    <TextField select fullWidth size="small" label="Default landing page" value={settings.dashboard.defaultLandingPage} onChange={(event) => updateDashboard("defaultLandingPage", event.target.value as UserSettings["dashboard"]["defaultLandingPage"])} sx={fieldSx}>
                      <MenuItem value="overview" sx={{ fontSize: 13 }}>Overview dashboard</MenuItem>
                      <MenuItem value="campaigns" sx={{ fontSize: 13 }}>Campaign management</MenuItem>
                    </TextField>
                  </Box>
                </SettingsCard>

                <SettingsCard
                  title="Connected advertising accounts"
                  description="Your Google Ads and Meta Ads OAuth connections are managed separately from your AdSyntra sign-in identity."
                  icon={<CableOutlinedIcon sx={{ fontSize: 16 }} />}
                >
                  <Box sx={{ display: "grid", gap: 1.5, gridTemplateColumns: { xs: "1fr", sm: "1fr 1fr" } }}>
                    <Box
                      component={Link}
                      href="/dashboard/provider"
                      sx={{
                        display: "block",
                        textDecoration: "none",
                        borderRadius: 1.5,
                        border: "1px solid #E2E8F0",
                        p: 2,
                        bgcolor: "#FFFFFF",
                        transition: "all .2s",
                        "&:hover": { borderColor: "#C7D2FE", bgcolor: "#F5F7FF", transform: "translateY(-2px)", boxShadow: "0 6px 20px rgba(79,70,229,.08)" },
                      }}
                    >
                      <Box sx={{ display: "flex", alignItems: "center", gap: 1.25 }}>
                        <Box sx={{ width: 28, height: 28, borderRadius: 1, bgcolor: "#EEF2FF", color: "#4F46E5", display: "flex", alignItems: "center", justifyContent: "center" }}>
                          <CableOutlinedIcon sx={{ fontSize: 15 }} />
                        </Box>
                        <Typography sx={{ fontSize: 13, fontWeight: 700, color: "text.primary" }}>
                          Manage provider connections
                        </Typography>
                      </Box>
                      <Typography sx={{ mt: 1, fontSize: 11.5, color: "text.secondary", lineHeight: 1.55 }}>
                        Connect accounts, choose active ad accounts, and review provider access.
                      </Typography>
                    </Box>
                    <Box
                      component={Link}
                      href="/dashboard/billing"
                      sx={{
                        display: "block",
                        textDecoration: "none",
                        borderRadius: 1.5,
                        border: "1px solid #E2E8F0",
                        p: 2,
                        bgcolor: "#FFFFFF",
                        transition: "all .2s",
                        "&:hover": { borderColor: "#C7D2FE", bgcolor: "#F5F7FF", transform: "translateY(-2px)", boxShadow: "0 6px 20px rgba(79,70,229,.08)" },
                      }}
                    >
                      <Box sx={{ display: "flex", alignItems: "center", gap: 1.25 }}>
                        <Box sx={{ width: 28, height: 28, borderRadius: 1, bgcolor: "#EEF2FF", color: "#4F46E5", display: "flex", alignItems: "center", justifyContent: "center" }}>
                          <CreditCardOutlinedIcon sx={{ fontSize: 15 }} />
                        </Box>
                        <Typography sx={{ fontSize: 13, fontWeight: 700, color: "text.primary" }}>
                          Manage billing
                        </Typography>
                      </Box>
                      <Typography sx={{ mt: 1, fontSize: 11.5, color: "text.secondary", lineHeight: 1.55 }}>
                        View plan and billing details in the existing billing workspace.
                      </Typography>
                    </Box>
                  </Box>
                </SettingsCard>

                <SaveBar
                  label="Workspace defaults"
                  dirty={sectionDirty.workspace}
                  saving={savingSection === "workspace"}
                  onDiscard={() => discardSection("workspace")}
                  onSave={() => void saveSection("workspace")}
                  saveLabel="Save changes"
                />
              </Box>
            )}

            {/* Notifications */}
            {activeSection === "notifications" && (
              <Box key="notifications" sx={{ ...reveal(60), display: "flex", flexDirection: "column", gap: 2 }}>
                <SettingsCard
                  title="Notification preferences"
                  description="You will be able to choose which account and campaign events should notify you."
                  icon={<NotificationsNoneRoundedIcon sx={{ fontSize: 16 }} />}
                >
                  <Alert
                    severity="info"
                    sx={{ mb: 2, borderRadius: 1.5, fontSize: 12, borderColor: "#C7D2FE", bgcolor: "#F5F7FF" }}
                  >
                    Notification delivery is not connected to an email or in-app notification service yet. We are keeping these controls unavailable rather than implying that alerts will be delivered.
                  </Alert>
                  <Box sx={{ display: "flex", flexDirection: "column" }}>
                    {[
                      ["Sync failures", "Know when an advertising account sync fails."],
                      ["Provider connection issues", "Know when Google Ads or Meta access needs attention."],
                      ["Campaign status changes", "Receive updates when campaigns change status."],
                      ["Budget alerts", "Get notified about configured budget thresholds."],
                      ["AI creative completion", "Know when generated assets are ready."],
                      ["Weekly summary", "Receive a weekly performance overview."],
                    ].map(([title, description], index, arr) => (
                      <Box
                        key={title}
                        sx={{
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "space-between",
                          gap: 2,
                          py: 2,
                          borderBottom: index < arr.length - 1 ? "1px solid #F1F5F9" : "none",
                        }}
                      >
                        <Box sx={{ minWidth: 0 }}>
                          <Typography sx={{ fontSize: 13, fontWeight: 700, color: "text.primary" }}>
                            {title}
                          </Typography>
                          <Typography sx={{ mt: 0.25, fontSize: 12, color: "text.secondary", lineHeight: 1.5 }}>
                            {description}
                          </Typography>
                        </Box>
                        <Box
                          component="span"
                          sx={{
                            px: 1,
                            py: 0.25,
                            borderRadius: 999,
                            fontSize: 11,
                            fontWeight: 700,
                            bgcolor: "#F1F5F9",
                            color: "#64748B",
                            flexShrink: 0,
                          }}
                        >
                          Coming soon
                        </Box>
                      </Box>
                    ))}
                  </Box>
                </SettingsCard>
              </Box>
            )}

            {/* Privacy */}
            {activeSection === "privacy" && (
              <Box key="privacy" sx={{ ...reveal(60), display: "flex", flexDirection: "column", gap: 2 }}>
                <SettingsCard
                  title="Your data & privacy"
                  description="AdSyntra account data is associated with your authenticated Clerk user ID. Provider credentials are stored separately from these profile preferences."
                  icon={<PrivacyTipOutlinedIcon sx={{ fontSize: 16 }} />}
                >
                  <Box sx={{ display: "flex", flexDirection: "column", gap: 1.5 }}>
                    <Box
                      sx={{
                        borderRadius: 1.5,
                        border: "1px solid #E2E8F0",
                        p: 2,
                        bgcolor: "#FFFFFF",
                      }}
                    >
                      <Typography sx={{ fontSize: 13, fontWeight: 700, color: "text.primary" }}>
                        Data export
                      </Typography>
                      <Typography sx={{ mt: 0.5, fontSize: 12, color: "text.secondary", lineHeight: 1.6 }}>
                        A user-scoped export is planned. It is not enabled until all AdSyntra-owned data sources can be included safely.
                      </Typography>
                      <Box
                        component="span"
                        sx={{
                          display: "inline-flex",
                          mt: 1.25,
                          px: 1,
                          py: 0.25,
                          borderRadius: 999,
                          fontSize: 11,
                          fontWeight: 700,
                          bgcolor: "#F1F5F9",
                          color: "#64748B",
                        }}
                      >
                        Not available yet
                      </Box>
                    </Box>
                    <Box
                      sx={{
                        borderRadius: 1.5,
                        border: "1px solid #FDE68A",
                        p: 2,
                        bgcolor: "#FFFBEB",
                      }}
                    >
                      <Typography sx={{ fontSize: 13, fontWeight: 700, color: "#B45309" }}>
                        Delete AdSyntra account
                      </Typography>
                      <Typography sx={{ mt: 0.5, fontSize: 12, color: "#78350F", lineHeight: 1.6 }}>
                        Account deletion is intentionally unavailable until provider token revocation, owned-record cleanup, billing retention and retry-safe deletion have been implemented and tested.
                      </Typography>
                      <Box
                        component="span"
                        sx={{
                          display: "inline-flex",
                          mt: 1.25,
                          px: 1,
                          py: 0.25,
                          borderRadius: 999,
                          fontSize: 11,
                          fontWeight: 700,
                          bgcolor: "#FEF3C7",
                          color: "#B45309",
                        }}
                      >
                        Disabled for safety
                      </Box>
                    </Box>
                  </Box>
                </SettingsCard>

                <SettingsCard
                  title="Account shortcuts"
                  description="Manage identity and connected services in their respective areas."
                  icon={<GeneralSettingsIcon sx={{ fontSize: 16 }} />}
                >
                  <Box sx={{ display: "flex", flexWrap: "wrap", gap: 1 }}>
                    <Button
                      component={Link}
                      href="/dashboard/profile"
                      variant="outlined"
                      size="small"
                      endIcon={<ArrowOutwardRoundedIcon sx={{ fontSize: 13 }} />}
                      sx={{
                        textTransform: "none",
                        fontWeight: 600,
                        fontSize: 12,
                        borderRadius: 1.5,
                        borderColor: "#E2E8F0",
                        color: "#334155",
                        "&:hover": { borderColor: "#C7D2FE", bgcolor: "#F5F7FF", color: "#4338CA" },
                      }}
                    >
                      Open profile
                    </Button>
                    <Button
                      component={Link}
                      href="/dashboard/provider"
                      variant="outlined"
                      size="small"
                      endIcon={<ArrowOutwardRoundedIcon sx={{ fontSize: 13 }} />}
                      sx={{
                        textTransform: "none",
                        fontWeight: 600,
                        fontSize: 12,
                        borderRadius: 1.5,
                        borderColor: "#E2E8F0",
                        color: "#334155",
                        "&:hover": { borderColor: "#C7D2FE", bgcolor: "#F5F7FF", color: "#4338CA" },
                      }}
                    >
                      Provider settings
                    </Button>
                    <Button
                      component={Link}
                      href="/dashboard/billing"
                      variant="outlined"
                      size="small"
                      endIcon={<ArrowOutwardRoundedIcon sx={{ fontSize: 13 }} />}
                      sx={{
                        textTransform: "none",
                        fontWeight: 600,
                        fontSize: 12,
                        borderRadius: 1.5,
                        borderColor: "#E2E8F0",
                        color: "#334155",
                        "&:hover": { borderColor: "#C7D2FE", bgcolor: "#F5F7FF", color: "#4338CA" },
                      }}
                    >
                      Billing
                    </Button>
                  </Box>
                </SettingsCard>
              </Box>
            )}
          </Box>
        </Box>
      </Box>

      <Snackbar
        open={toast.open}
        autoHideDuration={4500}
        onClose={() => setToast((current) => ({ ...current, open: false }))}
        anchorOrigin={{ vertical: "top", horizontal: "right" }}
      >
        <Alert
          severity={toast.severity}
          variant="filled"
          onClose={() => setToast((current) => ({ ...current, open: false }))}
          sx={{ width: "100%", borderRadius: 1.5, fontSize: 12, animation: "stFadeIn 0.25s ease-out both" }}
        >
          {toast.message}
        </Alert>
      </Snackbar>
    </>
  );
}