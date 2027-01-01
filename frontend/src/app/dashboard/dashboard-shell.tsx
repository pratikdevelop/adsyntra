"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useAuth, useClerk, useUser } from "@clerk/nextjs";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

// ── MUI Components ──────────────────────────────────────
import {
  Avatar,
  Box,
  Button,
  Divider,
  Drawer,
  IconButton,
  ListItemIcon,
  ListItemText,
  Menu,
  MenuItem,
  Tooltip,
} from "@mui/material";

// ── MUI Icons ───────────────────────────────────────────
import DashboardOutlinedIcon from "@mui/icons-material/DashboardOutlined";
import CampaignOutlinedIcon from "@mui/icons-material/CampaignOutlined";
import CableOutlinedIcon from "@mui/icons-material/CableOutlined";
import MenuOutlinedIcon from "@mui/icons-material/MenuOutlined";
import ChevronRightOutlinedIcon from "@mui/icons-material/ChevronRightOutlined";
import ChevronLeftOutlinedIcon from "@mui/icons-material/ChevronLeftOutlined";
import CloseOutlinedIcon from "@mui/icons-material/CloseOutlined";
import AutoAwesomeOutlinedIcon from "@mui/icons-material/AutoAwesomeOutlined";
import AdUnitsOutlinedIcon from "@mui/icons-material/AdUnitsOutlined";
import PhotoLibraryOutlinedIcon from "@mui/icons-material/PhotoLibraryOutlined";
import GroupsOutlinedIcon from "@mui/icons-material/GroupsOutlined";
import TrackChangesOutlinedIcon from "@mui/icons-material/TrackChangesOutlined";
import CreditCardOutlinedIcon from "@mui/icons-material/CreditCardOutlined";
import SettingsOutlinedIcon from "@mui/icons-material/SettingsOutlined";
import AddRoundedIcon from "@mui/icons-material/AddRounded";
import ExpandMoreRoundedIcon from "@mui/icons-material/ExpandMoreRounded";
import PersonOutlineRoundedIcon from "@mui/icons-material/PersonOutlineRounded";
import LogoutRoundedIcon from "@mui/icons-material/LogoutRounded";
import SearchRoundedIcon from "@mui/icons-material/SearchRounded";

import { authenticatedApiRequest } from "@/lib/api";

// ── Navigation config ───────────────────────────────────
type NavItem = {
  label: string;
  href: string;
  icon: React.ElementType;
  description: string;
};

const navigationGroups: { label: string; items: NavItem[] }[] = [
  {
    label: "Workspace",
    items: [
      {
        label: "Overview",
        href: "/dashboard",
        icon: DashboardOutlinedIcon,
        description: "Workspace summary & KPIs",
      },
    ],
  },
  {
    label: "Ad Management",
    items: [
      {
        label: "Campaigns",
        href: "/dashboard/campaigns",
        icon: CampaignOutlinedIcon,
        description: "Create & manage campaigns",
      },
      {
        label: "Ads Management",
        href: "/dashboard/ads",
        icon: AdUnitsOutlinedIcon,
        description: "Manage published Google & Meta ads",
      },
      {
        label: "Asset Library",
        href: "/dashboard/assets",
        icon: PhotoLibraryOutlinedIcon,
        description: "Manage images, videos & advertising assets",
      },
      {
        label: "AI Creation",
        href: "/dashboard/ai-creation",
        icon: AutoAwesomeOutlinedIcon,
        description: "Generate advertising creatives using AI",
      },
    ],
  },
  {
    label: "Marketing",
    items: [
      {
        label: "Audiences",
        href: "/dashboard/audiences",
        icon: GroupsOutlinedIcon,
        description: "Manage advertising audiences",
      },
      {
        label: "Conversions & Tracking",
        href: "/dashboard/conversions",
        icon: TrackChangesOutlinedIcon,
        description: "Manage conversion tracking and pixels",
      },
    ],
  },
  {
    label: "Account",
    items: [
      {
        label: "Billing",
        href: "/dashboard/billing",
        icon: CreditCardOutlinedIcon,
        description: "Manage advertising spend and billing",
      },
      {
        label: "Provider Settings",
        href: "/dashboard/provider",
        icon: CableOutlinedIcon,
        description: "Connect Google & Meta accounts",
      },
      {
        label: "Settings",
        href: "/dashboard/settings",
        icon: SettingsOutlinedIcon,
        description: "Manage application settings",
      },
    ],
  },
];

