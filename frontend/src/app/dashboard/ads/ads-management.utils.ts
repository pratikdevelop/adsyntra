export type AdsProvider = "googleAds" | "metaAds";
export type AdsRecordKind = "STANDARD_AD" | "PMAX_ASSET";
export type AdsProviderFilter = "ALL" | AdsProvider;

export interface AdsFilterRecord {
  provider: AdsProvider;
  recordKind: AdsRecordKind;
  id: string;
  name: string;
  status: string;
  primaryStatus?: string;
  campaign: string;
  hierarchy?: string;
  type: string;
  text: string[];
  assetGroupName?: string;
  assetFieldType?: string;
  videoId?: string;
}

export interface AdsRecordFilters {
  provider: AdsProviderFilter;
  status: string;
  campaign: string;
  hierarchy?: string;
  type: string;
  search: string;
}

export interface AdsFilterCallbacks<TRecord> {
  diagnosticsForRecord?: (record: TRecord) => string[];
  recordNeedsAttention?: (record: TRecord) => boolean;
  providerStatus?: (record: TRecord) => string;
}

const attentionPattern = /NOT_ELIGIBLE|DISAPPROVED|LIMITED|PENDING_REVIEW|WITH_ISSUES|IN_PROCESS|FAILED|BLOCKED/;

export function appendUniqueAdRecords<TRecord extends Pick<AdsFilterRecord, "provider" | "recordKind" | "id">>(
  existing: TRecord[],
  incoming: TRecord[],
): TRecord[] {
  const seen = new Set(existing.map((record) => `${record.provider}:${record.recordKind}:${record.id}`));
  const appended: TRecord[] = [];
  for (const record of incoming) {
    const key = `${record.provider}:${record.recordKind}:${record.id}`;
    if (seen.has(key)) continue;
    seen.add(key);
    appended.push(record);
  }
  return [...existing, ...appended];
}

export function filterAdRecords<TRecord extends AdsFilterRecord>(
  records: TRecord[],
  filters: AdsRecordFilters,
  callbacks: AdsFilterCallbacks<TRecord> = {},
): TRecord[] {
  const query = filters.search.trim().toLowerCase();
  return records.filter((record) => {
    const providerStatus = callbacks.providerStatus?.(record) ?? "";
    const statusText = `${record.status} ${record.primaryStatus ?? ""} ${providerStatus}`.toUpperCase();
    const diagnostics = callbacks.diagnosticsForRecord?.(record) ?? [];
    const needsAttention = callbacks.recordNeedsAttention?.(record)
      ?? (diagnostics.length > 0 || attentionPattern.test(statusText));
    const statusMatches = filters.status === "ALL"
      ? true
      : filters.status === "WITH_ISSUES"
        ? needsAttention
        : record.status.toUpperCase() === filters.status ||
          (record.primaryStatus ?? "").toUpperCase() === filters.status ||
          providerStatus.toUpperCase() === filters.status;
    const searchable = [
      record.name, record.campaign, record.hierarchy ?? "", record.type, record.assetGroupName ?? "",
      record.assetFieldType ?? "", record.videoId ?? "", record.text.join(" "),
      diagnostics.join(" "), statusText, record.id,
    ].join(" ").toLowerCase();
    return (filters.provider === "ALL" || record.provider === filters.provider) &&
      statusMatches &&
      (filters.campaign === "ALL" || record.campaign === filters.campaign) &&
      (!filters.hierarchy || filters.hierarchy === "ALL" || record.hierarchy === filters.hierarchy) &&
      (filters.type === "ALL" || record.type === filters.type) &&
      searchable.includes(query);
  });
}

export function nextAdProviderStatus(
  provider: AdsProvider,
  currentStatus: string,
): "ENABLED" | "ACTIVE" | "PAUSED" | null {
  const normalized = currentStatus.trim().toUpperCase();
  if (normalized === "REMOVED") return null;
  if (normalized === "PAUSED") return provider === "googleAds" ? "ENABLED" : "ACTIVE";
  return "PAUSED";
}

export function serializeAdsCsv(headers: string[], rows: unknown[][]): string {
  const quote = (value: unknown): string => `"${String(value ?? "").replace(/"/g, '""')}"`;
  return [headers, ...rows].map((row) => row.map(quote).join(",")).join("\r\n");
}
