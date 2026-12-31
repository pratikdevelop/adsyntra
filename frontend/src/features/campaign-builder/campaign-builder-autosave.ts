export interface CampaignBuilderControlSnapshot { key: string; tag: "INPUT" | "TEXTAREA" | "SELECT"; type: string; value: string; checked?: boolean; }
export interface CampaignBuilderAutosaveSnapshot { version: 1; step: number; furthestStep: number; savedAt: number; controls: CampaignBuilderControlSnapshot[]; }
export function createCampaignBuilderAutosaveKey(draftId: string): string { return "adsyntra:campaign-builder:autosave:v1:" + encodeURIComponent(draftId.trim()); }
export function isCampaignBuilderAutosaveSnapshot(value: unknown): value is CampaignBuilderAutosaveSnapshot {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const item = value as Record<string, unknown>;
  return item.version === 1 && typeof item.step === "number" && Number.isInteger(item.step) && item.step >= 1 && item.step <= 5 &&
    typeof item.furthestStep === "number" && Number.isInteger(item.furthestStep) && item.furthestStep >= item.step && item.furthestStep <= 5 &&
    Array.isArray(item.controls) && item.controls.every((control) => Boolean(control) && typeof control === "object" &&
      typeof (control as Record<string, unknown>).key === "string" &&
      ["INPUT", "TEXTAREA", "SELECT"].includes(String((control as Record<string, unknown>).tag)) &&
      typeof (control as Record<string, unknown>).value === "string");
}
export function captureCampaignBuilderControls(root: ParentNode): CampaignBuilderControlSnapshot[] {
  return Array.from(root.querySelectorAll<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>("input, textarea, select"))
    .flatMap((element, index) => {
      if (element instanceof HTMLInputElement && ["password", "file", "submit", "button", "reset"].includes(element.type)) return [];
      if (element.closest("[data-autosave-ignore='true']")) return [];
      const key = element.id ? "id:" + element.id : element.getAttribute("name") ? "name:" + element.getAttribute("name") : "index:" + index;
      const item: CampaignBuilderControlSnapshot = { key, tag: element.tagName as CampaignBuilderControlSnapshot["tag"], type: element instanceof HTMLInputElement ? element.type : "", value: element.value };
      if (element instanceof HTMLInputElement && ["checkbox", "radio"].includes(element.type)) item.checked = element.checked;
      return [item];
    });
}
export function restoreCampaignBuilderControls(root: ParentNode, controls: CampaignBuilderControlSnapshot[]): number {
  const elements = Array.from(root.querySelectorAll<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>("input, textarea, select"));
  let restored = 0;
  controls.forEach((snapshot) => {
    const index = snapshot.key.startsWith("index:") ? Number(snapshot.key.slice(6)) : -1;
    const element = snapshot.key.startsWith("id:") ? elements.find((candidate) => candidate.id === snapshot.key.slice(3))
      : snapshot.key.startsWith("name:") ? elements.find((candidate) => candidate.getAttribute("name") === snapshot.key.slice(5))
      : Number.isInteger(index) ? elements[index] : undefined;
    if (!element || element.tagName !== snapshot.tag) return;
    if (element instanceof HTMLInputElement && ["checkbox", "radio"].includes(element.type)) {
      element.checked = Boolean(snapshot.checked);
      element.dispatchEvent(new Event("change", { bubbles: true }));
    } else {
      const prototype = element instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : element instanceof HTMLSelectElement ? HTMLSelectElement.prototype : HTMLInputElement.prototype;
      Object.getOwnPropertyDescriptor(prototype, "value")?.set?.call(element, snapshot.value);
      element.dispatchEvent(new Event(element instanceof HTMLSelectElement ? "change" : "input", { bubbles: true }));
      element.dispatchEvent(new Event("change", { bubbles: true }));
    }
    restored += 1;
  });
  return restored;
}