// ── Create menu items (multiple outputs) ────────────────
const CREATE_ITEMS: NavItem[] = [
  {
    label: "Campaign",
    href: "/dashboard/campaigns/start",
    icon: CampaignOutlinedIcon,
    description: "Choose a template or start from scratch",
  },
  {
    label: "Audience",
    href: "/dashboard/audiences",
    icon: GroupsOutlinedIcon,
    description: "Create and manage audience segments",
  },
  {
    label: "Conversion",
    href: "/dashboard/conversions",
    icon: TrackChangesOutlinedIcon,
    description: "Set up conversion actions and tracking",
  },
  {
    label: "Ad",
    href: "/dashboard/ads",
    icon: AdUnitsOutlinedIcon,
    description: "Open the ads management workspace",
  },
  {
    label: "AI creative",
    href: "/dashboard/ai-creation",
    icon: AutoAwesomeOutlinedIcon,
    description: "Generate ad copy and creatives",
  },
  {
    label: "Asset",
    href: "/dashboard/assets",
    icon: PhotoLibraryOutlinedIcon,
    description: "Open the asset library",
  },
];

function isNavActive(href: string, pathname: string) {
  if (href === "/dashboard") return pathname === href;

  if (href === "/dashboard/campaigns") {
    if (pathname === "/dashboard/campaigns/new") return true;
    if (
      pathname === "/dashboard/campaigns/drafts" ||
      pathname.startsWith("/dashboard/campaigns/drafts/")
    ) {
      return false;
    }
  }

  return pathname === href || pathname.startsWith(`${href}/`);
}

// ── Breadcrumb helpers ──────────────────────────────────
const PATH_LABELS: Record<string, string> = {
  "/dashboard": "Workspace",
  "/dashboard/campaigns": "Campaigns",
  "/dashboard/campaigns/new": "Create campaign",
  "/dashboard/campaigns/start": "Create campaign",
  "/dashboard/campaigns/drafts": "Drafts",
  "/dashboard/ads": "Ads Management",
  "/dashboard/assets": "Asset Library",
  "/dashboard/ai-creation": "AI Creation",
  "/dashboard/audiences": "Audiences",
  "/dashboard/conversions": "Conversions & Tracking",
  "/dashboard/billing": "Billing",
  "/dashboard/provider": "Provider Settings",
  "/dashboard/settings": "Settings",
  "/dashboard/profile": "My profile",
};

function titleCase(segment: string) {
  return segment
    .split("-")
    .map((s) => s.charAt(0).toUpperCase() + s.slice(1))
    .join(" ");
}

function buildBreadcrumbs(pathname: string) {
  const segments = pathname.split("/").filter(Boolean);
  const crumbs: { label: string; href?: string }[] = [];
  let acc = "";

  segments.forEach((segment, index) => {
    acc += `/${segment}`;
    const label = PATH_LABELS[acc] ?? titleCase(segment);
    const isLast = index === segments.length - 1;
    crumbs.push({ label, href: isLast ? undefined : acc });
  });

  return crumbs;
}

function Breadcrumbs({ crumbs }: { crumbs: { label: string; href?: string }[] }) {
  return (
    <nav
      aria-label="Breadcrumb"
      className="flex min-w-0 flex-1 items-center gap-0.5 text-sm"
    >
      {crumbs.map((crumb, index) => (
        <span key={`${crumb.label}-${index}`} className="flex min-w-0 items-center gap-0.5">
          {index > 0 && (
            <ChevronRightOutlinedIcon
              className="shrink-0 text-slate-300 dark:text-slate-600"
              sx={{ fontSize: 16 }}
            />
          )}
          {crumb.href ? (
            <Link
              href={crumb.href}
              className="truncate rounded px-1 py-0.5 text-slate-500 transition-colors hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100"
            >
              {crumb.label}
            </Link>
          ) : (
            <span
              aria-current="page"
              className="truncate px-1 py-0.5 font-semibold text-slate-900 dark:text-slate-100"
            >
              {crumb.label}
            </span>
          )}
        </span>
      ))}
    </nav>
  );
}

