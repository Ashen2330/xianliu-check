import { headers } from "next/headers";
import { LANG_HEADER, type Lang } from "./locale";

export async function currentLang(): Promise<Lang> {
  const headerList = await headers();
  return headerList.get(LANG_HEADER) === "zh" ? "zh" : "en";
}

export async function currentOrigin(): Promise<string> {
  const headerList = await headers();
  const host = headerList.get("x-forwarded-host") ?? headerList.get("host");
  if (!host) return "";
  const forwarded = headerList.get("x-forwarded-proto");
  const proto = forwarded ?? (host.startsWith("localhost") || host.startsWith("127.") ? "http" : "https");
  return `${proto}://${host}`;
}
