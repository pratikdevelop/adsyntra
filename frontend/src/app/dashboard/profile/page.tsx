"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { useUser } from "@clerk/nextjs";
import {
  Alert,
  Avatar,
  Box,
  Button,
  Card,
  CardContent,
  Chip,
  CircularProgress,
  Divider,
  GlobalStyles,
  Skeleton,
  Snackbar,
  Stack,
  Typography,
} from "@mui/material";
import EditRoundedIcon from "@mui/icons-material/EditRounded";
import EmailOutlinedIcon from "@mui/icons-material/EmailOutlined";
import PhoneIphoneRoundedIcon from "@mui/icons-material/PhoneIphoneRounded";
import VerifiedRoundedIcon from "@mui/icons-material/VerifiedRounded";
import PhotoCameraRoundedIcon from "@mui/icons-material/PhotoCameraRounded";
import SecurityRoundedIcon from "@mui/icons-material/SecurityRounded";
import LoginRoundedIcon from "@mui/icons-material/LoginRounded";
import SaveRoundedIcon from "@mui/icons-material/SaveRounded";
import SettingsOutlinedIcon from "@mui/icons-material/SettingsOutlined";
import ArrowOutwardRoundedIcon from "@mui/icons-material/ArrowOutwardRounded";
import CalendarMonthRoundedIcon from "@mui/icons-material/CalendarMonthRounded";
import AccountTreeRoundedIcon from "@mui/icons-material/AccountTreeRounded";

type ToastState = { open: boolean; message: string; severity: "success" | "error" };

/* ========================================================================== */
/*  Animations                                                                */
/* ========================================================================== */

const GLOBAL_ANIMATIONS = {
  "@keyframes prFadeUp": {
    from: { opacity: 0, transform: "translateY(10px)" },
    to: { opacity: 1, transform: "translateY(0)" },
  },
  "@keyframes prFadeIn": {
    from: { opacity: 0 },
    to: { opacity: 1 },
  },
  "@keyframes prSpin": {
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
  animation: "prFadeUp 0.45s cubic-bezier(0.16, 1, 0.3, 1) both",
  animationDelay: `${delay}ms`,
});

/* ========================================================================== */
/*  Shared card with header                                                   */
/* ========================================================================== */