// ── Global search ───────────────────────────────────────
function GlobalSearch() {
  const router = useRouter();
  const inputRef = useRef<HTMLInputElement>(null);
  const [value, setValue] = useState("");

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        inputRef.current?.focus();
        inputRef.current?.select();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    const query = value.trim().slice(0, 200);
    if (!query) return;
    router.push(`/dashboard/campaigns?search=${encodeURIComponent(query)}`);
    window.dispatchEvent(new CustomEvent("adsyntra:global-search", {
      detail: { query },
    }));
  };

  return (
    <form onSubmit={submit} role="search" className="relative hidden md:block">
      <SearchRoundedIcon
        className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400"
        sx={{ fontSize: 18 }}
      />
      <input
        ref={inputRef}
        value={value}
        onChange={(event) => setValue(event.target.value)}
        placeholder="Search campaigns or IDs…"
        aria-label="Search campaigns"
        className="h-9 w-48 rounded-lg border border-slate-200 bg-slate-50 pl-8 pr-12 text-sm text-slate-900 placeholder:text-slate-400 transition focus:border-indigo-400 focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500/20 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:placeholder:text-slate-500 lg:w-56 xl:w-72"
      />
      <kbd className="pointer-events-none absolute right-2 top-1/2 hidden -translate-y-1/2 items-center rounded border border-slate-200 bg-white px-1.5 py-0.5 text-[10px] font-medium text-slate-400 dark:border-slate-700 dark:bg-slate-800 lg:inline-flex">
        ⌘K
      </kbd>
    </form>
  );
}

