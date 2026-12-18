import { useState } from "react";
import { Alert, Box, Chip, Paper, Stack, Typography } from "@mui/material";
import type {
  CampaignCreativeFormatTemplate,
  CampaignCreativePlacement,
  CampaignStarterTemplate,
  GooglePerformanceMaxAssetGroupTemplate,
} from "./campaign-template-picker.types";

type PreviewKind = "GOOGLE_SEARCH" | "GOOGLE_PMAX_ASSET_GROUP" | "CREATIVE" | "UNSUPPORTED";

interface AdPreviewRecord {
  key: string;
  kind: PreviewKind;
  provider: "googleAds" | "metaAds";
  campaignType: string;
  hierarchyLabel: string;
  adName: string;
  adFormat: string;
  creativeFormats?: CampaignCreativeFormatTemplate[];
  headline: string;
  supportingText: string;
  headlineAssets?: string[];
  descriptionAssets?: string[];
  pmaxAssetGroup?: GooglePerformanceMaxAssetGroupTemplate;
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
    } else if (google.campaignType === "PERFORMANCE_MAX") {
      const assetGroups = safeList(google.assetGroups);
      if (assetGroups.length === 0) {
        records.push(makeUnsupportedRecord({
          key: "google-pmax-empty-asset-groups",
          provider: "googleAds",
          campaignType: google.campaignType,
          hierarchyLabel: "Google Ads campaign",
          adName: "No Asset Groups defined",
          adFormat: "ASSET_GROUP",
          headline: "",
          supportingText: "",
          primaryText: "",
          callToAction: "",
        }, "This Performance Max template has no Asset Groups to preview."));
      } else {
        for (const assetGroup of assetGroups) {
          records.push({
            key: `google-pmax-${assetGroup.id}`,
            kind: "GOOGLE_PMAX_ASSET_GROUP",
            provider: "googleAds",
            campaignType: google.campaignType,
            hierarchyLabel: `Asset Group · ${assetGroup.name}`,
            adName: assetGroup.name,
            adFormat: "ASSET_GROUP",
            headline: personalize(assetGroup.headlines[0], businessName),
            supportingText: personalize(assetGroup.descriptions[0], businessName),
            headlineAssets: assetGroup.headlines.map((value) => personalize(value, businessName)),
            descriptionAssets: assetGroup.descriptions.map((value) => personalize(value, businessName)),
            pmaxAssetGroup: assetGroup,
            primaryText: "",
            callToAction: "",
          });
        }
      }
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
          const headlineAssets = (
            safeList(ad.headlines).length > 0 ? safeList(ad.headlines) : safeList(template.googleHeadlines)
          ).map((value) => personalize(value, businessName)).filter(Boolean);
          const descriptionAssets = (
            safeList(ad.descriptions).length > 0 ? safeList(ad.descriptions) : safeList(template.googleDescriptions)
          ).map((value) => personalize(value, businessName)).filter(Boolean);
          const common = {
            provider: "googleAds" as const,
            campaignType: google.campaignType || template.googleCampaignType,
            hierarchyLabel: `Ad group · ${group.name}`,
            adName: ad.name,
            adFormat: ad.format,
            headline: headlineAssets[0] ?? "",
            supportingText: descriptionAssets[0] ?? "",
            headlineAssets,
            descriptionAssets,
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

          const expectedGooglePlacement =
            google.campaignType === "DISPLAY" ? "GOOGLE_DISPLAY"
              : google.campaignType === "APP" ? "GOOGLE_APP_CAMPAIGN"
                : "GOOGLE_DEMAND_GEN";
          const availableFormats = creativeFormats.filter((format) =>
            safeList(format.placements).includes(expectedGooglePlacement as CampaignCreativePlacement)
            && safeList(format.placementRequirements).some((item) =>
              item.placement === expectedGooglePlacement && safeList(item.aspectRatios).length > 0
            ),
          );
          if (availableFormats.length === 0) {
            records.push(makeUnsupportedRecord({
              ...common,
              key: `google-${group.id}-${ad.id}-unsupported`,
            }, `${label(ad.format)} has no supported ${label(expectedGooglePlacement)} preview definition in this template.`));
            continue;
          }
          records.push({
            ...common,
            key: `google-${group.id}-${ad.id}`,
            kind: "CREATIVE",
            creativeFormats: availableFormats,
          });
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

          const availableFormats = creativeFormats.filter((format) =>
            safeList(format.placements).some((placement) => placement.startsWith("META_"))
            && safeList(format.placementRequirements).some((item) =>
              item.placement.startsWith("META_") && safeList(item.aspectRatios).length > 0
            ),
          );
          if (availableFormats.length === 0) {
            records.push(makeUnsupportedRecord({
              ...common,
              key: `meta-${adSet.id}-${ad.id}-unsupported`,
            }, `${label(ad.format)} has no provider-compatible placement requirements in this template.`));
            continue;
          }
          records.push({
            ...common,
            key: `meta-${adSet.id}-${ad.id}`,
            kind: "CREATIVE",
            creativeFormats: availableFormats,
          });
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

function CreativeMediaSlot({
  format,
  placement,
  headline,
  businessName,
}: {
  format: CampaignCreativeFormatTemplate;
  placement: CampaignCreativePlacement;
  headline: string;
  businessName?: string;
}) {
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
              background: "linear-gradient(145deg, rgba(185,138,61,.18), rgba(232,211,164,.28))",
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

  const aspectRatio = getPlacementAspectRatio(format, placement).replace(":", " / ");
  const mediaKind = format.media.kind;
  const isVertical = placement === "META_STORIES" || placement === "META_REELS";
  return (
    <Box sx={{
      aspectRatio,
      width: "100%",
      maxHeight: isVertical ? 420 : 260,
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
      background: "linear-gradient(145deg, rgba(185,138,61,.18), rgba(232,211,164,.28))",
      color: "text.secondary",
      overflow: "hidden",
      px: 2,
      textAlign: "center",
    }}>
      <Typography variant="overline" fontWeight={900}>{mediaKind} ASSET SLOT</Typography>
      <Typography variant="body2" fontWeight={800}>{personalize(headline, businessName) || "Creative headline"}</Typography>
      <Typography variant="caption">No selected media · {getPlacementAspectRatio(format, placement)}</Typography>
    </Box>
  );
}

function GoogleSearchPreview({ record, businessName }: { record: AdPreviewRecord; businessName?: string }) {
  const headlineAssets = safeList(record.headlineAssets).filter(Boolean);
  const descriptionAssets = safeList(record.descriptionAssets).filter(Boolean);
  const exampleHeadlines = headlineAssets.slice(0, 3);
  const exampleDescriptions = descriptionAssets.slice(0, 2);

  return (
    <Box sx={{ width: "100%", minWidth: 0, overflow: "hidden", border: 1, borderColor: "divider", borderRadius: 2.5, p: { xs: 1.5, sm: 2 }, bgcolor: "background.paper" }}>
      <Typography variant="caption" color="text.secondary" fontWeight={800}>RESPONSIVE SEARCH AD · EXAMPLE COMBINATION</Typography>
      <Typography variant="caption" display="block" sx={{ mt: 1, color: "success.dark", fontWeight: 800 }}>
        Ad · {businessName?.trim() || "[Brand Name]"} · Example result
      </Typography>
      <Typography sx={{ mt: 0.5, color: "primary.main", fontWeight: 700, fontSize: 17, lineHeight: 1.35 }}>
        {exampleHeadlines.join(" · ") || record.headline || "Search ad headline"}
      </Typography>
      <Typography variant="body2" color="text.secondary" sx={{ mt: 0.75, lineHeight: 1.6 }}>
        {exampleDescriptions.join(" ") || record.supportingText || "Search ad description"}
      </Typography>
      <Box sx={{ mt: 1.75 }}>
        <Typography variant="caption" color="text.secondary" fontWeight={800}>HEADLINE ASSETS ({headlineAssets.length})</Typography>
        <Stack direction="row" useFlexGap flexWrap="wrap" spacing={0.75} sx={{ mt: 0.75, minWidth: 0, "& .MuiChip-root": { maxWidth: "100%", height: "auto" }, "& .MuiChip-label": { display: "block", whiteSpace: "normal", overflowWrap: "anywhere", py: 0.65, lineHeight: 1.4 } }}>
          {headlineAssets.map((headline, index) => (
            <Chip key={`headline-${index}`} size="small" variant="outlined" label={headline} />
          ))}
        </Stack>
      </Box>
      <Box sx={{ mt: 1.5 }}>
        <Typography variant="caption" color="text.secondary" fontWeight={800}>DESCRIPTION ASSETS ({descriptionAssets.length})</Typography>
        <Stack spacing={0.5} sx={{ mt: 0.75 }}>
          {descriptionAssets.map((description, index) => (
            <Typography key={`description-${index}`} variant="caption" color="text.secondary">
              {description}
            </Typography>
          ))}
        </Stack>
      </Box>
      <Typography variant="caption" color="text.secondary" display="block" sx={{ mt: 1.5 }}>
        Google can combine these assets in different ways. Final URL and extensions are configured in the campaign builder.
      </Typography>
    </Box>
  );
}

function GooglePerformanceMaxPreview({
  assetGroup,
  businessName,
}: {
  assetGroup: GooglePerformanceMaxAssetGroupTemplate;
  businessName?: string;
}) {
  return (
    <Stack spacing={1.5}>
      <Alert severity="info" variant="outlined">
        Performance Max uses an Asset Group. Google selects eligible inventory automatically; placement selection is not configured here.
      </Alert>
      <Box>
        <Typography variant="caption" color="text.secondary" fontWeight={800}>HEADLINE ASSETS ({assetGroup.headlines.length})</Typography>
        <Stack direction="row" useFlexGap flexWrap="wrap" spacing={0.75} sx={{ mt: 0.75, minWidth: 0, "& .MuiChip-root": { maxWidth: "100%", height: "auto" }, "& .MuiChip-label": { display: "block", whiteSpace: "normal", overflowWrap: "anywhere", py: 0.65, lineHeight: 1.4 } }}>
          {assetGroup.headlines.map((value, index) => (
            <Chip key={`pmax-headline-${index}`} size="small" variant="outlined" label={personalize(value, businessName)} />
          ))}
        </Stack>
      </Box>
      <Box>
        <Typography variant="caption" color="text.secondary" fontWeight={800}>LONG HEADLINES</Typography>
        <Stack spacing={0.5} sx={{ mt: 0.75 }}>
          {assetGroup.longHeadlines.map((value, index) => (
            <Typography key={`pmax-long-headline-${index}`} variant="body2">{personalize(value, businessName)}</Typography>
          ))}
        </Stack>
      </Box>
      <Box>
        <Typography variant="caption" color="text.secondary" fontWeight={800}>DESCRIPTION ASSETS ({assetGroup.descriptions.length})</Typography>
        <Stack spacing={0.5} sx={{ mt: 0.75 }}>
          {assetGroup.descriptions.map((value, index) => (
            <Typography key={`pmax-description-${index}`} variant="body2" color="text.secondary">{personalize(value, businessName)}</Typography>
          ))}
        </Stack>
      </Box>
      <Box>
        <Typography variant="caption" color="text.secondary" fontWeight={800}>ASSET GROUP MEDIA REQUIREMENTS</Typography>
        <Box sx={{ display: "grid", gridTemplateColumns: { xs: "1fr 1fr", sm: "repeat(4, minmax(0, 1fr))" }, gap: 1, mt: 0.75 }}>
          {assetGroup.mediaRequirements.map((requirement) => (
            <Box key={requirement.kind} sx={{ p: 1, border: 1, borderColor: "divider", borderRadius: 2, bgcolor: "action.hover" }}>
              <Typography variant="caption" fontWeight={850} display="block">{label(requirement.kind)}</Typography>
              <Typography variant="caption" color="text.secondary" display="block">{requirement.aspectRatio}</Typography>
              <Typography variant="caption" color="text.secondary" display="block">
                {requirement.minAssets > 0 ? `Minimum ${requirement.minAssets}` : "Optional"}
              </Typography>
            </Box>
          ))}
        </Box>
        <Typography variant="caption" color="text.secondary" display="block" sx={{ mt: 0.75 }}>
          Media shown here is a requirement placeholder. Choose approved images and logos in the campaign builder.
        </Typography>
      </Box>
      <Typography variant="caption" color="text.secondary">
        Business name · {personalize(assetGroup.businessName, businessName)} · {assetGroup.searchThemes.length} search themes supplied
      </Typography>
    </Stack>
  );
}

function PlacementPreview({
  record,
  format,
  placement,
  businessName,
}: {
  record: AdPreviewRecord;
  format: CampaignCreativeFormatTemplate;
  placement: CampaignCreativePlacement;
  businessName?: string;
}) {
  const isMeta = record.provider === "metaAds";
  const isVertical = placement === "META_STORIES" || placement === "META_REELS";
  const isAssetInput = format.deliveryModel === "ASSET_INPUT";
  const placementRatio = getPlacementAspectRatio(format, placement);

  return (
    <Paper variant="outlined" sx={{ borderRadius: 2.5, p: 1.5, bgcolor: "background.paper" }}>
      <Stack direction="row" alignItems="center" justifyContent="space-between" spacing={1} sx={{ mb: 1.25 }}>
        <Typography variant="caption" fontWeight={900}>{label(placement)}</Typography>
        <Chip size="small" variant="outlined" label={isAssetInput ? "Asset input" : label(format.format)} />
      </Stack>
      {isMeta && (
        <Box sx={{ mb: 1.25 }}>
          <Typography variant="body2" fontWeight={850}>{businessName?.trim() || "[Brand Name]"}</Typography>
          <Typography variant="caption" color="text.secondary">Sponsored · {label(placement)}</Typography>
          {record.primaryText && <Typography variant="body2" sx={{ mt: 1, lineHeight: 1.55 }}>{record.primaryText}</Typography>}
        </Box>
      )}
      <Box sx={{ maxWidth: isVertical ? 245 : "100%", mx: "auto" }}>
        <CreativeMediaSlot format={format} placement={placement} headline={record.headline} businessName={businessName} />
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
  const formats = safeList(record.creativeFormats);
  const defaultFormat = formats.find((format) => format.format === record.adFormat)
    ?? formats.find((format) => format.format === "SINGLE_IMAGE")
    ?? formats[0];
  const [selectedFormatId, setSelectedFormatId] = useState(defaultFormat?.id ?? "");
  const selectedFormat = formats.find((format) => format.id === selectedFormatId) ?? defaultFormat;
  const placements = selectedFormat
    ? safeList(selectedFormat.placements).filter((placement) =>
        selectedFormat.placementRequirements.some((requirement) => requirement.placement === placement),
      )
    : [];
  const [selectedPlacement, setSelectedPlacement] = useState<CampaignCreativePlacement | "">(placements[0] ?? "");
  const activePlacement = placements.includes(selectedPlacement as CampaignCreativePlacement)
    ? selectedPlacement as CampaignCreativePlacement
    : placements[0];

  return (
    <Paper variant="outlined" sx={{ borderRadius: 3, p: 2, minWidth: 0, width: "100%", overflow: "hidden", bgcolor: "background.paper" }}>
      <Stack direction="row" alignItems="flex-start" justifyContent="space-between" spacing={1} useFlexGap flexWrap="wrap" sx={{ minWidth: 0, "& .MuiChip-root": { maxWidth: "100%", height: "auto" }, "& .MuiChip-label": { whiteSpace: "normal", overflowWrap: "anywhere" } }}>
        <Box sx={{ minWidth: 0 }}>
          <Typography variant="overline" color="text.secondary" fontWeight={900}>{providerLabel} · {label(record.campaignType)}</Typography>
          <Typography variant="subtitle2" fontWeight={900} sx={{ mt: 0.25 }}>{record.adName}</Typography>
          <Typography variant="caption" color="text.secondary">{record.hierarchyLabel}</Typography>
          {record.kind === "CREATIVE" && <Typography variant="caption" color="text.secondary" display="block">Provider ad type · {label(record.adFormat)}</Typography>}
        </Box>
        <Chip
          size="small"
          color={record.kind === "UNSUPPORTED" ? "warning" : "default"}
          variant="outlined"
          label={record.kind === "UNSUPPORTED" ? "Not previewable" : record.kind === "GOOGLE_SEARCH" ? label(record.adFormat) : record.kind === "GOOGLE_PMAX_ASSET_GROUP" ? "Asset Group" : label(selectedFormat?.format ?? record.adFormat)}
        />
      </Stack>

      <Box sx={{ mt: 1.5 }}>
        {record.kind === "UNSUPPORTED" ? (
          <Alert severity="warning" variant="outlined">{record.unsupportedReason}</Alert>
        ) : record.kind === "GOOGLE_SEARCH" ? (
          <GoogleSearchPreview record={record} businessName={businessName} />
        ) : record.kind === "GOOGLE_PMAX_ASSET_GROUP" && record.pmaxAssetGroup ? (
          <GooglePerformanceMaxPreview assetGroup={record.pmaxAssetGroup} businessName={businessName} />
        ) : selectedFormat && activePlacement ? (
          <Stack spacing={1.5}>
            <Box>
              <Typography variant="caption" color="text.secondary" fontWeight={800}>PREVIEW FORMAT</Typography>
              <Stack direction="row" useFlexGap flexWrap="wrap" spacing={0.75} sx={{ mt: 0.75 }}>
                {formats.map((format) => (
                  <Chip
                    key={format.id}
                    size="small"
                    clickable
                    color={format.id === selectedFormat.id ? "primary" : "default"}
                    variant={format.id === selectedFormat.id ? "filled" : "outlined"}
                    label={label(format.format)}
                    onClick={() => {
                      setSelectedFormatId(format.id);
                      const nextPlacement = format.placements.find((placement) =>
                        format.placementRequirements.some((requirement) => requirement.placement === placement),
                      );
                      if (nextPlacement) setSelectedPlacement(nextPlacement);
                    }}
                  />
                ))}
              </Stack>
              <Typography variant="caption" color="text.secondary" display="block" sx={{ mt: 0.5 }}>
                Other formats are supported alternatives for this ad, not additional ads in the template.
              </Typography>
            </Box>
            <Box>
              <Typography variant="caption" color="text.secondary" fontWeight={800}>PLACEMENT</Typography>
              <Stack direction="row" useFlexGap flexWrap="wrap" spacing={0.75} sx={{ mt: 0.75 }}>
                {placements.map((placement) => (
                  <Chip
                    key={placement}
                    size="small"
                    clickable
                    color={placement === activePlacement ? "primary" : "default"}
                    variant={placement === activePlacement ? "filled" : "outlined"}
                    label={label(placement)}
                    onClick={() => setSelectedPlacement(placement)}
                  />
                ))}
              </Stack>
            </Box>
            <PlacementPreview
              record={record}
              format={selectedFormat}
              placement={activePlacement}
              businessName={businessName}
            />
          </Stack>
        ) : (
          <Alert severity="warning" variant="outlined">No valid placement preview is declared for this creative format.</Alert>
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
        <Box sx={{ display: "grid", gridTemplateColumns: { xs: "minmax(0, 1fr)", md: "repeat(auto-fit, minmax(min(100%, 520px), 1fr))" }, gap: 2, alignItems: "start", minWidth: 0, width: "100%", overflow: "hidden" }}>
          {records.map((record) => <PreviewCard key={record.key} record={record} businessName={businessName} />)}
        </Box>
      )}
      <Alert severity="info" variant="outlined" sx={{ borderRadius: 2.5 }}>
        These are illustrative previews generated from template copy and format requirements. No selected media, connected-account eligibility or live provider rendering is implied.
      </Alert>
    </Stack>
  );
}
