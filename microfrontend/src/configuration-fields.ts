import type { ConfigField } from "./types.js";

export type Draft = Record<string, string | boolean | undefined>;

export function toDraft(
  config: Record<string, unknown>,
  fields: readonly ConfigField[],
): Draft {
  const draft: Draft = {};

  for (const { key, type } of fields) {
    const value = config[key];

    if (value === undefined || value === null) continue;

    if (type === "boolean") draft[key] = value === true || value === "true";
    else draft[key] = typeof value === "object" ? toJson(value) : String(value);
  }

  return draft;
}

/** Starts from the saved config so keys the manifest does not declare survive. */
export function fromDraft(
  draft: Draft,
  fields: readonly ConfigField[],
  original: Record<string, unknown>,
): Record<string, unknown> {
  const config: Record<string, unknown> = { ...original };

  for (const { key, type } of fields) {
    const value = draft[key];

    if (typeof value === "boolean") {
      config[key] = value;
      continue;
    }

    const text = value?.trim() ?? "";

    if (!text) {
      delete config[key];
    } else if (type === "number") {
      const number = Number(text);

      if (!Number.isFinite(number)) throw new Error(`Inserisci un numero per ${humanize(key)}`);

      config[key] = number;
    } else if (original[key] !== null && typeof original[key] === "object") {
      try {
        config[key] = JSON.parse(text);
      } catch {
        throw new Error(`Inserisci JSON valido per ${humanize(key)}`);
      }
    } else {
      config[key] = value;
    }
  }

  return config;
}

export function parseJson(text: string): Record<string, unknown> {
  let value: unknown;

  try {
    value = JSON.parse(text);
  } catch (reason) {
    throw new Error(reason instanceof Error ? reason.message : "JSON non valido");
  }

  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new Error("La configurazione deve essere un oggetto JSON");
  }

  return value as Record<string, unknown>;
}

export function toJson(value: unknown): string {
  return JSON.stringify(value, null, 2);
}

const ACRONYMS = new Set(["ai", "api", "cli", "crm", "html", "http", "https", "id", "ip", "json", "mcp", "sql", "ssh", "tls", "tv", "url", "usd", "utc"]);
const NAMES = new Map([["openai", "OpenAI"], ["ids", "ID"], ["ms", "(ms)"]]);

/** `maxOutputBytes` reads "Max output bytes", `apiKey` "API key". */
export function humanize(value: string): string {
  const words = value
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .split(/[._\s-]+/)
    .filter(Boolean)
    .map(readable);
  const text = words.join(" ");

  return text.charAt(0).toUpperCase() + text.slice(1);
}

function readable(word: string): string {
  const plain = word.toLowerCase();

  return NAMES.get(plain) ?? (ACRONYMS.has(plain) ? plain.toUpperCase() : plain);
}
