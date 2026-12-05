import { Alert, Box, Chip, Paper, Stack, Typography } from "@mui/material";
import type {
  CampaignCreativeFormatTemplate,
  CampaignCreativePlacement,
  CampaignStarterTemplate,
} from "./campaign-template-picker.types";

type PreviewKind = "GOOGLE_SEARCH" | "CREATIVE" | "UNSUPPORTED";

interface AdPreviewRecord {
  key: string;
  kind: PreviewKind;
  provider: "googleAds" | "metaAds";
  campaignType: string;
  hierarchyLabel: string;
  adName: string;
  adFormat: string;
  creativeFormat?: CampaignCreativeFormatTemplate;
  placement?: CampaignCreativePlacement;
  headline: string;
  supportingText: string;
  primaryText: string;
  callToAction: string;
  unsupportedReason?: string;
}

function safeList<T>(value: T[] | null | undefined): T[] {
  return Array.isArray(value) ? value : [];
}

function personalize(value: string | undefined, businessName?: string): string {
  if (!value) return "";
  const brand = businessName?.trim();
  return value.replace(/\[Brand Name\]/gi, brand || "[Brand Name]");
}

function label(value: string): string {
  return value.replace(/_/g, " ").replace(/\b\w/g, (character) => character.toUpperCase());
}

function makeUnsupportedRecord(
  input: Omit<AdPreviewRecord, "kind" | "unsupportedReason">,
  unsupportedReason: string,
): AdPreviewRecord {
  return { ...input, kind: "UNSUPPORTED", unsupportedReason };
}

