export type MetaAttributionResolutionStatus =
  | "resolved"
  | "missing"
  | "mixed"
  | "skan"
  | "not_applicable"
  | "inconsistent"
  | "unknown";

export interface MetaAttributionResolution {
  setting: string | null;
  status: MetaAttributionResolutionStatus;
}

/**
 * Resolve the attribution setting returned by Meta Insights when
 * use_unified_attribution_setting=true. A campaign-level "mixed" value means
 * its ad sets do not share one attribution setting and is not comparable as a
 * single campaign attribution window.
 */
export function resolveMetaAttributionSetting(
  rows: readonly Record<string, unknown>[],
): MetaAttributionResolution {
  if (rows.length === 0) return { setting: null, status: "missing" };

  const values: string[] = [];
  for (const row of rows) {
    const raw = row.attribution_setting;
    if (typeof raw !== "string" || !raw.trim()) {
      return { setting: null, status: "missing" };
    }
    values.push(raw.trim().toLowerCase());
  }

  const unique = [...new Set(values)];
  if (unique.length !== 1) return { setting: null, status: "inconsistent" };

  const setting = unique[0]!;
  if (setting === "mixed") return { setting: null, status: "mixed" };
  if (setting === "na") return { setting: null, status: "not_applicable" };
  if (setting === "skan" || setting.split(",").some((part) => part.trim().startsWith("skan_"))) {
    return { setting: null, status: "skan" };
  }
  if (setting === "unknown" || setting === "unspecified") {
    return { setting: null, status: "unknown" };
  }

  // Accept only documented Meta attribution-window tokens. A non-empty but
  // unexpected provider value must not be promoted to a verified setting.
  const validWindow = /^(?:(?:1|7|28)d_(?:click|view|sequenced)|1d_ev|dda|default)$/;
  const tokens = setting.split(",").map((part) => part.trim());
  if (tokens.some((token) => !validWindow.test(token))) {
    return { setting: null, status: "unknown" };
  }
  return { setting: tokens.join(","), status: "resolved" };
}

/**
 * Detail-level reports may only share the campaign attribution context when
 * each returned row exposes the same concrete setting. Empty detail reports
 * add no contradictory evidence, but missing or conflicting fields fail closed.
 */
export function metaAttributionRowsMatchSetting(
  rows: readonly Record<string, unknown>[],
  expectedSetting: string | null,
): boolean {
  if (rows.length === 0) return true;
  if (!expectedSetting) return false;
  const resolution = resolveMetaAttributionSetting(rows);
  return resolution.status === "resolved"
    && resolution.setting === expectedSetting.trim().toLowerCase();
}
