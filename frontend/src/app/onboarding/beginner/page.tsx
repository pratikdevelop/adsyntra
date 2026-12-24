"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useAuth } from "@clerk/nextjs";
import { useEffect, useMemo, useState, type FormEvent } from "react";

import { authenticatedApiRequest } from "@/lib/api";
import {
  recommendChannels,
  type ChannelProvider,
} from "@/lib/onboarding/channel-recommendations";

type BusinessModel = "STORE_FRONT" | "SERVICE_AREA" | "HYBRID" | "ONLINE_ONLY";
type OnboardingGoal = "SALES" | "LEADS" | "STORE_VISITS" | "APP_INSTALLS" | "AWARENESS" | "OTHER";
// type OnboardingProvider = "google" | "meta";
type OnboardingProvider = ChannelProvider;

interface OnboardingRunResponse {
  run?: {
    mode?: string;
    primaryGoal?: OnboardingGoal;
    selectedProviders?: OnboardingProvider[];
  } | null;
}

interface BusinessProfileResponse {
  profile?: {
    businessName?: string;
    industry?: { code?: string; label?: string };
    businessModel?: BusinessModel;
    brandName?: string;
    websiteUrl?: string;
    productPriceRange?: string;
    monthlyAdBudget?: number;
    targetLocations?: string[];
    preferredLanguages?: string[];
    landingPageUrl?: string;
    competitorWebsites?: string[];
    businessEmail?: string;
    phoneE164?: string;
    countryCode?: string;
    address?: {
      line1?: string;
      line2?: string;
      locality?: string;
      administrativeArea?: string;
      postalCode?: string;
      countryCode?: string;
    };
    serviceAreas?: string[];
    timezone?: string;
    currency?: string;
    description?: string;
    marketingContext?: {
      productOrService?: string;
      targetCustomer?: string;
      differentiator?: string;
      workflow?: string;
    };
  } | null;
}

const GOALS: Array<{ id: OnboardingGoal; title: string; description: string }> = [
  { id: "SALES", title: "Sell products or services", description: "Get more purchases, bookings or orders." },
  { id: "LEADS", title: "Get enquiries and leads", description: "Receive calls, forms, messages or quote requests." },
  { id: "STORE_VISITS", title: "Attract local customers", description: "Help people discover or visit a physical business." },
  { id: "APP_INSTALLS", title: "Grow my app", description: "Encourage people to install and use an app." },
  { id: "AWARENESS", title: "Build awareness", description: "Reach more people and introduce them to the business." },
  { id: "OTHER", title: "Something else", description: "I have a different advertising objective." },
];

const BUSINESS_MODELS: Array<{ value: BusinessModel; label: string; description: string }> = [
  { value: "STORE_FRONT", label: "Physical location", description: "Customers visit my shop, office or venue." },
  { value: "SERVICE_AREA", label: "Service-area business", description: "I travel to customers or serve selected areas." },
  { value: "HYBRID", label: "Both online and physical", description: "Customers can visit me and buy or enquire online." },
  { value: "ONLINE_ONLY", label: "Online-only business", description: "I sell or provide services entirely online." },
];

const PROVIDERS: Array<{ id: OnboardingProvider; label: string; description: string }> = [
  { id: "google", label: "Google Ads", description: "Reach people searching for products and services." },
  { id: "meta", label: "Meta Ads", description: "Reach people across Facebook and Instagram." },
];

function toIndustryCode(label: string): string {
  const code = label.trim().toUpperCase().replace(/[^A-Z0-9]+/g, "_").replace(/^_+|_+$/g, "").slice(0, 64);
  return code || "OTHER";
}

function getRunIdFromLocation(): string {
  if (typeof window === "undefined") return "";
  return new URLSearchParams(window.location.search).get("onboardingRunId") ?? "";
}

