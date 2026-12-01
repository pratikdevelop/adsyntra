export type ChannelGoal = "SALES" | "LEADS" | "STORE_VISITS" | "APP_INSTALLS" | "AWARENESS" | "OTHER";
export type ChannelBusinessModel = "STORE_FRONT" | "SERVICE_AREA" | "HYBRID" | "ONLINE_ONLY";
export type ChannelProvider = "google" | "meta";

export interface ChannelRecommendationInput {
  goal: ChannelGoal;
  businessModel: ChannelBusinessModel;
  industry: string;
}

export interface ChannelRecommendation {
  recommendedProviders: ChannelProvider[];
  headline: string;
  summary: string;
  providerReasons: Record<ChannelProvider, string>;
  note?: string;
}

const includesAny = (value: string, terms: string[]) =>
  terms.some((term) => value.includes(term));

/**
 * A transparent starting recommendation, not a performance prediction or
 * provider-eligibility check. Users can always change the suggested channels.
 */
export function recommendChannels({
  goal,
  businessModel,
  industry,
  
}: ChannelRecommendationInput): ChannelRecommendation {
  const normalizedIndustry = industry.trim().toLowerCase();
  const visualProductBusiness = includesAny(normalizedIndustry, [
    "fashion", "apparel", "clothing", "garment", "jewellery", "jewelry",
    "cosmetic", "beauty", "skincare", "furniture", "home decor", "decor",
    "restaurant", "cafe", "food", "retail", "ecommerce", "e-commerce",
  ]);
  const highIntentServiceBusiness = includesAny(normalizedIndustry, [
    "plumb", "electric", "repair", "legal", "law", "dent", "clinic",
    "doctor", "medical", "account", "consult", "tutor", "education",
    "clean", "pest control", "home service",
  ]);

  if (goal === "SALES" && visualProductBusiness) {
    return {
      recommendedProviders: ["meta", "google"],
      headline: "Start with Meta and Google Ads",
      summary: "Product-led businesses can benefit from visual discovery as well as reaching people who are already searching to buy.",
      providerReasons: {
        meta: "Useful for showcasing products through image and video ads across Facebook and Instagram.",
        google: "Helps capture people actively searching for your products or related shopping options.",
      },
    };
  }

  if (goal === "SALES" && highIntentServiceBusiness) {
    return {
      recommendedProviders: ["google", "meta"],
      headline: "Start with Google and Meta Ads",
      summary: "Use search intent to reach people looking for your service, with social campaigns as an additional way to build demand.",
      providerReasons: {
        google: "A strong starting point for reaching people searching for the service they need.",
        meta: "Can introduce your service to relevant audiences and support follow-up campaigns.",
      },
    };
  }

  if (goal === "SALES") {
    return {
      recommendedProviders: ["google", "meta"],
      headline: "Consider both advertising platforms",
      summary: "Combining search intent with social discovery gives you two different ways to reach potential customers.",
      providerReasons: {
        google: "Reach people actively searching for products or services like yours.",
        meta: "Build interest and showcase your offer through Facebook and Instagram.",
      },
    };
  }

  if (goal === "LEADS") {
    return {
      recommendedProviders: ["google", "meta"],
      headline: "Use Google and Meta to generate enquiries",
      summary: "Search can reach people looking for a solution now, while Meta can create additional enquiry opportunities.",
      providerReasons: {
        google: "Reach people searching for your service or comparing providers.",
        meta: "Support enquiry generation through social ads, messages and eligible lead forms.",
      },
      note: "The available lead destination depends on your account, business assets and provider eligibility.",
    };
  }

  if (goal === "STORE_VISITS") {
    const onlineOnly = businessModel === "ONLINE_ONLY";
    return {
      recommendedProviders: ["google", "meta"],
      headline: onlineOnly ? "Review the store-visits goal before choosing platforms" : "Start with Google and Meta for local reach",
      summary: onlineOnly
        ? "You selected an online-only business. A store-visits objective normally needs a real customer-facing location or an eligible local setup."
        : "Use local search visibility alongside social discovery to help nearby customers find your business.",
      providerReasons: {
        google: "Can help people discover a nearby business through eligible local and location-related advertising features.",
        meta: "Can build awareness among people in the areas you serve.",
      },
      note: onlineOnly
        ? "If customers do not visit a physical location, consider changing your goal to Sales or Leads. Provider location features also require separate eligibility checks."
        : "Location assets, business verification and campaign features depend on your provider account and business eligibility.",
    };
  }

  if (goal === "APP_INSTALLS") {
    return {
      recommendedProviders: ["google", "meta"],
      headline: "Consider both platforms for app growth",
      summary: "Both platforms offer app-promotion options, subject to having an eligible app and the required store listing and provider setup.",
      providerReasons: {
        google: "Can promote eligible apps across Google's supported app campaign inventory.",
        meta: "Can promote an eligible app across Facebook and Instagram placements.",
      },
      note: "You will need an eligible app/store listing and provider-side app access before an app campaign can be created.",
    };
  }

  if (goal === "AWARENESS") {
    return {
      recommendedProviders: ["meta", "google"],
      headline: "Start with Meta, with Google as an additional reach channel",
      summary: "Social image and video placements can introduce your business to new audiences; Google can extend reach through supported visual campaign types.",
      providerReasons: {
        meta: "A useful starting point for visual storytelling and broad audience discovery across Facebook and Instagram.",
        google: "Can add reach through eligible visual and video campaign formats.",
      },
    };
  }

  return {
    recommendedProviders: ["google", "meta"],
    headline: "A balanced starting point: Google and Meta",
    summary: "Your goal is broad or not yet specific, so keeping both channels available gives you flexibility as the campaign plan becomes clearer.",
    providerReasons: {
      google: "Useful for reaching people who are actively searching.",
      meta: "Useful for discovery, visual storytelling and audience engagement.",
    },
    note: "You can refine the channel mix later when your campaign objective and offer are clearer.",
  };
}