function buildPreviewRecords(
  template: CampaignStarterTemplate,
  businessName?: string,
): AdPreviewRecord[] {
  const campaign = template.hierarchy?.campaign;
  const records: AdPreviewRecord[] = [];
  const google = campaign?.googleAds;
  const meta = campaign?.metaAds;

  if (template.providers.includes("googleAds")) {
    if (!google) {
      records.push(makeUnsupportedRecord({
        key: "google-missing-hierarchy",
        provider: "googleAds",
        campaignType: template.googleCampaignType,
        hierarchyLabel: "Google Ads campaign",
        adName: "Provider structure unavailable",
        adFormat: "NOT_DEFINED",
        headline: "",
        supportingText: "",
        primaryText: "",
        callToAction: "",
      }, "The selected template does not include a Google ad-group and ad structure."));
    } else if (safeList(google.adGroups).length === 0) {
      records.push(makeUnsupportedRecord({
        key: "google-empty-groups",
        provider: "googleAds",
        campaignType: google.campaignType || template.googleCampaignType,
        hierarchyLabel: "Google Ads campaign",
        adName: "No ad groups defined",
        adFormat: "NOT_DEFINED",
        headline: "",
        supportingText: "",
        primaryText: "",
        callToAction: "",
      }, "This template has no Google ad groups to preview."));
    } else {
      for (const group of google.adGroups) {
        const ads = safeList(group.ads);
        if (ads.length === 0) {
          records.push(makeUnsupportedRecord({
            key: `google-${group.id}-empty`,
            provider: "googleAds",
            campaignType: google.campaignType || template.googleCampaignType,
            hierarchyLabel: `Ad group · ${group.name}`,
            adName: "No ads defined",
            adFormat: "NOT_DEFINED",
            headline: "",
            supportingText: "",
            primaryText: "",
            callToAction: "",
          }, "This ad group does not contain an ad definition."));
          continue;
        }

        for (const ad of ads) {
          const common = {
            provider: "googleAds" as const,
            campaignType: google.campaignType || template.googleCampaignType,
            hierarchyLabel: `Ad group · ${group.name}`,
            adName: ad.name,
            adFormat: ad.format,
            headline: personalize(safeList(ad.headlines)[0] ?? template.googleHeadlines[0], businessName),
            supportingText: personalize(safeList(ad.descriptions)[0] ?? template.googleDescriptions[0], businessName),
            primaryText: "",
            callToAction: "Visit site",
          };

          if (ad.format === "RESPONSIVE_SEARCH_AD") {
            if (google.campaignType !== "SEARCH") {
              records.push(makeUnsupportedRecord({
                ...common,
                key: `google-${group.id}-${ad.id}-search-mismatch`,
              }, `The template declares a Search ad format under the ${label(google.campaignType)} campaign type. The preview is withheld because this provider mapping is inconsistent.`));
            } else {
              records.push({
                ...common,
                key: `google-${group.id}-${ad.id}-search`,
                kind: "GOOGLE_SEARCH",
              });
            }
            continue;
          }

          if (!["DISPLAY", "DEMAND_GEN", "APP"].includes(google.campaignType)) {
            records.push(makeUnsupportedRecord({
              ...common,
              key: `google-${group.id}-${ad.id}-unsupported-campaign`,
            }, `${label(google.campaignType)} is not represented by the current template preview contract. It will not be shown as a Search, Display or Demand Gen ad.`));
            continue;
          }

          const creativeFormats = safeList(ad.creativeFormats).filter((format) => format.provider === "googleAds");
          if (creativeFormats.length === 0) {
            records.push(makeUnsupportedRecord({
              ...common,
              key: `google-${group.id}-${ad.id}-unsupported`,
            }, `${label(ad.format)} has no provider-compatible creative format or placement requirements in this template.`));
            continue;
          }

          for (const format of creativeFormats) {
            const placements = safeList(format.placements).filter((placement) => placement.startsWith("GOOGLE_"));
            if (placements.length === 0) {
              records.push(makeUnsupportedRecord({
                ...common,
                key: `google-${group.id}-${ad.id}-${format.id}-unsupported`,
                creativeFormat: format,
              }, "This creative format does not declare a supported Google placement."));
              continue;
            }
            for (const placement of placements) {
              records.push({
                ...common,
                key: `google-${group.id}-${ad.id}-${format.id}-${placement}`,
                kind: "CREATIVE",
                creativeFormat: format,
                placement,
              });
            }
          }
        }
      }
    }
  }

  if (template.providers.includes("metaAds")) {
    if (!meta) {
      records.push(makeUnsupportedRecord({
        key: "meta-missing-hierarchy",
        provider: "metaAds",
        campaignType: "Meta Ads",
        hierarchyLabel: "Meta Ads campaign",
        adName: "Provider structure unavailable",
        adFormat: "NOT_DEFINED",
        headline: "",
        supportingText: "",
        primaryText: "",
        callToAction: "",
      }, "The selected template does not include a Meta ad-set and ad structure."));
    } else if (safeList(meta.adSets).length === 0) {
      records.push(makeUnsupportedRecord({
        key: "meta-empty-sets",
        provider: "metaAds",
        campaignType: "Meta Ads",
        hierarchyLabel: "Meta Ads campaign",
        adName: "No ad sets defined",
        adFormat: "NOT_DEFINED",
        headline: "",
        supportingText: "",
        primaryText: "",
        callToAction: "",
      }, "This template has no Meta ad sets to preview."));
    } else {
      for (const adSet of meta.adSets) {
        const ads = safeList(adSet.ads);
        if (ads.length === 0) {
          records.push(makeUnsupportedRecord({
            key: `meta-${adSet.id}-empty`,
            provider: "metaAds",
            campaignType: "Meta Ads",
            hierarchyLabel: `Ad set · ${adSet.name}`,
            adName: "No ads defined",
            adFormat: "NOT_DEFINED",
            headline: "",
            supportingText: "",
            primaryText: "",
            callToAction: "",
          }, "This ad set does not contain an ad definition."));
          continue;
        }

        for (const ad of ads) {
          const common = {
            provider: "metaAds" as const,
            campaignType: "Meta Ads",
            hierarchyLabel: `Ad set · ${adSet.name}`,
            adName: ad.name,
            adFormat: ad.format,
            headline: personalize(ad.headline, businessName),
            supportingText: personalize(ad.description, businessName),
            primaryText: personalize(ad.primaryText, businessName),
            callToAction: label(ad.callToAction),
          };
          const creativeFormats = safeList(ad.creativeFormats).filter((format) => format.provider === "metaAds");
          if (creativeFormats.length === 0) {
            records.push(makeUnsupportedRecord({
              ...common,
              key: `meta-${adSet.id}-${ad.id}-unsupported`,
            }, `${label(ad.format)} has no provider-compatible placement requirements in this template.`));
            continue;
          }

          for (const format of creativeFormats) {
            const placements = safeList(format.placements).filter((placement) => placement.startsWith("META_"));
            if (placements.length === 0) {
              records.push(makeUnsupportedRecord({
                ...common,
                key: `meta-${adSet.id}-${ad.id}-${format.id}-unsupported`,
                creativeFormat: format,
              }, "This creative format does not declare a supported Meta placement."));
              continue;
            }
            for (const placement of placements) {
              records.push({
                ...common,
                key: `meta-${adSet.id}-${ad.id}-${format.id}-${placement}`,
                kind: "CREATIVE",
                creativeFormat: format,
                placement,
              });
            }
          }
        }
      }
    }
  }

  return records;
}

function getPlacementAspectRatio(
  format: CampaignCreativeFormatTemplate,
  placement?: CampaignCreativePlacement,
): string {
  const placementRatio = format.placementRequirements.find((item) => item.placement === placement)?.aspectRatios[0];
  if (placementRatio) return placementRatio;
  if (format.format === "CAROUSEL") return format.media.cards[0]?.media.aspectRatios[0] ?? "1:1";
  return format.media.aspectRatios[0] ?? "4:5";
}

