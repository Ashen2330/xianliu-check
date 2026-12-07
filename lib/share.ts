import type { CheckId, CheckStatus, VisibilityHeadline } from "./types";

const ORDER: CheckId[] = ["suggestion", "search", "ghost", "deboost"];

const ICON: Record<CheckStatus, string> = {
  pass: "✅",
  fail: "❌",
  unknown: "❓",
};

const LABEL_ZH: Record<CheckId, string> = {
  suggestion: "搜索建议",
  search: "搜索限制",
  ghost: "回复隐藏",
  deboost: "回复降权",
};

const LABEL_EN: Record<CheckId, string> = {
  suggestion: "suggestions",
  search: "search",
  ghost: "ghost replies",
  deboost: "reply deboost",
};

export type ShareSummary = {
  handle: string;
  headline: VisibilityHeadline;
  failCount: number;
  statuses: Record<CheckId, CheckStatus>;
};

/** Rough X length: CJK and emoji count as 2, everything else as 1. */
export function weightedLength(text: string): number {
  let total = 0;
  for (const char of text) {
    const code = char.codePointAt(0) ?? 0;
    total += isWide(code) ? 2 : 1;
  }
  return total;
}

function isWide(code: number): boolean {
  if (code > 0xffff) return true;
  return (
    (code >= 0x1100 && code <= 0x115f) ||
    (code >= 0x2e80 && code <= 0xa4cf) ||
    (code >= 0xac00 && code <= 0xd7a3) ||
    (code >= 0xf900 && code <= 0xfaff) ||
    (code >= 0xfe10 && code <= 0xfe19) ||
    (code >= 0xfe30 && code <= 0xfe6f) ||
    (code >= 0xff00 && code <= 0xff60) ||
    (code >= 0xffe0 && code <= 0xffe6)
  );
}

function line(statuses: Record<CheckId, CheckStatus>, labels: Record<CheckId, string>): string {
  return ORDER.map((id) => `${ICON[statuses[id]]}${labels[id]}`).join(" ");
}

function headlineZh(summary: ShareSummary): string {
  if (summary.headline === "clear") return "这次没发现限流";
  if (summary.headline === "restricted") return `有 ${summary.failCount} 项未通过`;
  if (summary.headline === "partial") return "没发现明确限流，有项无法判断";
  return "这次无法判断可见度";
}

function headlineEn(summary: ShareSummary): string {
  if (summary.headline === "clear") return "no clear shadowban this time";
  if (summary.headline === "restricted") {
    return summary.failCount === 1 ? "1 check failed" : `${summary.failCount} checks failed`;
  }
  if (summary.headline === "partial") return "no clear ban, some checks unknown";
  return "visibility could not be measured";
}

/** Text for the X share button. The app never posts this itself. */
export function buildShareText(lang: "zh" | "en", summary: ShareSummary, pageUrl: string): string {
  if (lang === "en") {
    return [
      `Checked @${summary.handle}: ${headlineEn(summary)}`,
      line(summary.statuses, LABEL_EN),
      "#shadowban",
      "Scan yours 👇",
      pageUrl,
    ].join("\n");
  }
  return [
    `查了 @${summary.handle}：${headlineZh(summary)}`,
    line(summary.statuses, LABEL_ZH),
    "#限流",
    "你也测一下 👇",
    pageUrl,
  ].join("\n");
}

export function shareIntentUrl(text: string): string {
  return `https://x.com/intent/post?text=${encodeURIComponent(text)}`;
}