// ── Account menu ────────────────────────────────────────
function AccountMenu({ compact = false }: { compact?: boolean }) {
  const { isLoaded, isSignedIn, user } = useUser();
  const { signOut } = useClerk();
  const [anchorEl, setAnchorEl] = useState<HTMLElement | null>(null);
  const open = Boolean(anchorEl);

  if (!isLoaded) {
    return <div className={compact ? "h-9 w-9" : "h-9 w-9 xl:w-36"} />;
  }
  if (!isSignedIn || !user) return null;

  const fullName =
    [user.firstName, user.lastName].filter(Boolean).join(" ") || "AdSyntra user";
  const email = user.primaryEmailAddress?.emailAddress ?? "Signed-in account";
  const initials =
    [user.firstName?.[0], user.lastName?.[0]]
      .filter(Boolean)
      .join("")
      .toUpperCase() ||
    email.match(/[A-Za-z]/)?.[0]?.toUpperCase() ||
    "U";
  const close = () => setAnchorEl(null);

  return (
    <>
      <Button
        onClick={(event) => setAnchorEl(event.currentTarget)}
        aria-haspopup="menu"
        aria-expanded={open ? "true" : undefined}
        variant="text"
        color="inherit"
        sx={{
          borderRadius: 2,
          textTransform: "none",
          minWidth: compact ? 42 : { xs: 42, xl: 180 },
          px: compact ? 0.5 : 1,
          py: 0.5,
          gap: 1,
          justifyContent: compact ? "center" : "flex-start",
          "&:hover": { backgroundColor: "action.hover" },
        }}
      >
        <Avatar
          src={user.imageUrl}
          alt={fullName}
          sx={{ width: 32, height: 32, bgcolor: "#4F46E5", fontSize: 12, fontWeight: 800 }}
        >
          {initials}
        </Avatar>

        {!compact && (
          <Box
            sx={{
              display: { xs: "none", xl: "block" },
              minWidth: 0,
              flex: 1,
              textAlign: "left",
            }}
          >
            <span className="block max-w-32 truncate text-xs font-bold text-slate-800 dark:text-slate-100">
              {fullName}
            </span>
            <span className="block max-w-32 truncate text-[11px] text-slate-500 dark:text-slate-400">
              {email}
            </span>
          </Box>
        )}

        <ExpandMoreRoundedIcon
          sx={{
            fontSize: 18,
            color: "#64748b",
            display: compact ? "block" : { xs: "none", xl: "block" },
          }}
        />
      </Button>

      <Menu
        anchorEl={anchorEl}
        open={open}
        onClose={close}
        anchorOrigin={{ vertical: "bottom", horizontal: "right" }}
        transformOrigin={{ vertical: "top", horizontal: "right" }}
        slotProps={{
          paper: {
            sx: {
              mt: 1,
              minWidth: 250,
              borderRadius: 2.5,
              border: "1px solid",
              borderColor: "divider",
              boxShadow: "0 14px 36px rgba(15,23,42,.14)",
            },
          },
        }}
      >
        <Box sx={{ px: 2, py: 1.5 }}>
          <Box sx={{ display: "flex", alignItems: "center", gap: 1.25 }}>
            <Avatar
              src={user.imageUrl}
              alt={fullName}
              sx={{ width: 40, height: 40, bgcolor: "#4F46E5", fontSize: 14, fontWeight: 800 }}
            >
              {initials}
            </Avatar>
            <Box sx={{ minWidth: 0 }}>
              <span className="block truncate text-sm font-bold text-slate-900 dark:text-slate-100">
                {fullName}
              </span>
              <span className="block truncate text-xs text-slate-500 dark:text-slate-400">
                {email}
              </span>
            </Box>
          </Box>
        </Box>
        <Divider />
        <MenuItem
          component={Link}
          href="/dashboard/profile"
          onClick={close}
          sx={{ py: 1.1, gap: 1 }}
        >
          <ListItemIcon sx={{ minWidth: 30 }}>
            <PersonOutlineRoundedIcon fontSize="small" />
          </ListItemIcon>
          <ListItemText
            primary="My profile"
            secondary="Personal information & sign-in identity"
            primaryTypographyProps={{ fontSize: 13, fontWeight: 700 }}
            secondaryTypographyProps={{ fontSize: 11 }}
          />
        </MenuItem>
        <MenuItem
          component={Link}
          href="/dashboard/settings"
          onClick={close}
          sx={{ py: 1.1, gap: 1 }}
        >
          <ListItemIcon sx={{ minWidth: 30 }}>
            <SettingsOutlinedIcon fontSize="small" />
          </ListItemIcon>
          <ListItemText
            primary="Settings"
            secondary="Appearance & workspace preferences"
            primaryTypographyProps={{ fontSize: 13, fontWeight: 700 }}
            secondaryTypographyProps={{ fontSize: 11 }}
          />
        </MenuItem>
        <Divider sx={{ my: 0.5 }} />
        <MenuItem
          onClick={() => {
            close();
            void signOut({ redirectUrl: "/" });
          }}
          sx={{ py: 1.1, gap: 1, color: "error.main" }}
        >
          <ListItemIcon sx={{ minWidth: 30, color: "error.main" }}>
            <LogoutRoundedIcon fontSize="small" />
          </ListItemIcon>
          <ListItemText
            primary="Sign out"
            primaryTypographyProps={{ fontSize: 13, fontWeight: 700 }}
          />
        </MenuItem>
      </Menu>
    </>
  );
}