function CreativeMediaSlot({ record, businessName }: { record: AdPreviewRecord; businessName?: string }) {
  const format = record.creativeFormat;
  if (!format) return null;

  if (format.format === "CAROUSEL") {
    return (
      <Box sx={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(118px, 1fr))", gap: 1 }}>
        {format.media.cards.map((card) => (
          <Box key={card.position} sx={{ minWidth: 0, border: 1, borderColor: "divider", borderRadius: 2, overflow: "hidden", bgcolor: "background.paper" }}>
            <Box sx={{
              aspectRatio: card.media.aspectRatios[0]?.replace(":", " / ") ?? "1 / 1",
              minHeight: 92,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              bgcolor: "action.hover",
              background: "linear-gradient(145deg, rgba(99,102,241,.14), rgba(148,163,184,.18))",
            }}>
              <Typography variant="caption" fontWeight={800} color="text.secondary">CARD {card.position}</Typography>
            </Box>
            <Box sx={{ p: 1 }}>
              <Typography variant="caption" fontWeight={800} display="block" noWrap>{personalize(card.headline || `Card ${card.position}`, businessName)}</Typography>
              {card.description && <Typography variant="caption" color="text.secondary" sx={{ display: "block", mt: 0.25 }}>{personalize(card.description, businessName)}</Typography>}
              <Typography variant="caption" color="text.secondary" display="block" sx={{ mt: 0.5 }}>{card.media.kind}</Typography>
            </Box>
          </Box>
        ))}
      </Box>
    );
  }

  const aspectRatio = getPlacementAspectRatio(format, record.placement).replace(":", " / ");
  const mediaKind = format.media.kind;
  return (
    <Box sx={{
      aspectRatio,
      width: "100%",
      maxHeight: record.placement === "META_STORIES" || record.placement === "META_REELS" ? 420 : 260,
      minHeight: 150,
      display: "flex",
      flexDirection: "column",
      alignItems: "center",
      justifyContent: "center",
      gap: 1,
      borderRadius: 2,
      border: 1,
      borderColor: "divider",
      bgcolor: "action.hover",
      background: "linear-gradient(145deg, rgba(99,102,241,.14), rgba(148,163,184,.18))",
      color: "text.secondary",
      overflow: "hidden",
      px: 2,
      textAlign: "center",
    }}>
      <Typography variant="overline" fontWeight={900}>{mediaKind} ASSET SLOT</Typography>
      <Typography variant="body2" fontWeight={800}>{personalize(record.headline, businessName) || "Creative headline"}</Typography>
      <Typography variant="caption">No selected media · {getPlacementAspectRatio(format, record.placement)}</Typography>
    </Box>
  );
}

function GoogleSearchPreview({ record, businessName }: { record: AdPreviewRecord; businessName?: string }) {
  return (
    <Box sx={{ border: 1, borderColor: "divider", borderRadius: 2, p: 2, bgcolor: "background.paper" }}>
      <Typography variant="caption" color="text.secondary" fontWeight={800}>SEARCH RESULTS MOCKUP</Typography>
      <Typography variant="caption" display="block" sx={{ mt: 1, color: "success.dark", fontWeight: 800 }}>
        Ad · {businessName?.trim() || "[Brand Name]"} · Example result
      </Typography>
      <Typography sx={{ mt: 0.5, color: "primary.main", fontWeight: 700, fontSize: 17, lineHeight: 1.35 }}>
        {record.headline || "Search ad headline"}
      </Typography>
      <Typography variant="body2" color="text.secondary" sx={{ mt: 0.75, lineHeight: 1.6 }}>
        {record.supportingText || "Search ad description"}
      </Typography>
      <Typography variant="caption" color="text.secondary" display="block" sx={{ mt: 1 }}>
        Final URL and extensions are configured in the campaign builder.
      </Typography>
    </Box>
  );
}

