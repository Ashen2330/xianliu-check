export type Lang = "en" | "zh";

export const LANG_COOKIE = "xianliu_lang";
export const LANG_HEADER = "x-xianliu-lang";

export function parseLang(value: string | null | undefined): Lang | null {
  const normalized = value?.toLowerCase();
  if (normalized === "en" || normalized === "zh") return normalized;
  return null;
}

/** The URL wins, then the saved choice, then English. */
export function resolveLang(
  urlLang: string | null | undefined,
  savedLang: string | null | undefined,
): Lang {
  return parseLang(urlLang) ?? parseLang(savedLang) ?? "en";
}

export function resultPath(handle: string, lang: Lang): string {
  return `/r/${encodeURIComponent(handle)}?lang=${lang}`;
}

export function resultUrl(origin: string, handle: string, lang: Lang): string {
  const base = origin.replace(/\/$/, "");
  return `${base}${resultPath(handle, lang)}`;
}

export function htmlLang(lang: Lang): "en" | "zh-CN" {
  return lang === "zh" ? "zh-CN" : "en";
}