// ── Create menu (multi-output) ──────────────────────────
function CreateMenuButton({
  size = "medium",
  label,
  iconOnly = false,
}: {
  size?: "small" | "medium";
  label: string;
  iconOnly?: boolean;
}) {
  const [anchorEl, setAnchorEl] = useState<HTMLElement | null>(null);
  const open = Boolean(anchorEl);

  const openMenu = (event: React.MouseEvent<HTMLElement>) => {
    setAnchorEl(event.currentTarget);
  };
  const closeMenu = () => setAnchorEl(null);

  const compact = size === "small" || iconOnly;

  return (
    <>
      <Button
        id="global-create-button"
        onClick={openMenu}
        variant="contained"
        disableElevation
        size={size}
        startIcon={iconOnly ? undefined : <AddRoundedIcon sx={{ fontSize: 18 }} />}
        endIcon={iconOnly ? undefined : <ExpandMoreRoundedIcon sx={{ fontSize: 18 }} />}
        aria-haspopup="menu"
        aria-expanded={open ? "true" : undefined}
        aria-controls={open ? "global-create-menu" : undefined}
        sx={{
          textTransform: "none",
          fontWeight: 600,
          whiteSpace: "nowrap",
          bgcolor: "#4F46E5",
          boxShadow: "0 1px 2px rgba(15,23,42,.08)",
          borderRadius: 2,
          minHeight: compact ? 34 : 38,
          px: compact ? 1.25 : 1.75,
          py: compact ? 0.5 : 0.75,
          gap: compact ? 0.25 : 0.5,
          "&:hover": {
            bgcolor: "#4338CA",
            boxShadow: "0 2px 8px rgba(79,70,229,.25)",
          },
        }}
      >
        {iconOnly ? <AddRoundedIcon sx={{ fontSize: 20 }} /> : label}
      </Button>

      <Menu
        id="global-create-menu"
        anchorEl={anchorEl}
        open={open}
        onClose={closeMenu}
        anchorOrigin={{ vertical: "bottom", horizontal: "right" }}
        transformOrigin={{ vertical: "top", horizontal: "right" }}
        slotProps={{
          paper: {
            elevation: 8,
            sx: {
              mt: 1,
              minWidth: 280,
              p: 0.75,
              border: "1px solid",
              borderColor: "divider",
              borderRadius: 2.5,
              boxShadow: "0 14px 36px rgba(15,23,42,.14)",
            },
          },
        }}
      >
        <Box sx={{ px: 1.25, pb: 1, pt: 0.75 }}>
          <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-slate-400">
            Quick create
          </p>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            Choose what you want to work on
          </p>
        </Box>
        {CREATE_ITEMS.map((item) => {
          const Icon = item.icon;
          return (
            <MenuItem
              key={item.href}
              component={Link}
              href={item.href}
              onClick={closeMenu}
              sx={{
                mx: 0.5,
                my: 0.25,
                borderRadius: 2,
                py: 1,
                gap: 0.5,
                "&:hover": { backgroundColor: "primary.50" },
              }}
            >
              <ListItemIcon sx={{ minWidth: 36, color: "primary.main" }}>
                <Icon fontSize="small" />
              </ListItemIcon>
              <ListItemText
                primary={item.label}
                secondary={item.description}
                primaryTypographyProps={{
                  fontSize: 13,
                  fontWeight: 700,
                  color: "text.primary",
                }}
                secondaryTypographyProps={{
                  fontSize: 11,
                  color: "text.secondary",
                }}
              />
              <ChevronRightOutlinedIcon sx={{ fontSize: 17, color: "text.disabled" }} />
            </MenuItem>
          );
        })}
        <Divider sx={{ my: 0.75 }} />
        <MenuItem
          component={Link}
          href="/dashboard"
          onClick={closeMenu}
          sx={{
            mx: 0.5,
            borderRadius: 2,
            py: 0.9,
            "&:hover": { backgroundColor: "action.hover" },
          }}
        >
          <ListItemIcon sx={{ minWidth: 36, color: "text.secondary" }}>
            <DashboardOutlinedIcon fontSize="small" />
          </ListItemIcon>
          <ListItemText
            primary="Workspace overview"
            secondary="Go back to your dashboard"
            primaryTypographyProps={{ fontSize: 12, fontWeight: 600 }}
            secondaryTypographyProps={{ fontSize: 11 }}
          />
        </MenuItem>
      </Menu>
    </>
  );
}

