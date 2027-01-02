export interface CampaignBuilderControlSnapshot {
  key: string;
  tag: "INPUT" | "TEXTAREA" | "SELECT";
  type: string;
  value: string;
  checked?: boolean;
}

export interface CampaignBuilderAutosaveSnapshot {
  version: 1 | 2;
  step: number;
  furthestStep: number;
  savedAt: number;
  controls?: CampaignBuilderControlSnapshot[];
  controlsByStep?: Record<string, CampaignBuilderControlSnapshot[]>;
}

export function createCampaignBuilderAutosaveKey(draftId: string): string {
  return "adsyntra:campaign-builder:autosave:v1:" + encodeURIComponent(draftId.trim());
}

export function createCampaignBuilderDraftPersistenceKey(draftId: string): string {
  return "adsyntra:campaign-builder:draft-state:v1:" + encodeURIComponent(draftId.trim());
}

function isControlSnapshot(value: unknown): value is CampaignBuilderControlSnapshot {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const item = value as Record<string, unknown>;
  return typeof item.key === "string"
    && ["INPUT", "TEXTAREA", "SELECT"].includes(String(item.tag))
    && typeof item.type === "string"
    && typeof item.value === "string"
    && (item.checked === undefined || typeof item.checked === "boolean");
}

export function isCampaignBuilderAutosaveSnapshot(
  value: unknown,
): value is CampaignBuilderAutosaveSnapshot {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const item = value as Record<string, unknown>;
  const validStep = typeof item.step === "number"
    && Number.isInteger(item.step)
    && item.step >= 1
    && item.step <= 5;
  const validFurthestStep = typeof item.furthestStep === "number"
    && Number.isInteger(item.furthestStep)
    && item.furthestStep >= Number(item.step)
    && item.furthestStep <= 5;
  if (!validStep || !validFurthestStep || typeof item.savedAt !== "number") return false;

  if (item.version === 1) {
    return Array.isArray(item.controls) && item.controls.every(isControlSnapshot);
  }

  if (item.version !== 2 || !item.controlsByStep || typeof item.controlsByStep !== "object" || Array.isArray(item.controlsByStep)) {
    return false;
  }

  return Object.entries(item.controlsByStep as Record<string, unknown>).every(([step, controls]) =>
    ["1", "2", "3", "4", "5"].includes(step)
    && Array.isArray(controls)
    && controls.every(isControlSnapshot),
  );
}

function controlKey(
  element: HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement,
  index: number,
  occurrences: Map<string, number>,
): string {
  if (element.id) return "id:" + element.id;
  const name = element.getAttribute("name");
  if (name) {
    const occurrence = occurrences.get("name:" + name) ?? 0;
    occurrences.set("name:" + name, occurrence + 1);
    return "name:" + name + ":" + occurrence;
  }

  const fieldKey = element.closest<HTMLElement>("[data-campaign-field-key]")?.dataset.campaignFieldKey;
  const explicitKey = element.dataset.campaignAutosaveKey;
  const accessibleLabel = element.getAttribute("aria-label")
    || element.labels?.[0]?.textContent
    || element.closest("label")?.textContent
    || "";

  const identity = explicitKey
    ? "explicit:" + explicitKey
    : fieldKey
      ? "field:" + fieldKey + ":" + element.tagName + ":" + (element instanceof HTMLInputElement ? element.type : "")
      : accessibleLabel.trim().replace(/\\s+/g, " ").toLowerCase()
        ? "label:" + accessibleLabel.trim().replace(/\\s+/g, " ").toLowerCase()
        : "";

  if (!identity) return "index:" + index;
  const occurrence = occurrences.get(identity) ?? 0;
  occurrences.set(identity, occurrence + 1);
  return identity + ":" + occurrence;
}

function getControlEntries(root: ParentNode) {
  const elements = Array.from(root.querySelectorAll<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>("input, textarea, select"));
  const occurrences = new Map<string, number>();
  return elements.map((element, index) => ({
    element,
    key: controlKey(element, index, occurrences),
    index,
  }));
}

export function captureCampaignBuilderControls(root: ParentNode): CampaignBuilderControlSnapshot[] {
  return getControlEntries(root).flatMap(({ element, key }) => {
    if (element instanceof HTMLInputElement && ["password", "file", "submit", "button", "reset"].includes(element.type)) return [];
    if (element.closest("[data-autosave-ignore='true']")) return [];
    const item: CampaignBuilderControlSnapshot = {
      key,
      tag: element.tagName as CampaignBuilderControlSnapshot["tag"],
      type: element instanceof HTMLInputElement ? element.type : "",
      value: element.value,
    };
    if (element instanceof HTMLInputElement && ["checkbox", "radio"].includes(element.type)) {
      item.checked = element.checked;
    }
    return [item];
  });
}

export function restoreCampaignBuilderControls(
  root: ParentNode,
  controls: CampaignBuilderControlSnapshot[],
): number {
  const entries = getControlEntries(root);
  const byKey = new Map(entries.map((entry) => [entry.key, entry.element]));
  let restored = 0;

  controls.forEach((snapshot) => {
    const index = snapshot.key.startsWith("index:") ? Number(snapshot.key.slice(6)) : -1;
    const element = byKey.get(snapshot.key)
      ?? (Number.isInteger(index) ? entries.find((entry) => entry.index === index)?.element : undefined);
    if (!element || element.tagName !== snapshot.tag) return;

    if (element instanceof HTMLInputElement && ["checkbox", "radio"].includes(element.type)) {
      element.checked = Boolean(snapshot.checked);
      element.dispatchEvent(new Event("change", { bubbles: true }));
    } else {
      const prototype = element instanceof HTMLTextAreaElement
        ? HTMLTextAreaElement.prototype
        : element instanceof HTMLSelectElement
          ? HTMLSelectElement.prototype
          : HTMLInputElement.prototype;
      Object.getOwnPropertyDescriptor(prototype, "value")?.set?.call(element, snapshot.value);
      element.dispatchEvent(new Event(element instanceof HTMLSelectElement ? "change" : "input", { bubbles: true }));
      element.dispatchEvent(new Event("change", { bubbles: true }));
    }
    restored += 1;
  });

  return restored;
}

export function getCampaignBuilderStepControls(
  snapshot: CampaignBuilderAutosaveSnapshot,
  step: number,
): CampaignBuilderControlSnapshot[] {
  if (snapshot.version === 1) {
    return snapshot.step === step ? snapshot.controls ?? [] : [];
  }
  return snapshot.controlsByStep?.[String(step)] ?? [];
}