function PlacementPreview({ record, businessName }: { record: AdPreviewRecord; businessName?: string }) {
  const format = record.creativeFormat;
  if (!format || !record.placement) return null;
  const isMeta = record.provider === "metaAds";
  const isVertical = record.placement === "META_STORIES" || record.placement === "META_REELS";
  const isAssetInput = format.deliveryModel === "ASSET_INPUT";
  const placementRatio = getPlacementAspectRatio(format, record.placement);

  return (
    <Paper variant="outlined" sx={{ borderRadius: 2.5, p: 1.5, bgcolor: "background.paper" }}>
      <Stack direction="row" alignItems="center" justifyContent="space-between" spacing={1} sx={{ mb: 1.25 }}>
        <Typography variant="caption" fontWeight={900}>{label(record.placement)}</Typography>
        <Chip size="small" variant="outlined" label={isAssetInput ? "Asset input" : label(format.format)} />
      </Stack>
      {isMeta && (
        <Box sx={{ mb: 1.25 }}>
          <Typography variant="body2" fontWeight={850}>{businessName?.trim() || "[Brand Name]"}</Typography>
          <Typography variant="caption" color="text.secondary">Sponsored · {label(record.placement)}</Typography>
          {record.primaryText && <Typography variant="body2" sx={{ mt: 1, lineHeight: 1.55 }}>{record.primaryText}</Typography>}
        </Box>
      )}
      <Box sx={{ maxWidth: isVertical ? 245 : "100%", mx: "auto" }}>
        <CreativeMediaSlot record={record} businessName={businessName} />
      </Box>
      <Box sx={{ mt: 1.25 }}>
        {record.headline && <Typography variant="body2" fontWeight={850}>{record.headline}</Typography>}
        {record.supportingText && <Typography variant="caption" color="text.secondary" display="block" sx={{ mt: 0.5, lineHeight: 1.55 }}>{record.supportingText}</Typography>}
        {isMeta && record.callToAction && <Chip size="small" color="primary" label={record.callToAction} sx={{ mt: 1 }} />}
        {!isMeta && <Typography variant="caption" color="text.secondary" display="block" sx={{ mt: 1 }}>Illustrative provider asset layout · {placementRatio}</Typography>}
      </Box>
      {format.format === "CAROUSEL" && (
        <Typography variant="caption" color="text.secondary" display="block" sx={{ mt: 1 }}>
          {format.media.minCards}–{format.media.maxCards} cards by default
          {format.media.maxCardsWithMultiShareOptimization ? ` · Up to ${format.media.maxCardsWithMultiShareOptimization} with multi-share optimization` : ""}
        </Typography>
      )}
      {isAssetInput && (
        <Alert severity="info" variant="outlined" sx={{ mt: 1.25, py: 0, "& .MuiAlert-message": { fontSize: 11, lineHeight: 1.45 } }}>
          The provider combines these assets into delivered ads; this is an asset-input preview, not a final ad-unit render.
        </Alert>
      )}
    </Paper>
  );
}

function PreviewCard({ record, businessName }: { record: AdPreviewRecord; businessName?: string }) {
  const isGoogle = record.provider === "googleAds";
  const providerLabel = isGoogle ? "Google Ads" : "Meta Ads";

  return (
    <Paper variant="outlined" sx={{ borderRadius: 3, p: 2, minWidth: 0, bgcolor: "background.paper" }}>
      <Stack direction="row" alignItems="flex-start" justifyContent="space-between" spacing={1}>
        <Box sx={{ minWidth: 0 }}>
          <Typography variant="overline" color="text.secondary" fontWeight={900}>{providerLabel} · {label(record.campaignType)}</Typography>
          <Typography variant="subtitle2" fontWeight={900} sx={{ mt: 0.25 }}>{record.adName}</Typography>
          <Typography variant="caption" color="text.secondary">{record.hierarchyLabel}</Typography>
        </Box>
        <Chip size="small" color={record.kind === "UNSUPPORTED" ? "warning" : "default"} variant="outlined" label={record.kind === "UNSUPPORTED" ? "Not previewable" : label(record.adFormat)} />
      </Stack>

      <Box sx={{ mt: 1.5 }}>
        {record.kind === "UNSUPPORTED" ? (
          <Alert severity="warning" variant="outlined">{record.unsupportedReason}</Alert>
        ) : record.kind === "GOOGLE_SEARCH" ? (
          <GoogleSearchPreview record={record} businessName={businessName} />
        ) : (
          <PlacementPreview record={record} businessName={businessName} />
        )}
      </Box>
    </Paper>
  );
}

export function TemplateAdPreviewGallery({
  template,
  businessName,
}: {
  template: CampaignStarterTemplate;
  businessName?: string;
}) {
  const records = buildPreviewRecords(template, businessName);

  return (
    <Stack spacing={2}>
      <Box>
        <Typography variant="subtitle1" fontWeight={900}>Provider and placement previews</Typography>
        <Typography variant="caption" color="text.secondary">
          Each preview is built from its own ad-group or ad-set definition. Unavailable combinations are identified instead of being shown as another placement.
        </Typography>
      </Box>
      {records.length === 0 ? (
        <Alert severity="info">This template does not include provider-specific ad definitions to preview.</Alert>
      ) : (
        <Box sx={{ display: "grid", gridTemplateColumns: { xs: "1fr", md: "repeat(2, minmax(0, 1fr))" }, gap: 2, alignItems: "start" }}>
          {records.map((record) => <PreviewCard key={record.key} record={record} businessName={businessName} />)}
        </Box>
      )}
      <Alert severity="info" variant="outlined" sx={{ borderRadius: 2.5 }}>
        These are illustrative previews generated from template copy and format requirements. No selected media, connected-account eligibility or live provider rendering is implied.
      </Alert>
    </Stack>
  );
}