// ── Theme preference sync ───────────────────────────────
function ThemePreferenceSync() {
  const { getToken, isLoaded, isSignedIn } = useAuth();
  const pathname = usePathname();
  const router = useRouter();
  const initialLandingHandled = useRef(false);
  const [landingPreference, setLandingPreference] = useState<
    "overview" | "campaigns" | null
  >(null);

  useEffect(() => {
    let cancelled = false;
    let preferenceEventReceived = false;
    let media: MediaQueryList | null = null;
    let onSystemThemeChange: (() => void) | null = null;

    const stopSystemListener = () => {
      if (media && onSystemThemeChange) {
        media.removeEventListener("change", onSystemThemeChange);
      }
      media = null;
      onSystemThemeChange = null;
    };

    const apply = (theme: "system" | "light" | "dark") => {
      const resolved =
        theme === "system"
          ? window.matchMedia("(prefers-color-scheme: dark)").matches
            ? "dark"
            : "light"
          : theme;
      document.documentElement.dataset.theme = resolved;
    };

    const syncTheme = (theme: "system" | "light" | "dark") => {
      stopSystemListener();
      apply(theme);
      if (theme === "system") {
        media = window.matchMedia("(prefers-color-scheme: dark)");
        onSystemThemeChange = () => apply("system");
        media.addEventListener("change", onSystemThemeChange);
      }
    };

    const onPreferenceChange = (event: Event) => {
      const detail = (event as CustomEvent<{ theme?: string }>).detail;
      if (
        detail?.theme === "system" ||
        detail?.theme === "light" ||
        detail?.theme === "dark"
      ) {
        preferenceEventReceived = true;
        syncTheme(detail.theme);
      }
    };

    window.addEventListener("adsyntra:theme-preference", onPreferenceChange);

    const load = async () => {
      if (!isLoaded) return;
      if (!isSignedIn) {
        syncTheme("system");
        return;
      }
      try {
        const token = await getToken();
        if (!token) return;
        const response = (await authenticatedApiRequest(
          "/api/user-settings",
          token,
        )) as {
          settings?: {
            appearance?: { theme?: "system" | "light" | "dark" };
            dashboard?: { defaultLandingPage?: "overview" | "campaigns" };
          };
        };
        if (cancelled) return;
        if (!preferenceEventReceived) {
          syncTheme(response.settings?.appearance?.theme ?? "system");
        }
        setLandingPreference(
          response.settings?.dashboard?.defaultLandingPage ?? "overview",
        );
      } catch {
        // Keep the browser's current theme when preference retrieval is unavailable.
      }
    };

    void load();
    return () => {
      cancelled = true;
      window.removeEventListener("adsyntra:theme-preference", onPreferenceChange);
      stopSystemListener();
    };
  }, [getToken, isLoaded, isSignedIn]);

  useEffect(() => {
    if (!isLoaded || !isSignedIn) return;
    if (initialLandingHandled.current) return;
    if (pathname !== "/dashboard") {
      initialLandingHandled.current = true;
      return;
    }

    if (landingPreference === null) return;

    initialLandingHandled.current = true;
    if (landingPreference === "campaigns") {
      router.replace("/dashboard/campaigns");
    }
  }, [isLoaded, isSignedIn, landingPreference, pathname, router]);

  return null;
}

// ── Sidebar nav item ────────────────────────────────────
function SidebarNavItem({
  item,
  active,
  collapsed,
  onNavigate,
}: {
  item: NavItem;
  active: boolean;
  collapsed: boolean;
  onNavigate?: () => void;
}) {
  const Icon = item.icon;

  return (
    <Tooltip
      title={collapsed ? item.label : item.description}
      placement="right"
      arrow
      enterDelay={collapsed ? 150 : 700}
    >
      <span className="block">
        <Link
          href={item.href}
          aria-current={active ? "page" : undefined}
          onClick={onNavigate}
          className={`relative flex items-center rounded-lg text-sm font-medium transition-colors ${
            collapsed ? "justify-center px-0 py-2.5" : "gap-3 px-3 py-2"
          } ${
            active
              ? "bg-indigo-50 text-indigo-700 dark:bg-indigo-500/15 dark:text-indigo-300"
              : "text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800/70 dark:hover:text-slate-100"
          }`}
        >
          {active && collapsed && (
            <span className="absolute left-0 top-1/2 h-5 w-0.5 -translate-y-1/2 rounded-r-full bg-indigo-600" />
          )}
          <Icon sx={{ fontSize: 20, flexShrink: 0 }} />
          {!collapsed && <span className="flex-1 truncate">{item.label}</span>}
          {!collapsed && active && (
            <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-indigo-600" />
          )}
        </Link>
      </span>
    </Tooltip>
  );
}

