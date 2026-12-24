export function appendConfirmedMetaLocations(
  params: URLSearchParams,
  prefix: string,
  value: unknown,
): void {
  if (!Array.isArray(value)) return;
  const grouped: Record<"country" | "region" | "city" | "zip", string[]> = {
    country: [],
    region: [],
    city: [],
    zip: [],
  };
  for (const item of value) {
    if (typeof item !== "string") continue;
    const match = /^(country|region|city|zip):(.{1,100})$/.exec(item.trim());
    if (!match) continue;
    const type = match[1] as keyof typeof grouped;
    const key = match[2];
    if (type === "country" && !/^[A-Za-z]{2}$/.test(key)) continue;
    if ((type === "region" || type === "city") && !/^\d+$/.test(key)) continue;
    if (type === "zip" && !/^[A-Za-z0-9:_-]+$/.test(key)) continue;
    grouped[type].push(type === "country" ? key.toUpperCase() : key);
  }
  for (const [type, keys] of Object.entries(grouped) as Array<[keyof typeof grouped, string[]]>) {
    if (!keys.length) continue;
    params.set(
      `${prefix}${type[0]?.toUpperCase()}${type.slice(1)}`,
      [...new Set(keys)].join("\n"),
    );
  }
}
