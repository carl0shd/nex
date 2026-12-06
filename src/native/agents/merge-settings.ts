export type SettingsObject = Record<string, unknown>;

const isObject = (value: unknown): value is SettingsObject =>
  typeof value === "object" && value !== null && !Array.isArray(value);

export function uniqueList<T>(items: readonly T[]): T[] {
  const seen = new Set<string>();
  return items.filter((item) => {
    const key = typeof item === "string" ? `s:${item}` : `j:${JSON.stringify(item)}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

export function mergeSettings(base: SettingsObject, over: SettingsObject): SettingsObject {
  const merged: SettingsObject = { ...base };
  for (const [key, value] of Object.entries(over)) {
    const current = merged[key];
    if (isObject(current) && isObject(value)) merged[key] = mergeSettings(current, value);
    else if (Array.isArray(current) && Array.isArray(value)) {
      merged[key] = uniqueList([...current, ...value]);
    } else merged[key] = value;
  }
  return merged;
}

export function stableJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stableJson).join(",")}]`;
  if (isObject(value)) {
    const entries = Object.keys(value)
      .filter((key) => value[key] !== undefined)
      .toSorted()
      .map((key) => `${JSON.stringify(key)}:${stableJson(value[key])}`);
    return `{${entries.join(",")}}`;
  }
  return JSON.stringify(value) ?? "null";
}