// ── Sidebar content (shared desktop / mobile) ───────────
function SidebarContent({
  collapsed,
  pathname,
  isMobile = false,
  onNavigate,
  onCloseMobile,
}: {
  collapsed: boolean;
  pathname: string;
  isMobile?: boolean;
  onNavigate?: () => void;
  onCloseMobile?: () => void;
}) {
  return (
    <>
      <div
        className={`flex h-16 shrink-0 items-center border-b border-slate-200 dark:border-slate-800 ${
          collapsed ? "justify-center px-0" : "justify-between px-4"
        }`}
      >
        <Link href="/dashboard" className="flex min-w-0 items-center gap-3" onClick={onNavigate}>
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-indigo-600 to-blue-600 text-[13px] font-bold text-white shadow-sm shadow-indigo-500/20">
            AS
          </div>
          {!collapsed && (
            <div className="min-w-0">
              <p className="truncate text-sm font-bold tracking-tight text-slate-900 dark:text-slate-100">
                AdSyntra
              </p>
              <p className="truncate text-[11px] leading-none text-slate-500 dark:text-slate-400">
                Unified Ads Platform
              </p>
            </div>
          )}
        </Link>
        {isMobile && !collapsed && (
          <IconButton size="small" onClick={onCloseMobile} aria-label="Close menu">
            <CloseOutlinedIcon fontSize="small" />
          </IconButton>
        )}
      </div>

      <div className="flex-1 overflow-y-auto px-2 py-4">
        {navigationGroups.map((group) => (
          <div key={group.label} className="mb-5 last:mb-0">
            {collapsed ? (
              <div className="mx-2 mb-2 h-px bg-slate-200 dark:bg-slate-800" />
            ) : (
              <p className="mb-1.5 px-3 text-[10px] font-semibold uppercase tracking-widest text-slate-400 dark:text-slate-500">
                {group.label}
              </p>
            )}
            <nav className="space-y-0.5" aria-label={`${group.label} navigation`}>
              {group.items.map((item) => (
                <SidebarNavItem
                  key={item.href}
                  item={item}
                  active={isNavActive(item.href, pathname)}
                  collapsed={collapsed}
                  onNavigate={onNavigate}
                />
              ))}
            </nav>
          </div>
        ))}
      </div>

      <div
        className={`shrink-0 border-t border-slate-200 dark:border-slate-800 ${
          collapsed ? "p-2" : "p-3"
        }`}
      >
        {collapsed ? (
          <Tooltip title="AI Creative Studio" placement="right" arrow>
            <span className="block">
              <Link
                href="/dashboard/ai-creation"
                onClick={onNavigate}
                aria-label="AI Creative Studio"
                className="flex h-10 w-full items-center justify-center rounded-lg bg-indigo-50 text-indigo-600 transition-colors hover:bg-indigo-100 dark:bg-indigo-500/10 dark:text-indigo-300 dark:hover:bg-indigo-500/20"
              >
                <AutoAwesomeOutlinedIcon sx={{ fontSize: 18 }} />
              </Link>
            </span>
          </Tooltip>
        ) : (
          <>
            <div className="rounded-xl border border-slate-200 bg-gradient-to-br from-indigo-50 via-white to-blue-50 p-3 dark:border-slate-800 dark:from-slate-900 dark:via-slate-900 dark:to-indigo-950/40">
              <div className="flex items-start gap-2.5">
                <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-white text-indigo-600 shadow-sm dark:bg-slate-800 dark:text-indigo-300">
                  <AutoAwesomeOutlinedIcon sx={{ fontSize: 16 }} />
                </div>
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                    AI Creative Studio
                  </p>
                  <p className="mt-0.5 text-[10px] leading-snug text-slate-500 dark:text-slate-400">
                    Generate ads for Google &amp; Meta in seconds.
                  </p>
                  <Link
                    href="/dashboard/ai-creation"
                    onClick={onNavigate}
                    className="mt-2 inline-flex items-center gap-1 text-[10px] font-semibold text-indigo-600 hover:text-indigo-700 dark:text-indigo-300 dark:hover:text-indigo-200"
                  >
                    Try it now
                    <ChevronRightOutlinedIcon sx={{ fontSize: 12 }} />
                  </Link>
                </div>
              </div>
            </div>
            <p className="mt-3 px-1 text-[10px] text-slate-400 dark:text-slate-500">
              © {new Date().getFullYear()} AdSyntra
            </p>
          </>
        )}
      </div>
    </>
  );
}