export default function BeginnerOnboardingPage() {
  const router = useRouter();
  const { getToken, isLoaded, isSignedIn } = useAuth();

  const [runId, setRunId] = useState("");
  const [loadingProfile, setLoadingProfile] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const [businessName, setBusinessName] = useState("");
  const [industry, setIndustry] = useState("");
  const [businessModel, setBusinessModel] = useState<BusinessModel | "">("");
  const [brandName, setBrandName] = useState("");
  const [websiteUrl, setWebsiteUrl] = useState("");
  const [productPriceRange, setProductPriceRange] = useState("");
  const [monthlyAdBudget, setMonthlyAdBudget] = useState("");
  const [targetLocationsText, setTargetLocationsText] = useState("");
  const [preferredLanguagesText, setPreferredLanguagesText] = useState("");
  const [landingPageUrl, setLandingPageUrl] = useState("");
  const [competitorWebsitesText, setCompetitorWebsitesText] = useState("");
  const [businessEmail, setBusinessEmail] = useState("");
  const [phoneE164, setPhoneE164] = useState("");
  const [countryCode, setCountryCode] = useState("");
  const [addressLine1, setAddressLine1] = useState("");
  const [addressLine2, setAddressLine2] = useState("");
  const [locality, setLocality] = useState("");
  const [administrativeArea, setAdministrativeArea] = useState("");
  const [postalCode, setPostalCode] = useState("");
  const [serviceAreasText, setServiceAreasText] = useState("");
  const [timezone, setTimezone] = useState("");
  const [currency, setCurrency] = useState("");
  const [description, setDescription] = useState("");
  const [showMarketingContext, setShowMarketingContext] = useState(false);
  const [productOrService, setProductOrService] = useState("");
  const [targetCustomer, setTargetCustomer] = useState("");
  const [differentiator, setDifferentiator] = useState("");
  const [workflow, setWorkflow] = useState("");
  const [primaryGoal, setPrimaryGoal] = useState<OnboardingGoal | "">("");
  const [selectedProviders, setSelectedProviders] = useState<OnboardingProvider[]>([]);
  const [providersManuallySelected, setProvidersManuallySelected] = useState(false);

  const needsAddress = businessModel === "STORE_FRONT" || businessModel === "HYBRID";
  const needsServiceAreas = businessModel === "SERVICE_AREA";
  const businessModelDescription = useMemo(
    () => BUSINESS_MODELS.find((item) => item.value === businessModel)?.description ?? "",
    [businessModel],
  );
const channelRecommendation = useMemo(
  () =>
    primaryGoal && businessModel
      ? recommendChannels({ goal: primaryGoal, businessModel, industry })
      : null,
  [primaryGoal, businessModel, industry],
);

useEffect(() => {
  if (!providersManuallySelected && channelRecommendation) {
    setSelectedProviders(channelRecommendation.recommendedProviders);
  }
}, [channelRecommendation, providersManuallySelected]);
  useEffect(() => {
    const id = getRunIdFromLocation();
    if (!id) {
      setError("Your onboarding session is missing. Please start again from the welcome screen.");
      setLoadingProfile(false);
      router.replace("/onboarding");
      return;
    }
    setRunId(id);
  }, [router]);

  useEffect(() => {
    if (!isLoaded || !isSignedIn || !runId) return;

    let cancelled = false;

    const loadProfile = async () => {
      try {
        setLoadingProfile(true);
        const token = await getToken();
        if (!token) throw new Error("Unable to get your authentication token.");

        const [profileResponse, runResponse] = await Promise.all([
          authenticatedApiRequest(
            "/api/onboarding/business-profile",
            token,
          ) as Promise<BusinessProfileResponse>,
          authenticatedApiRequest(
            `/api/onboarding/runs/${encodeURIComponent(runId)}`,
            token,
          ) as Promise<OnboardingRunResponse>,
        ]);

        if (cancelled) return;
        if (runResponse.run?.mode !== "beginner") {
          throw new Error("This onboarding session is not a beginner setup. Return to the welcome screen.");
        }
        setPrimaryGoal(runResponse.run?.primaryGoal ?? "");
const savedProviders = runResponse.run?.selectedProviders ?? [];
setSelectedProviders(savedProviders);
setProvidersManuallySelected(savedProviders.length > 0);
        if (!profileResponse.profile) return;
        const profile = profileResponse.profile;
        setBusinessName(profile.businessName ?? "");
        setIndustry(profile.industry?.label ?? "");
        setBusinessModel(profile.businessModel ?? "");
        setBrandName(profile.brandName ?? "");
        setWebsiteUrl(profile.websiteUrl ?? "");
        setProductPriceRange(profile.productPriceRange ?? "");
        setMonthlyAdBudget(profile.monthlyAdBudget === undefined ? "" : String(profile.monthlyAdBudget));
        setTargetLocationsText((profile.targetLocations ?? []).join(", "));
        setPreferredLanguagesText((profile.preferredLanguages ?? []).join(", "));
        setLandingPageUrl(profile.landingPageUrl ?? "");
        setCompetitorWebsitesText((profile.competitorWebsites ?? []).join("\n"));
        setBusinessEmail(profile.businessEmail ?? "");
        setPhoneE164(profile.phoneE164 ?? "");
        setCountryCode(profile.countryCode ?? "");
        setAddressLine1(profile.address?.line1 ?? "");
        setAddressLine2(profile.address?.line2 ?? "");
        setLocality(profile.address?.locality ?? "");
        setAdministrativeArea(profile.address?.administrativeArea ?? "");
        setPostalCode(profile.address?.postalCode ?? "");
        setServiceAreasText((profile.serviceAreas ?? []).join(", "));
        setTimezone(profile.timezone ?? "");
        setCurrency(profile.currency ?? "");
        setDescription(profile.description ?? "");
        setProductOrService(profile.marketingContext?.productOrService ?? "");
        setTargetCustomer(profile.marketingContext?.targetCustomer ?? "");
        setDifferentiator(profile.marketingContext?.differentiator ?? "");
        setWorkflow(profile.marketingContext?.workflow ?? "");
        setShowMarketingContext(
          Object.values(profile.marketingContext ?? {}).some((value) => Boolean(value?.trim())),
        );
      } catch (cause) {
        if (!cancelled) {
          setError(
            cause instanceof Error
              ? cause.message
              : "Unable to load your saved business profile.",
          );
        }
      } finally {
        if (!cancelled) setLoadingProfile(false);
      }
    };

    void loadProfile();
    return () => {
      cancelled = true;
    };
  }, [getToken, isLoaded, isSignedIn, runId]);

  const toggleProvider = (provider: OnboardingProvider) => {
    setProvidersManuallySelected(true);
    setSelectedProviders((current) =>
      current.includes(provider)
        ? current.filter((item) => item !== provider)
        : [...current, provider],
    );
  };

  const saveAndContinue = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError("");
    setNotice("");

    if (!runId) {
      setError("Your onboarding session is missing. Return to the welcome screen and start again.");
      return;
    }
    if (!businessModel) {
      setError("Choose the type of business you operate.");
      return;
    }
    const country = countryCode.trim().toUpperCase();
    const industryLabel = industry.trim();
    if (!/^[A-Z]{2}$/.test(country)) {
      setError("Enter the two-letter country code for your business, such as IN or US.");
      return;
    }
    if (!industryLabel) {
      setError("Enter your business industry.");
      return;
    }

    const serviceAreas = serviceAreasText
      .split(/[,;\n]/)
      .map((item) => item.trim())
      .filter(Boolean);

    const monthlyBudgetValue = monthlyAdBudget.trim() === "" ? null : Number(monthlyAdBudget);
    if (monthlyBudgetValue !== null && (!Number.isFinite(monthlyBudgetValue) || monthlyBudgetValue < 0)) {
      setError("Monthly advertising budget must be a valid amount of zero or more.");
      return;
    }
    const splitListInput = (value: string) => [...new Set(
      value.split(/[,;\n]/).map((item) => item.trim()).filter(Boolean),
    )];

    const profilePayload: Record<string, unknown> = {
      businessName: businessName.trim(),
      industry: { code: toIndustryCode(industryLabel), label: industryLabel },
      businessModel,
      brandName: brandName.trim(),
      productPriceRange: productPriceRange.trim(),
      monthlyAdBudget: monthlyBudgetValue,
      targetLocations: splitListInput(targetLocationsText),
      preferredLanguages: splitListInput(preferredLanguagesText),
      landingPageUrl: landingPageUrl.trim(),
      competitorWebsites: splitListInput(competitorWebsitesText),
      businessEmail: businessEmail.trim(),
      countryCode: country,
      serviceAreas,
      timezone: timezone.trim(),
      currency: currency.trim().toUpperCase(),
      marketingContext: {
        productOrService: productOrService.trim(),
        targetCustomer: targetCustomer.trim(),
        differentiator: differentiator.trim(),
        workflow: workflow.trim(),
      },
    };

    if (websiteUrl.trim()) profilePayload.websiteUrl = websiteUrl.trim();
    if (phoneE164.trim()) profilePayload.phoneE164 = phoneE164.trim();
    if (description.trim()) profilePayload.description = description.trim();

    if (!needsAddress) profilePayload.address = null;

    if (needsAddress) {
      profilePayload.address = {
        line1: addressLine1.trim(),
        ...(addressLine2.trim() ? { line2: addressLine2.trim() } : {}),
        locality: locality.trim(),
        ...(administrativeArea.trim() ? { administrativeArea: administrativeArea.trim() } : {}),
        ...(postalCode.trim() ? { postalCode: postalCode.trim() } : {}),
        countryCode: country,
      };
    }

    try {
      setSaving(true);
      const token = await getToken();
      if (!token) throw new Error("Unable to get your authentication token.");

      await authenticatedApiRequest("/api/onboarding/business-profile", token, {
        method: "PUT",
        body: JSON.stringify(profilePayload),
      });

      await authenticatedApiRequest(`/api/onboarding/runs/${encodeURIComponent(runId)}`, token, {
        method: "PATCH",
        body: JSON.stringify({
          ...(primaryGoal ? { primaryGoal } : {}),
          selectedProviders,
        }),
      });

      // Mark the saved run as ready for provider connectivity before routing
      // to the next step. Previously the AI page performed this transition.
      await authenticatedApiRequest(
        `/api/onboarding/runs/${encodeURIComponent(runId)}/advance-to-connections`,
        token,
        { method: "POST", body: JSON.stringify({}) },
      );

      setNotice("Your business profile is saved. Next, connect your advertising platforms.");
      router.push(`/onboarding/assets?onboardingRunId=${encodeURIComponent(runId)}`);
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : "Unable to save your onboarding details. Please try again.",
      );
    } finally {
      setSaving(false);
    }
  };

  if (!isLoaded || !isSignedIn || loadingProfile) {
    return (
      <main className="flex min-h-[70vh] items-center justify-center px-6">
        <p className="text-sm text-slate-500">Loading your guided setup…</p>
      </main>
    );
  }

  return (
    <main className="min-h-[calc(100vh-5rem)] bg-slate-50 px-4 py-8 sm:px-6 lg:py-12">
      <div className="mx-auto max-w-4xl">
        <div className="mb-7 flex items-center justify-between">
          <Link href="/onboarding" className="text-sm font-medium text-slate-500 hover:text-slate-900">
            ← Change onboarding path
          </Link>
          <span className="text-xs font-semibold text-slate-500">Step 1 of 3 · Business profile</span>
        </div>

        <header className="mb-8">
          <p className="text-xs font-bold uppercase tracking-[0.18em] text-blue-600">Beginner setup</p>
          <h1 className="mt-2 text-3xl font-bold tracking-tight text-slate-950">Let’s understand your business</h1>
          <p className="mt-3 max-w-2xl text-sm leading-6 text-slate-600">
            Share a few details once. AdSyntra will use them to guide your platform setup and prepare relevant advertising workflows. You can update these details later.
          </p>
        </header>

        {error && <div role="alert" className="mb-6 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{error}</div>}
        {notice && <div role="status" className="mb-6 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">{notice}</div>}

        <form onSubmit={saveAndContinue} className="space-y-7">
          <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-7">
            <div className="mb-5">
              <h2 className="text-lg font-bold text-slate-900">Business details</h2>
              <p className="mt-1 text-sm text-slate-500">We use this information to understand what you offer and where you operate.</p>
            </div>

            <div className="grid gap-5 sm:grid-cols-2">
              <Field label="Business name" required>
                <input required maxLength={160} value={businessName} onChange={(event) => setBusinessName(event.target.value)} className={inputClass} placeholder="e.g. Acme Studio" />
              </Field>
              <Field label="Industry" required>
                <input required maxLength={120} value={industry} onChange={(event) => setIndustry(event.target.value)} className={inputClass} placeholder="e.g. Clothing, Education, Software" />
              </Field>
              <Field label="Business email" required>
                <input required type="email" maxLength={320} value={businessEmail} onChange={(event) => setBusinessEmail(event.target.value)} className={inputClass} placeholder="you@business.com" />
              </Field>
              <Field label="Phone number" hint="Optional. Include country code, e.g. +919876543210.">
                <input type="tel" value={phoneE164} onChange={(event) => setPhoneE164(event.target.value)} className={inputClass} placeholder="+919876543210" />
              </Field>
              <Field label="Website" hint="Optional. Include https:// or http://.">
                <input type="url" value={websiteUrl} onChange={(event) => setWebsiteUrl(event.target.value)} className={inputClass} placeholder="https://example.com" />
              </Field>
              <Field label="Business country code" required hint="Two-letter country code, e.g. IN or US.">
                <input required minLength={2} maxLength={2} value={countryCode} onChange={(event) => setCountryCode(event.target.value.toUpperCase())} className={inputClass} placeholder="IN" />
              </Field>
              <Field label="Business type" required>
                <select required value={businessModel} onChange={(event) => setBusinessModel(event.target.value as BusinessModel | "")} className={inputClass}>
                  <option value="">Choose business type</option>
                  {BUSINESS_MODELS.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}
                </select>
                {businessModelDescription && <span className="mt-1 block text-xs text-slate-500">{businessModelDescription}</span>}
              </Field>
              <Field label="Reporting timezone" required hint="Use an IANA timezone, e.g. Asia/Kolkata.">
                <input required value={timezone} onChange={(event) => setTimezone(event.target.value)} className={inputClass} placeholder="Asia/Kolkata" />
              </Field>
              <Field label="Advertising account currency" required hint="Three-letter currency code, e.g. INR or USD. Confirm before account creation.">
                <input required minLength={3} maxLength={3} value={currency} onChange={(event) => setCurrency(event.target.value.toUpperCase())} className={inputClass} placeholder="INR" />
              </Field>
            </div>

            {needsAddress && (
              <div className="mt-6 border-t border-slate-100 pt-6">
                <h3 className="text-sm font-bold text-slate-900">Business address</h3>
                <p className="mt-1 text-xs text-slate-500">Required for a physical or hybrid business. This does not mean the address will be published.</p>
                <div className="mt-4 grid gap-4 sm:grid-cols-2">
                  <Field label="Address line 1" required>
                    <input required value={addressLine1} onChange={(event) => setAddressLine1(event.target.value)} className={inputClass} />
                  </Field>
                  <Field label="Address line 2">
                    <input value={addressLine2} onChange={(event) => setAddressLine2(event.target.value)} className={inputClass} />
                  </Field>
                  <Field label="City / locality" required>
                    <input required value={locality} onChange={(event) => setLocality(event.target.value)} className={inputClass} />
                  </Field>
                  <Field label="State / administrative area">
                    <input value={administrativeArea} onChange={(event) => setAdministrativeArea(event.target.value)} className={inputClass} />
                  </Field>
                  <Field label="Postal code">
                    <input value={postalCode} onChange={(event) => setPostalCode(event.target.value)} className={inputClass} />
                  </Field>
                </div>
              </div>
            )}

            {needsServiceAreas && (
              <div className="mt-6 border-t border-slate-100 pt-6">
                <Field label="Service areas" required hint="Separate multiple cities or regions with commas.">
                  <textarea required rows={3} value={serviceAreasText} onChange={(event) => setServiceAreasText(event.target.value)} className={inputClass} placeholder="e.g. Indore, Ujjain, Bhopal" />
                </Field>
              </div>
            )}

            <div className="mt-5">
              <Field label="What does your business do?" hint="Optional. A short description helps future recommendations.">
                <textarea rows={3} maxLength={2000} value={description} onChange={(event) => setDescription(event.target.value)} className={inputClass} placeholder="Describe your products, services and customers…" />
              </Field>
            </div>

            <div className="mt-6 border-t border-slate-100 pt-6">
              <button
                type="button"
                aria-expanded={showMarketingContext}
                onClick={() => setShowMarketingContext((current) => !current)}
                className="flex w-full items-center justify-between gap-3 text-left"
              >
                <span>
                  <span className="block text-sm font-bold text-slate-900">
                    Help AdSyntra understand your business
                  </span>
                  <span className="mt-1 block text-xs font-normal text-slate-500">
                    Optional marketing context. You can skip this and add it later.
                  </span>
                </span>
                <span className="shrink-0 text-sm font-semibold text-blue-700">
                  {showMarketingContext ? "Hide details" : "Add details"}
                </span>
              </button>

              {showMarketingContext && (
                <div className="mt-5 grid gap-4 sm:grid-cols-2">
                  <Field label="What product or service do you want to promote?" hint="Keep it factual. Up to 500 characters.">
                    <textarea
                      rows={3}
                      maxLength={500}
                      value={productOrService}
                      onChange={(event) => setProductOrService(event.target.value)}
                      className={inputClass}
                      placeholder="e.g. Custom-made furniture and interior solutions"
                    />
                  </Field>
                  <Field label="Who is your ideal customer?" hint="Describe the customer group you want to reach.">
                    <textarea
                      rows={3}
                      maxLength={500}
                      value={targetCustomer}
                      onChange={(event) => setTargetCustomer(event.target.value)}
                      className={inputClass}
                      placeholder="e.g. Homeowners renovating their living spaces"
                    />
                  </Field>
                  <Field label="What makes your business different?" hint="Avoid claims you cannot substantiate.">
                    <textarea
                      rows={3}
                      maxLength={500}
                      value={differentiator}
                      onChange={(event) => setDifferentiator(event.target.value)}
                      className={inputClass}
                      placeholder="e.g. Made-to-measure designs with local installation"
                    />
                  </Field>
                  <Field label="What is the main customer use case or workflow?" hint="What does a customer typically do with your product or service?">
                    <textarea
                      rows={3}
                      maxLength={500}
                      value={workflow}
                      onChange={(event) => setWorkflow(event.target.value)}
                      className={inputClass}
                      placeholder="e.g. Browse designs, request a consultation, then place an order"
                    />
                  </Field>
                </div>
              )}
            </div>
          </section>

          <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-7">
            <div className="mb-5">
              <h2 className="text-lg font-bold text-slate-900">Campaign planning details <span className="text-xs font-medium text-slate-400">Optional</span></h2>
              <p className="mt-1 text-sm text-slate-500">These details help AdSyntra prepare a more relevant campaign preview. You can leave any field blank.</p>
            </div>
            <div className="grid gap-5 sm:grid-cols-2">
              <Field label="Brand name" hint="If your public-facing brand differs from your registered business name.">
                <input maxLength={160} value={brandName} onChange={(event) => setBrandName(event.target.value)} className={inputClass} placeholder="e.g. Acme Living" />
              </Field>
              <Field label="Product or service price range" hint="A factual range, e.g. ₹5,000–₹25,000.">
                <input maxLength={120} value={productPriceRange} onChange={(event) => setProductPriceRange(event.target.value)} className={inputClass} placeholder="e.g. ₹5,000–₹25,000" />
              </Field>
              <Field label="Monthly advertising budget" hint={currency ? `Optional amount in ${currency}. This is a planning input, not a spend authorization.` : "Optional planning amount in your selected account currency."}>
                <input type="number" min="0" max="1000000000" step="0.01" value={monthlyAdBudget} onChange={(event) => setMonthlyAdBudget(event.target.value)} className={inputClass} placeholder="e.g. 15000" />
              </Field>
              <Field label="Preferred campaign target locations" hint="Separate locations with commas or new lines. These are campaign preferences, not your registered address.">
                <textarea rows={3} maxLength={2000} value={targetLocationsText} onChange={(event) => setTargetLocationsText(event.target.value)} className={inputClass} placeholder="e.g. Indore, Ujjain, Bhopal" />
              </Field>
              <Field label="Preferred ad languages" hint="Enter languages your intended customers use, for example English, Hindi or Marathi. These are targeting preferences, not inferred from your country.">
                <input maxLength={960} value={preferredLanguagesText} onChange={(event) => setPreferredLanguagesText(event.target.value)} className={inputClass} placeholder="e.g. English, Hindi" />
              </Field>
              <Field label="Landing page URL" hint="Optional. Use the page you want people to visit from an ad.">
                <input type="url" maxLength={2048} value={landingPageUrl} onChange={(event) => setLandingPageUrl(event.target.value)} className={inputClass} placeholder="https://example.com/offer" />
              </Field>
              <Field label="Competitor websites" hint="Optional. Add public website URLs, one per line. AdSyntra stores these as research references; it does not assume their claims are true.">
                <textarea rows={3} maxLength={5000} value={competitorWebsitesText} onChange={(event) => setCompetitorWebsitesText(event.target.value)} className={inputClass} placeholder={"https://competitor-one.com\nhttps://competitor-two.com"} />
              </Field>
            </div>
          </section>

          <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-7">
            <h2 className="text-lg font-bold text-slate-900">What do you want to achieve? <span className="text-xs font-medium text-slate-400">Optional</span></h2>
            <p className="mt-1 text-sm text-slate-500">This helps tailor your AI campaign ideas. You can skip it and choose an objective later.</p>
            <div className="mt-5 grid gap-3 sm:grid-cols-2">
              {GOALS.map((goal) => {
                const checked = primaryGoal === goal.id;
                return (
                  <label key={goal.id} className={`flex cursor-pointer items-start gap-3 rounded-xl border p-4 transition ${checked ? "border-blue-300 bg-blue-50/60" : "border-slate-200 hover:border-slate-300"}`}>
                    <input type="radio" name="primaryGoal" value={goal.id} checked={checked} onChange={() => setPrimaryGoal(goal.id)} className="mt-1 h-4 w-4 accent-blue-600" />
                    <span>
                      <span className="block text-sm font-semibold text-slate-900">{goal.title}</span>
                      <span className="mt-1 block text-xs leading-5 text-slate-500">{goal.description}</span>
                    </span>
                  </label>
                );
              })}
            </div>
          </section>

          <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-7">
            <h2 className="text-lg font-bold text-slate-900">Recommended advertising channels <span className="text-xs font-medium text-slate-400">Optional</span></h2>
            <p className="mt-1 text-sm text-slate-500">These are planning suggestions only. You do not need to connect Google Ads or Meta during onboarding.</p>
            {/* <p className="mt-1 text-sm text-slate-500">Choose Google, Meta, or both. AdSyntra will guide setup for the platforms you select.</p>
            <div className="mt-5 grid gap-3 sm:grid-cols-2">
              {PROVIDERS.map((provider) => {
                const checked = selectedProviders.includes(provider.id);
                return (
                  <label key={provider.id} className={`flex cursor-pointer items-start gap-3 rounded-xl border p-4 transition ${checked ? "border-blue-300 bg-blue-50/60" : "border-slate-200 hover:border-slate-300"}`}>
                    <input type="checkbox" checked={checked} onChange={() => toggleProvider(provider.id)} className="mt-1 h-4 w-4 accent-blue-600" />
                    <span>
                      <span className="block text-sm font-semibold text-slate-900">{provider.label}</span>
                      <span className="mt-1 block text-xs leading-5 text-slate-500">{provider.description}</span>
                    </span>
                  </label>
                );
              })}
            </div> */}

            {!channelRecommendation && (
              <p className="mt-4 text-sm text-slate-500">Choose an advertising goal above to see channel suggestions, or skip it and let the AI help you decide later.</p>
            )}
            {channelRecommendation && (
  <section className="rounded-2xl border border-blue-200 bg-blue-50/60 p-5 sm:p-7">
    <p className="text-xs font-bold uppercase tracking-[0.16em] text-blue-700">
      AdSyntra channel suggestion
    </p>
    <h2 className="mt-2 text-lg font-bold text-slate-950">
      {channelRecommendation.headline}
    </h2>
    <p className="mt-2 text-sm leading-6 text-slate-700">
      {channelRecommendation.summary}
    </p>
    <div className="mt-4 grid gap-3 sm:grid-cols-2">
      <div className="rounded-xl border border-white bg-white/80 p-4">
        <p className="text-sm font-semibold text-slate-900">Google Ads</p>
        <p className="mt-1 text-xs leading-5 text-slate-600">
          {channelRecommendation.providerReasons.google}
        </p>
      </div>
      <div className="rounded-xl border border-white bg-white/80 p-4">
        <p className="text-sm font-semibold text-slate-900">Meta Ads</p>
        <p className="mt-1 text-xs leading-5 text-slate-600">
          {channelRecommendation.providerReasons.meta}
        </p>
      </div>
    </div>
    {channelRecommendation.note && (
      <p className="mt-4 text-xs leading-5 text-slate-600">
        {channelRecommendation.note}
      </p>
    )}
  </section>
)}

<section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-7">
  <div className="flex flex-wrap items-start justify-between gap-3">
    <div>
      <h2 className="text-lg font-bold text-slate-900">
        Confirm your advertising platforms
      </h2>
      <p className="mt-1 text-sm text-slate-500">
        Your suggested platforms are preselected. You can change this selection at any time.
      </p>
    </div>
    {channelRecommendation && providersManuallySelected && (
      <button
        type="button"
        onClick={() => setProvidersManuallySelected(false)}
        className="text-sm font-semibold text-blue-700 hover:text-blue-800"
      >
        Use recommendation
      </button>
    )}
  </div>
  <div className="mt-5 grid gap-3 sm:grid-cols-2">
    {PROVIDERS.map((provider) => {
      const checked = selectedProviders.includes(provider.id);
      const recommended =
        channelRecommendation?.recommendedProviders.includes(provider.id) ?? false;

      return (
        <label
          key={provider.id}
          className={`flex cursor-pointer items-start gap-3 rounded-xl border p-4 transition ${
            checked
              ? "border-blue-300 bg-blue-50/60"
              : "border-slate-200 hover:border-slate-300"
          }`}
        >
          <input
            type="checkbox"
            checked={checked}
            onChange={() => toggleProvider(provider.id)}
            className="mt-1 h-4 w-4 accent-blue-600"
          />
          <span>
            <span className="flex flex-wrap items-center gap-2">
              <span className="text-sm font-semibold text-slate-900">
                {provider.label}
              </span>
              {recommended && (
                <span className="rounded-full bg-blue-100 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-blue-700">
                  Suggested
                </span>
              )}
            </span>
            <span className="mt-1 block text-xs leading-5 text-slate-500">
              {provider.description}
            </span>
          </span>
        </label>
      );
    })}
  </div>
</section>
          </section>

          <div className="flex flex-col-reverse gap-3 sm:flex-row sm:items-center sm:justify-between">
            <Link href="/onboarding" className="inline-flex justify-center rounded-xl border border-slate-300 bg-white px-5 py-3 text-sm font-semibold text-slate-700 hover:bg-slate-50">
              Back
            </Link>
            <button type="submit" disabled={saving} className="inline-flex items-center justify-center gap-2 rounded-xl bg-blue-600 px-6 py-3 text-sm font-semibold text-white shadow-sm transition hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-60">
              {saving ? "Saving your details…" : "Save and explore AI campaigns"}
              {!saving && <span aria-hidden="true">→</span>}
            </button>
          </div>
        </form>

        <p className="mt-6 text-center text-xs leading-5 text-slate-500">
          Your business profile powers AI campaign recommendations. Connect an advertising account later, only when you are ready to create or publish campaigns on that platform.
        </p>
      </div>
    </main>
  );
}

const inputClass =
  "mt-1 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-3 text-sm text-slate-900 outline-none transition placeholder:text-slate-400 focus:border-blue-500 focus:ring-2 focus:ring-blue-100";

function Field({
  label,
  required = false,
  hint,
  children,
}: {
  label: string;
  required?: boolean;
  hint?: string;
  children: React.ReactNode;
}) {
  return (
    <label className="block min-w-0 text-sm font-medium text-slate-700">
      <span>
        {label}
        {required && <span className="ml-1 text-red-500">*</span>}
      </span>
      {children}
      {hint && <span className="mt-1 block text-xs font-normal leading-5 text-slate-500">{hint}</span>}
    </label>
  );
}