function InfoCard({
  title,
  description,
  icon,
  children,
}: {
  title: string;
  description?: string;
  icon: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <Card
      variant="outlined"
      sx={{
        borderRadius: 2,
        borderColor: "#E2E8F0",
        transition: "box-shadow .2s, border-color .2s",
        "&:hover": { boxShadow: "0 6px 20px rgba(15,23,42,.05)", borderColor: "#CBD5E1" },
      }}
    >
      <CardContent sx={{ p: { xs: 2.25, sm: 3 }, "&:last-child": { pb: { xs: 2.25, sm: 3 } } }}>
        <Box sx={{ display: "flex", alignItems: "flex-start", gap: 1.5, mb: description ? 0.75 : 2.5 }}>
          <Box
            sx={{
              width: 36,
              height: 36,
              borderRadius: 1.5,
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

function displayDate(value: Date | null | undefined): string {
  if (!value) return "Not available";
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? "Not available"
    : date.toLocaleDateString(undefined, { year: "numeric", month: "long", day: "numeric" });
}

/* ========================================================================== */
/*  Native input styling                                                      */
/* ========================================================================== */

const inputClass =
  "h-11 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 text-sm text-slate-900 outline-none transition placeholder:text-slate-400 focus:border-indigo-500 focus:bg-white focus:ring-2 focus:ring-indigo-500/20 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100";

/* ========================================================================== */
/*  Main page                                                                 */
/* ========================================================================== */

export default function ProfilePage() {
  const { isLoaded, isSignedIn, user } = useUser();
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [savingName, setSavingName] = useState(false);
  const [uploadingImage, setUploadingImage] = useState(false);
  const [removingImage, setRemovingImage] = useState(false);
  const [toast, setToast] = useState<ToastState>({ open: false, message: "", severity: "success" });

  useEffect(() => {
    if (!user) return;
    setFirstName(user.firstName ?? "");
    setLastName(user.lastName ?? "");
  }, [user?.id, user?.firstName, user?.lastName]);

  const showToast = (message: string, severity: ToastState["severity"] = "success") => {
    setToast({ open: true, message, severity });
  };

  const saveName = async () => {
    if (!user) return;
    setSavingName(true);
    try {
      await user.update({ firstName: firstName.trim(), lastName: lastName.trim() });
      await user.reload();
      showToast("Your profile information has been updated.");
    } catch (error) {
      showToast(error instanceof Error ? error.message : "Unable to update your profile.", "error");
    } finally {
      setSavingName(false);
    }
  };

  const uploadProfileImage = async (file?: File) => {
    if (!user || !file) return;
    if (!file.type.startsWith("image/")) {
      showToast("Choose an image file to upload.", "error");
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      showToast("Profile images must be 5 MB or smaller.", "error");
      return;
    }
    setUploadingImage(true);
    try {
      await user.setProfileImage({ file });
      await user.reload();
      showToast("Profile photo updated.");
    } catch (error) {
      showToast(error instanceof Error ? error.message : "Unable to upload your profile photo.", "error");
    } finally {
      setUploadingImage(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  };

  const removeProfileImage = async () => {
    if (!user) return;
    setRemovingImage(true);
    try {
      await user.setProfileImage({ file: null });
      await user.reload();
      showToast("Profile photo removed.");
    } catch (error) {
      showToast(error instanceof Error ? error.message : "Unable to remove your profile photo.", "error");
    } finally {
      setRemovingImage(false);
    }
  };

  /* ── Loading ─────────────────────────────────────── */
  if (!isLoaded) {
    return (
      <>
        <GlobalStyles styles={GLOBAL_ANIMATIONS} />
        <Box sx={{ mx: "auto", maxWidth: 1280, display: "flex", flexDirection: "column", gap: 3, pb: 5 }}>
          <Box>
            <Skeleton variant="text" width={160} height={18} />
            <Skeleton variant="text" width={200} height={40} sx={{ mt: 0.5 }} />
            <Skeleton variant="text" width="60%" height={18} sx={{ mt: 0.5 }} />
          </Box>
          <Box sx={{ display: "grid", gap: 2.5, gridTemplateColumns: { xs: "1fr", lg: "300px minmax(0, 1fr)" } }}>
            <Skeleton variant="rounded" height={320} />
            <Box sx={{ display: "flex", flexDirection: "column", gap: 2 }}>
              <Skeleton variant="rounded" height={280} />
              <Skeleton variant="rounded" height={200} />
              <Skeleton variant="rounded" height={180} />
            </Box>
          </Box>
        </Box>
      </>
    );
  }

  if (!isSignedIn || !user) {
    return (
      <>
        <GlobalStyles styles={GLOBAL_ANIMATIONS} />
        <Card variant="outlined" sx={{ maxWidth: 900, mx: "auto", borderRadius: 2, borderColor: "#E2E8F0" }}>
          <CardContent>
            <Alert severity="info" sx={{ borderRadius: 1.5 }}>
              Sign in to view your AdSyntra profile.
            </Alert>
          </CardContent>
        </Card>
      </>
    );
  }

  const primaryEmail = user.primaryEmailAddress;
  const primaryEmailVerified = primaryEmail?.verification?.status === "verified";
  const fullName =
    [user.firstName, user.lastName].filter(Boolean).join(" ") || "AdSyntra user";
  const initials =
    [user.firstName?.[0], user.lastName?.[0]].filter(Boolean).join("").toUpperCase() ||
    primaryEmail?.emailAddress?.[0]?.toUpperCase() ||
    "A";
  const externalAccounts = user.externalAccounts ?? [];
  const phones = user.phoneNumbers ?? [];
  const nameDirty =
    firstName.trim() !== (user.firstName ?? "") || lastName.trim() !== (user.lastName ?? "");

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
              My profile
            </Typography>
            <Typography sx={{ mt: 1, maxWidth: 680, fontSize: 14, color: "text.secondary", lineHeight: 1.65 }}>
              Manage your personal information and review the sign-in identities connected to your AdSyntra account.
            </Typography>
          </Box>
          <Button
            component={Link}
            href="/dashboard/settings"
            variant="outlined"
            size="small"
            startIcon={<SettingsOutlinedIcon sx={{ fontSize: 15 }} />}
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
            Open settings
          </Button>
        </Box>

        {/* ── Grid ─────────────────────────────────────── */}
        <Box
          sx={{
            ...reveal(60),
            display: "grid",
            gap: 2.5,
            gridTemplateColumns: { xs: "1fr", lg: "300px minmax(0, 1fr)" },
          }}
        >
          {/* ── Sidebar ─────────────────────────────── */}
          <aside style={{ alignSelf: "start" }}>
            <Box sx={{ display: "flex", flexDirection: "column", gap: 2 }}>
              {/* Avatar card */}
              <Card
                variant="outlined"
                sx={{
                  borderRadius: 2,
                  borderColor: "#E2E8F0",
                  overflow: "hidden",
                }}
              >
                <Box
                  sx={{
                    height: 96,
                    background:
                      "linear-gradient(135deg, #4F46E5 0%, #4338CA 50%, #6366F1 100%)",
                    position: "relative",
                  }}
                >
                  <Box
                    sx={{
                      position: "absolute",
                      inset: 0,
                      background:
                        "radial-gradient(circle at 80% 20%, rgba(255,255,255,.2) 0%, transparent 60%)",
                    }}
                  />
                </Box>
                <CardContent sx={{ pt: 0, pb: 2.5, "&:last-child": { pb: 2.5 } }}>
                  <Box sx={{ mt: -6, display: "flex", alignItems: "flex-end", justifyContent: "space-between", gap: 2 }}>
                    <Avatar
                      src={user.imageUrl}
                      alt={fullName}
                      sx={{
                        width: 88,
                        height: 88,
                        border: "4px solid #FFFFFF",
                        bgcolor: "#4F46E5",
                        fontSize: 26,
                        fontWeight: 800,
                        boxShadow: "0 4px 12px rgba(15,23,42,.12)",
                      }}
                    >
                      {initials}
                    </Avatar>
                    <Box
                      component="span"
                      sx={{
                        display: "inline-flex",
                        alignItems: "center",
                        gap: 0.75,
                        px: 1,
                        py: 0.3,
                        borderRadius: 999,
                        bgcolor: primaryEmailVerified ? "#ECFDF5" : "#FFFBEB",
                        color: primaryEmailVerified ? "#047857" : "#B45309",
                        fontSize: 10,
                        fontWeight: 700,
                        mb: 1,
                        flexShrink: 0,
                      }}
                    >
                      <Box
                        component="span"
                        sx={{
                          width: 5,
                          height: 5,
                          borderRadius: "50%",
                          bgcolor: primaryEmailVerified ? "#10B981" : "#F59E0B",
                        }}
                      />
                      {primaryEmailVerified ? "Verified" : "Unverified"}
                    </Box>
                  </Box>

                  <Typography sx={{ mt: 1.75, fontSize: 16, fontWeight: 800, color: "text.primary", letterSpacing: "-0.01em" }}>
                    {fullName}
                  </Typography>
                  <Typography sx={{ mt: 0.25, fontSize: 12, color: "text.secondary", overflowWrap: "anywhere" }}>
                    {primaryEmail?.emailAddress ?? "No primary email address"}
                  </Typography>

                  <Box sx={{ my: 2, height: "1px", bgcolor: "#F1F5F9" }} />

                  <Box sx={{ display: "flex", flexDirection: "column", gap: 1.25 }}>
                    <Box sx={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 1.5 }}>
                      <Box sx={{ display: "flex", alignItems: "center", gap: 1, color: "text.secondary" }}>
                        <CalendarMonthRoundedIcon sx={{ fontSize: 14 }} />
                        <Typography sx={{ fontSize: 11.5 }}>Member since</Typography>
                      </Box>
                      <Typography sx={{ fontSize: 11.5, fontWeight: 700, color: "text.primary", fontVariantNumeric: "tabular-nums" }}>
                        {displayDate(user.createdAt)}
                      </Typography>
                    </Box>
                    <Box sx={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 1.5 }}>
                      <Box sx={{ display: "flex", alignItems: "center", gap: 1, color: "text.secondary" }}>
                        <AccountTreeRoundedIcon sx={{ fontSize: 14 }} />
                        <Typography sx={{ fontSize: 11.5 }}>Sign-in methods</Typography>
                      </Box>
                      <Typography sx={{ fontSize: 11.5, fontWeight: 700, color: "text.primary", fontVariantNumeric: "tabular-nums" }}>
                        {externalAccounts.length + 1}
                      </Typography>
                    </Box>
                  </Box>
                </CardContent>
              </Card>

              {/* Info callout */}
              <Box
                sx={{
                  borderRadius: 2,
                  border: "1px solid #C7D2FE",
                  bgcolor: "#F5F7FF",
                  p: 2,
                  display: "flex",
                  alignItems: "flex-start",
                  gap: 1.25,
                }}
              >
                <Box
                  sx={{
                    width: 28,
                    height: 28,
                    borderRadius: 1,
                    bgcolor: "#FFFFFF",
                    color: "#4F46E5",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    flexShrink: 0,
                  }}
                >
                  <SecurityRoundedIcon sx={{ fontSize: 15 }} />
                </Box>
                <Typography sx={{ fontSize: 11.5, color: "#475569", lineHeight: 1.55 }}>
                  Your profile identity is managed by Clerk. Google Ads and Meta Ads connections are managed separately in{" "}
                  <Box
                    component={Link}
                    href="/dashboard/provider"
                    sx={{ fontWeight: 700, color: "#4338CA", textDecoration: "none", "&:hover": { textDecoration: "underline" } }}
                  >
                    Provider Settings
                  </Box>
                  .
                </Typography>
              </Box>
            </Box>
          </aside>

          {/* ── Main ─────────────────────────────────── */}
          <Box sx={{ minWidth: 0, display: "flex", flexDirection: "column", gap: 2 }}>
            <InfoCard
              title="Personal information"
              description="Update the name and profile picture shown throughout AdSyntra."
              icon={<EditRoundedIcon sx={{ fontSize: 18 }} />}
            >
              {/* Photo row */}
              <Box
                sx={{
                  display: "flex",
                  flexWrap: "wrap",
                  alignItems: "center",
                  gap: 2,
                  p: 1.75,
                  borderRadius: 1.5,
                  border: "1px solid #E2E8F0",
                  bgcolor: "#F8FAFC",
                  mb: 2.5,
                }}
              >
                <Avatar
                  src={user.imageUrl}
                  alt={fullName}
                  sx={{ width: 54, height: 54, bgcolor: "#4F46E5", fontWeight: 800, fontSize: 18 }}
                >
                  {initials}
                </Avatar>
                <Box sx={{ minWidth: 0, flex: 1 }}>
                  <Typography sx={{ fontSize: 13, fontWeight: 700, color: "text.primary" }}>
                    Profile photo
                  </Typography>
                  <Typography sx={{ mt: 0.25, fontSize: 11.5, color: "text.secondary" }}>
                    JPG, PNG or WEBP · up to 5 MB
                  </Typography>
                </Box>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(event) => void uploadProfileImage(event.target.files?.[0])}
                />
                <Button
                  size="small"
                  variant="outlined"
                  startIcon={
                    uploadingImage ? (
                      <CircularProgress size={13} />
                    ) : (
                      <PhotoCameraRoundedIcon sx={{ fontSize: 15 }} />
                    )
                  }
                  disabled={uploadingImage || removingImage}
                  onClick={() => fileInputRef.current?.click()}
                  sx={{
                    borderRadius: 1.5,
                    textTransform: "none",
                    fontWeight: 600,
                    fontSize: 12,
                    borderColor: "#E2E8F0",
                    color: "#334155",
                    bgcolor: "#FFFFFF",
                    "&:hover": { borderColor: "#C7D2FE", bgcolor: "#FFFFFF", color: "#4338CA" },
                  }}
                >
                  {uploadingImage ? "Uploading…" : "Change photo"}
                </Button>
                {user.hasImage && (
                  <Button
                    size="small"
                    color="inherit"
                    disabled={uploadingImage || removingImage}
                    onClick={() => void removeProfileImage()}
                    sx={{
                      textTransform: "none",
                      fontWeight: 600,
                      fontSize: 12,
                      color: "#64748B",
                      "&:hover": { bgcolor: "#F1F5F9", color: "#0F172A" },
                    }}
                  >
                    {removingImage ? "Removing…" : "Remove"}
                  </Button>
                )}
              </Box>

              {/* Name fields */}
              <Box sx={{ display: "grid", gap: 2, gridTemplateColumns: { xs: "1fr", sm: "1fr 1fr" } }}>
                <Box>
                  <Typography
                    component="label"
                    htmlFor="profile-first-name"
                    sx={{
                      display: "block",
                      mb: 0.75,
                      fontSize: 11,
                      fontWeight: 700,
                      letterSpacing: "0.06em",
                      textTransform: "uppercase",
                      color: "text.secondary",
                    }}
                  >
                    First name
                  </Typography>
                  <input
                    id="profile-first-name"
                    value={firstName}
                    onChange={(event) => setFirstName(event.target.value)}
                    maxLength={100}
                    className={inputClass}
                    placeholder="First name"
                  />
                </Box>
                <Box>
                  <Typography
                    component="label"
                    htmlFor="profile-last-name"
                    sx={{
                      display: "block",
                      mb: 0.75,
                      fontSize: 11,
                      fontWeight: 700,
                      letterSpacing: "0.06em",
                      textTransform: "uppercase",
                      color: "text.secondary",
                    }}
                  >
                    Last name
                  </Typography>
                  <input
                    id="profile-last-name"
                    value={lastName}
                    onChange={(event) => setLastName(event.target.value)}
                    maxLength={100}
                    className={inputClass}
                    placeholder="Last name"
                  />
                </Box>
              </Box>

              <Box
                sx={{
                  mt: 2.5,
                  display: "flex",
                  flexWrap: "wrap",
                  alignItems: "center",
                  justifyContent: "space-between",
                  gap: 2,
                  p: 1.75,
                  borderRadius: 1.5,
                  border: nameDirty ? "1px solid #C7D2FE" : "1px solid #E2E8F0",
                  bgcolor: nameDirty ? "#F5F7FF" : "#FFFFFF",
                  transition: "background-color .25s, border-color .25s",
                }}
              >
                <Typography sx={{ fontSize: 11.5, color: "text.secondary", lineHeight: 1.5, flex: 1, minWidth: 200 }}>
                  Name updates require the name fields to be enabled in your Clerk application settings.
                </Typography>
                <Button
                  variant="contained"
                  disableElevation
                  startIcon={
                    savingName ? (
                      <CircularProgress size={14} color="inherit" />
                    ) : (
                      <SaveRoundedIcon sx={{ fontSize: 15 }} />
                    )
                  }
                  disabled={savingName || !nameDirty}
                  onClick={() => void saveName()}
                  sx={{
                    borderRadius: 1.5,
                    px: 2.25,
                    textTransform: "none",
                    fontWeight: 700,
                    fontSize: 13,
                    bgcolor: "#4F46E5",
                    boxShadow: "0 1px 2px rgba(15,23,42,.08)",
                    "&:hover": {
                      bgcolor: "#4338CA",
                      boxShadow: "0 2px 8px rgba(79,70,229,.25)",
                    },
                    "&.Mui-disabled": { bgcolor: "#E2E8F0", color: "#94A3B8" },
                  }}
                >
                  {savingName ? "Saving…" : "Save profile"}
                </Button>
              </Box>
            </InfoCard>

            <InfoCard
              title="Contact methods"
              description="Your current email and phone details, including verification status."
              icon={<EmailOutlinedIcon sx={{ fontSize: 18 }} />}
            >
              <Box sx={{ display: "flex", flexDirection: "column", gap: 1.5 }}>
                {(user.emailAddresses ?? []).map((email) => {
                  const verified = email.verification?.status === "verified";
                  const primary = email.id === user.primaryEmailAddressId;
                  return (
                    <Box
                      key={email.id}
                      sx={{
                        display: "flex",
                        flexWrap: "wrap",
                        alignItems: "center",
                        gap: 1.5,
                        borderRadius: 1.5,
                        border: "1px solid #E2E8F0",
                        p: 1.75,
                        bgcolor: "#FFFFFF",
                        transition: "border-color .15s, bgcolor .15s",
                        "&:hover": { borderColor: "#CBD5E1", bgcolor: "#FCFCFD" },
                      }}
                    >
                      <Box
                        sx={{
                          width: 36,
                          height: 36,
                          borderRadius: 1.25,
                          bgcolor: "#EEF2FF",
                          color: "#4F46E5",
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "center",
                          flexShrink: 0,
                        }}
                      >
                        <EmailOutlinedIcon sx={{ fontSize: 17 }} />
                      </Box>
                      <Box sx={{ minWidth: 0, flex: 1 }}>
                        <Typography sx={{ fontSize: 13, fontWeight: 700, color: "text.primary", overflowWrap: "anywhere" }}>
                          {email.emailAddress}
                        </Typography>
                        <Typography sx={{ mt: 0.25, fontSize: 11.5, color: "text.secondary" }}>
                          {primary ? "Primary email" : "Additional email"}
                        </Typography>
                      </Box>
                      <Box
                        component="span"
                        sx={{
                          display: "inline-flex",
                          alignItems: "center",
                          gap: 0.75,
                          px: 1,
                          py: 0.3,
                          borderRadius: 999,
                          bgcolor: verified ? "#ECFDF5" : "#FFFBEB",
                          color: verified ? "#047857" : "#B45309",
                          fontSize: 11,
                          fontWeight: 700,
                        }}
                      >
                        <Box
                          component="span"
                          sx={{
                            width: 5,
                            height: 5,
                            borderRadius: "50%",
                            bgcolor: verified ? "#10B981" : "#F59E0B",
                          }}
                        />
                        {verified ? "Verified" : "Unverified"}
                      </Box>
                    </Box>
                  );
                })}

                {phones.map((phone) => {
                  const verified = phone.verification?.status === "verified";
                  return (
                    <Box
                      key={phone.id}
                      sx={{
                        display: "flex",
                        flexWrap: "wrap",
                        alignItems: "center",
                        gap: 1.5,
                        borderRadius: 1.5,
                        border: "1px solid #E2E8F0",
                        p: 1.75,
                        bgcolor: "#FFFFFF",
                        transition: "border-color .15s, bgcolor .15s",
                        "&:hover": { borderColor: "#CBD5E1", bgcolor: "#FCFCFD" },
                      }}
                    >
                      <Box
                        sx={{
                          width: 36,
                          height: 36,
                          borderRadius: 1.25,
                          bgcolor: "#EEF2FF",
                          color: "#4F46E5",
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "center",
                          flexShrink: 0,
                        }}
                      >
                        <PhoneIphoneRoundedIcon sx={{ fontSize: 17 }} />
                      </Box>
                      <Box sx={{ minWidth: 0, flex: 1 }}>
                        <Typography sx={{ fontSize: 13, fontWeight: 700, color: "text.primary" }}>
                          {phone.phoneNumber}
                        </Typography>
                        <Typography sx={{ mt: 0.25, fontSize: 11.5, color: "text.secondary" }}>
                          {phone.id === user.primaryPhoneNumberId ? "Primary phone" : "Additional phone"}
                        </Typography>
                      </Box>
                      <Box
                        component="span"
                        sx={{
                          display: "inline-flex",
                          alignItems: "center",
                          gap: 0.75,
                          px: 1,
                          py: 0.3,
                          borderRadius: 999,
                          bgcolor: verified ? "#ECFDF5" : "#FFFBEB",
                          color: verified ? "#047857" : "#B45309",
                          fontSize: 11,
                          fontWeight: 700,
                        }}
                      >
                        <Box
                          component="span"
                          sx={{
                            width: 5,
                            height: 5,
                            borderRadius: "50%",
                            bgcolor: verified ? "#10B981" : "#F59E0B",
                          }}
                        />
                        {verified ? "Verified" : "Unverified"}
                      </Box>
                    </Box>
                  );
                })}
              </Box>

              <Alert
                severity="info"
                sx={{
                  mt: 2,
                  borderRadius: 1.5,
                  fontSize: 12,
                  borderColor: "#C7D2FE",
                  bgcolor: "#F5F7FF",
                }}
              >
                Adding, removing or changing contact methods requires Clerk verification flows. Those actions are not exposed until your Clerk application verification settings are confirmed.
              </Alert>
            </InfoCard>

            <InfoCard
              title="Sign-in identities & security"
              description="These identities belong to your AdSyntra sign-in account, not your connected advertising accounts."
              icon={<SecurityRoundedIcon sx={{ fontSize: 18 }} />}
            >
              {externalAccounts.length ? (
                <Box sx={{ display: "flex", flexDirection: "column", gap: 1.25 }}>
                  {externalAccounts.map((account) => (
                    <Box
                      key={account.id}
                      sx={{
                        display: "flex",
                        flexWrap: "wrap",
                        alignItems: "center",
                        gap: 1.5,
                        borderRadius: 1.5,
                        border: "1px solid #E2E8F0",
                        p: 1.75,
                        bgcolor: "#FFFFFF",
                        transition: "border-color .15s, bgcolor .15s",
                        "&:hover": { borderColor: "#CBD5E1", bgcolor: "#FCFCFD" },
                      }}
                    >
                      <Box
                        sx={{
                          width: 36,
                          height: 36,
                          borderRadius: 1.25,
                          bgcolor: "#F1F5F9",
                          color: "#334155",
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "center",
                          fontSize: 11,
                          fontWeight: 800,
                          flexShrink: 0,
                        }}
                      >
                        {String(account.provider ?? "ID").slice(0, 2).toUpperCase()}
                      </Box>
                      <Box sx={{ minWidth: 0, flex: 1 }}>
                        <Typography sx={{ fontSize: 13, fontWeight: 700, color: "text.primary" }}>
                          {String(account.provider ?? "External provider").replace(/_/g, " ")}
                        </Typography>
                        <Typography sx={{ mt: 0.25, fontSize: 11.5, color: "text.secondary", overflowWrap: "anywhere" }}>
                          {account.emailAddress || "Connected sign-in identity"}
                        </Typography>
                      </Box>
                      <Box
                        component="span"
                        sx={{
                          display: "inline-flex",
                          alignItems: "center",
                          gap: 0.75,
                          px: 1,
                          py: 0.3,
                          borderRadius: 999,
                          bgcolor: "#ECFDF5",
                          color: "#047857",
                          fontSize: 11,
                          fontWeight: 700,
                        }}
                      >
                        <Box
                          component="span"
                          sx={{ width: 5, height: 5, borderRadius: "50%", bgcolor: "#10B981" }}
                        />
                        Connected
                      </Box>
                    </Box>
                  ))}
                </Box>
              ) : (
                <Box
                  sx={{
                    borderRadius: 1.5,
                    border: "1px dashed #CBD5E1",
                    p: 2.5,
                    textAlign: "center",
                    bgcolor: "#F8FAFC",
                  }}
                >
                  <Typography sx={{ fontSize: 13, color: "text.secondary" }}>
                    No external sign-in identities are linked to this Clerk user.
                  </Typography>
                </Box>
              )}

              <Box sx={{ my: 2.5, height: "1px", bgcolor: "#F1F5F9" }} />

              <Box sx={{ display: "flex", alignItems: "flex-start", gap: 1.5 }}>
                <Box
                  sx={{
                    width: 32,
                    height: 32,
                    borderRadius: 1.25,
                    bgcolor: "#EEF2FF",
                    color: "#4F46E5",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    flexShrink: 0,
                  }}
                >
                  <LoginRoundedIcon sx={{ fontSize: 16 }} />
                </Box>
                <Box sx={{ minWidth: 0 }}>
                  <Typography sx={{ fontSize: 13, fontWeight: 700, color: "text.primary" }}>
                    Authentication and sessions
                  </Typography>
                  <Typography sx={{ mt: 0.5, fontSize: 12, color: "text.secondary", lineHeight: 1.6 }}>
                    Password, multi-factor authentication, passkeys, recovery codes and active sessions remain controlled by Clerk. Their availability depends on your Clerk instance configuration; advanced management will be added after those capabilities are verified.
                  </Typography>
                </Box>
              </Box>
            </InfoCard>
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
          sx={{ width: "100%", borderRadius: 1.5, fontSize: 12, animation: "prFadeIn 0.25s ease-out both" }}
        >
          {toast.message}
        </Alert>
      </Snackbar>
    </>
  );
}