// ── Layout ──────────────────────────────────────────────
export default function DashboardShell({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  const pathname = usePathname();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(false);

  useEffect(() => {
    try {
      if (window.localStorage.getItem("adsyntra:sidebar-collapsed") === "1") {
        setCollapsed(true);
      }
    } catch {
      /* ignore */
    }
  }, []);

  const toggleCollapsed = useCallback(() => {
    setCollapsed((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem(
          "adsyntra:sidebar-collapsed",
          next ? "1" : "0",
        );
      } catch {
        /* ignore */
      }
      return next;
    });
  }, []);

  const crumbs = useMemo(() => buildBreadcrumbs(pathname), [pathname]);

  return (
    <div className="adsyntra-app-shell flex min-h-screen bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-slate-100">
      {/* ── Desktop Sidebar ─────────────────────────────── */}
      <aside
        aria-label="Main navigation"
        className={`adsyntra-sidebar sticky top-0 hidden h-screen shrink-0 flex-col overflow-hidden border-r border-slate-200 bg-white transition-[width] duration-200 ease-out dark:border-slate-800 dark:bg-slate-950 md:flex ${
          collapsed ? "w-[72px]" : "w-64"
        }`}
      >
        <SidebarContent collapsed={collapsed} pathname={pathname} />
      </aside>

      {/* ── Mobile Drawer ───────────────────────────────── */}
      <Drawer
        anchor="left"
        open={mobileOpen}
        onClose={() => setMobileOpen(false)}
        PaperProps={{
          sx: {
            width: "min(85vw, 300px)",
            display: "flex",
            flexDirection: "column",
          },
        }}
      >
        <div aria-label="Mobile navigation" className="flex h-full flex-col">
          <SidebarContent
            collapsed={false}
            pathname={pathname}
            isMobile
            onNavigate={() => setMobileOpen(false)}
            onCloseMobile={() => setMobileOpen(false)}
          />
        </div>
      </Drawer>

      {/* ── Main column ─────────────────────────────────── */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Mobile header */}
        <div className="adsyntra-topbar sticky top-0 z-40 flex items-center justify-between gap-2 border-b border-slate-200 bg-white/85 px-4 py-2.5 backdrop-blur-md dark:border-slate-800 dark:bg-slate-950/85 md:hidden">
          <div className="flex min-w-0 items-center gap-1.5">
            <IconButton
              size="small"
              onClick={() => setMobileOpen(true)}
              aria-label="Open menu"
              sx={{ ml: -1 }}
            >
              <MenuOutlinedIcon fontSize="small" />
            </IconButton>
            <Link href="/dashboard" className="flex items-center gap-2">
              <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-gradient-to-br from-indigo-600 to-blue-600 text-[11px] font-bold text-white">
                AS
              </div>
              <span className="text-sm font-bold text-slate-900 dark:text-slate-100">
                AdSyntra
              </span>
            </Link>
          </div>

          <div className="flex items-center gap-1.5">
            <CreateMenuButton size="small" label="Create" />
            <AccountMenu compact />
          </div>
        </div>

        {/* Desktop header */}
        <header className="adsyntra-topbar sticky top-0 z-40 hidden h-16 items-center gap-4 border-b border-slate-200 bg-white/85 px-6 backdrop-blur-md dark:border-slate-800 dark:bg-slate-950/85 md:flex">
          <div className="flex min-w-0 flex-1 items-center gap-2">
            <Tooltip title={collapsed ? "Expand sidebar" : "Collapse sidebar"} arrow>
              <IconButton
                size="small"
                onClick={toggleCollapsed}
                aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
              >
                {collapsed ? (
                  <ChevronRightOutlinedIcon fontSize="small" />
                ) : (
                  <ChevronLeftOutlinedIcon fontSize="small" />
                )}
              </IconButton>
            </Tooltip>
            <Breadcrumbs crumbs={crumbs} />
          </div>

          <div className="flex shrink-0 items-center gap-3">
            <GlobalSearch />
            <CreateMenuButton
              label={
                // shows "Create Campaign" on wide screens but the menu covers all outputs
                "Create"
              }
            />
            <AccountMenu />
          </div>
        </header>

        <ThemePreferenceSync />

        <main className="adsyntra-main-content mx-auto w-full max-w-[1600px] flex-1 p-4 sm:p-6 lg:p-8">
          {children}
        </main>
      </div>
    </div>
  );
}