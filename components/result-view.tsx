"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { formatCount, formatPercent, formatRatio, formatUtc } from "@/lib/format";
import { HISTORY_KEY, parseHistory, remember, serializeHistory } from "@/lib/history";
import { ageLabel, countsLine, evidenceCopy, fill, tipCopy, verifiedLabel } from "@/lib/i18n";
import { LANG_COOKIE, resultPath, resultUrl, type Lang } from "@/lib/locale";
import { buildShareText, shareIntentUrl, type ShareSummary } from "@/lib/share";
import type { CheckId, CheckResult, CheckStatus } from "@/lib/types";
import { useI18n } from "./language";

export function InvalidView({ raw }: { raw: string }) {
  const { lang, t } = useI18n();
  return (
    <article className="card">
      <h1 className="page-title">{t.invalidTitle}</h1>
      <p>{t.invalidBody}</p>
      <p className="muted">{raw.slice(0, 80)}</p>
      <Link className="secondary" href={`/?lang=${lang}`}>
        {t.backHome}
      </Link>
    </article>
  );
}

const CHECKS: CheckId[] = ["suggestion", "search", "ghost", "deboost"];
const RING = 2 * Math.PI * 52;

function ImproveDialog({ onClose }: { onClose: () => void }) {
  const { t } = useI18n();
  const ref = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    dialog.showModal();
    const onCancel = (event: Event) => {
      event.preventDefault();
      onClose();
    };
    dialog.addEventListener("cancel", onCancel);
    return () => {
      dialog.removeEventListener("cancel", onCancel);
      if (dialog.open) dialog.close();
    };
  }, [onClose]);

  return (
    <dialog
      ref={ref}
      className="soon-dialog"
      aria-labelledby="improve-title"
      onClick={(event) => {
        if (event.target === ref.current) onClose();
      }}
    >
      <div className="card soon-card">
        <h2 id="improve-title">{t.improveScore}</h2>
        <p>{t.improveSoon}</p>
        <button type="button" className="primary" onClick={onClose}>
          {t.improveClose}
        </button>
      </div>
    </dialog>
  );
}

function Avatar({ name, url }: { name: string; url: string }) {
  const [broken, setBroken] = useState(false);
  const letter = (name || "?").trim().slice(0, 1).toUpperCase();
  const unusable = !url || broken || url.toLowerCase().includes("default_profile");
  if (unusable) {
    return (
      <span className="avatar" aria-hidden="true">
        {letter}
      </span>
    );
  }
  return (
    // Remote avatars come from X. next/image would require a loader for every host change.
    // eslint-disable-next-line @next/next/no-img-element
    <img
      className="avatar"
      src={url}
      alt=""
      width={56}
      height={56}
      referrerPolicy="no-referrer"
      onError={() => setBroken(true)}
    />
  );
}

function statusClass(status: CheckStatus): string {
  if (status === "pass") return "pill pill-pass";
  if (status === "fail") return "pill pill-fail";
  return "pill pill-unknown";
}

export function ResultView({ result, origin }: { result: CheckResult; origin: string }) {
  const { lang, t } = useI18n();

  useEffect(() => {
    const url = new URL(window.location.href);
    if (url.searchParams.get("lang") === lang) return;
    url.searchParams.set("lang", lang);
    window.history.replaceState(null, "", `${url.pathname}${url.search}`);
    document.cookie = `${LANG_COOKIE}=${lang}; Path=/; Max-Age=31536000; SameSite=Lax`;
  }, [lang]);

  useEffect(() => {
    if (result.kind !== "ok") return;
    const entry = {
      handle: result.profile.username,
      checkedAt: result.checkedAt,
      headline: result.headline,
      score: result.score.total,
      mode: result.mode,
    };
    const next = remember(parseHistory(localStorage.getItem(HISTORY_KEY)), entry);
    localStorage.setItem(HISTORY_KEY, serializeHistory(next));
  }, [result]);

  useEffect(() => {
    const name = result.kind === "ok" ? `@${result.profile.username}` : `@${result.handle}`;
    document.title = fill(t.resultTitle, { handle: name });
  }, [result, t, lang]);

  if (result.kind === "not_found") {
    return (
      <article className="card">
        <h1 className="page-title">{fill(t.notFoundTitle, { handle: result.handle })}</h1>
        <p>{t.notFoundBody}</p>
        <Link className="secondary" href={`/?lang=${lang}`}>
          {t.backHome}
        </Link>
      </article>
    );
  }

  if (result.kind === "unavailable") {
    return (
      <article className="card">
        <h1 className="page-title">{t.unavailableTitle}</h1>
        <p>{t.problems[result.problem]}</p>
        <Link className="secondary" href={resultPath(result.handle, lang)}>
          {t.retry}
        </Link>
      </article>
    );
  }

  return <OkResult result={result} origin={origin} lang={lang} />;
}

function OkResult({
  result,
  origin,
  lang,
}: {
  result: Extract<CheckResult, { kind: "ok" }>;
  origin: string;
  lang: Lang;
}) {
  const { t } = useI18n();
  const [copied, setCopied] = useState(false);
  const [guideOpen, setGuideOpen] = useState(false);
  const closeGuide = useCallback(() => setGuideOpen(false), []);
  const profile = result.profile;
  const pageUrl = resultUrl(origin || "", profile.username, lang);
  const summary: ShareSummary = {
    handle: profile.username,
    headline: result.headline,
    failCount: result.counts.fail,
    statuses: {
      suggestion: result.checks.suggestion.status,
      search: result.checks.search.status,
      ghost: result.checks.ghost.status,
      deboost: result.checks.deboost.status,
    },
  };
  const shareText = buildShareText(lang, summary, pageUrl || resultPath(profile.username, lang));

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(pageUrl);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  }

  const age = ageLabel(lang, profile.ageDays);

  return (
    <article>
      {result.mode === "demo" ? (
        <div className="banner">
          <strong>{t.demoMark}</strong>
          <span>{t.demoBanner} </span>
          <a href={resultPath("demo_limited", lang)}>{t.demoLimitedHint}</a>
        </div>
      ) : null}

      <div className="profile">
        <Avatar name={profile.name || profile.username} url={profile.avatarUrl} />
        <div>
          <h2>{profile.name || profile.username}</h2>
          <p className="handle">@{profile.username}</p>
          {profile.description ? <p className="bio">{profile.description}</p> : null}
          <div className="pills">
            <span className="pill">{fill(t.followers, { n: formatCount(profile.followers) })}</span>
            <span className="pill">{fill(t.following, { n: formatCount(profile.following) })}</span>
            <span className="pill">{fill(t.postCount, { n: formatCount(profile.tweetCount) })}</span>
            {age ? <span className="pill">{age}</span> : null}
            <span className="pill">{verifiedLabel(lang, profile.verifiedType)}</span>
            {profile.protected ? <span className="pill">{t.protected}</span> : null}
          </div>
          <p>
            <a href={`https://x.com/${profile.username}`} target="_blank" rel="noreferrer">
              {t.openOnX}
            </a>
          </p>
        </div>
      </div>

      <section className={`verdict verdict-${result.headline}`}>
        <h1>{t.verdict[result.headline]}</h1>
        <p>{countsLine(lang, result.counts)}</p>
      </section>
      <p className="meta-line">
        {fill(t.readAt, { time: formatUtc(result.checkedAt) })}
        {" · "}
        {result.mode === "demo" ? t.demoMark : t.liveNote}
        {result.cached ? ` · ${t.cachedNote}` : ""}
      </p>

      <div className="result-top" style={{ marginTop: 16 }}>
        <section className="card">
          <div className="score-top">
            <div className="score-lockup">
              <svg viewBox="0 0 120 120" role="img" aria-label={`${result.score.total} / 100`}>
                <circle className="ring-track" cx="60" cy="60" r="52" />
                <circle
                  className="ring-value"
                  cx="60"
                  cy="60"
                  r="52"
                  strokeDasharray={`${(result.score.total / 100) * RING} ${RING}`}
                />
              </svg>
              <div className="score-num">
                <strong>{result.score.total}</strong>
                <span>/ 100</span>
              </div>
            </div>
            <div className="score-copy">
              <h2>{t.scoreTitle}</h2>
              <p className="muted" style={{ margin: "4px 0 0" }}>
                {t.band[result.score.band]}
              </p>
            </div>
          </div>
          <p className="small muted">{t.scoreBody}</p>
          {result.score.tips.length > 0 ? (
            <>
              <h3 className="section-title" style={{ marginTop: 16 }}>
                {fill(t.tipsLead, { n: result.score.recoverable })}
              </h3>
              <ul className="tips">
                {result.score.tips.map((tip) => (
                  <li key={tip.id}>{tipCopy(lang, tip)}</li>
                ))}
              </ul>
            </>
          ) : null}
          <p className="improve-row">
            <button type="button" className="secondary" onClick={() => setGuideOpen(true)}>
              {t.improveScore}
            </button>
          </p>
          {guideOpen ? <ImproveDialog onClose={closeGuide} /> : null}
          <h3 className="section-title">{t.breakdown}</h3>
          <ul className="factor-list">
            {result.score.factors.map((factor) => (
              <li key={factor.id}>
                <span>{t.factor[factor.id]}</span>
                <span>
                  {factor.unreadable ? t.unreadable : `${factor.points}/${factor.max}`}
                </span>
              </li>
            ))}
          </ul>
        </section>

        <section className="stack">
          <p className="small muted" style={{ margin: 0 }}>
            {t.legend}
          </p>
          <div className="check-grid">
            {CHECKS.map((id) => {
              const check = result.checks[id];
              return (
                <article className="check-card card" data-status={check.status} key={id}>
                  <div className="check-head">
                    <h3>{t.checkTitle[id]}</h3>
                    <div className="pills-inline">
                      <span className={statusClass(check.status)}>{t.status[check.status]}</span>
                      <span className="pill" title={t.confidenceHelp[check.confidence]}>
                        {t.confidence[check.confidence]}
                      </span>
                    </div>
                  </div>
                  <p className="meaning">{t.checkMeaning[id]}</p>
                  <p className="evidence">{evidenceCopy(lang, check)}</p>
                  <details>
                    <summary>{t.manualTitle}</summary>
                    <p className="small muted">{t.checkReliability[id]}</p>
                    <ol>
                      {t.manual[id].map((step) => (
                        <li key={step}>{step}</li>
                      ))}
                    </ol>
                  </details>
                </article>
              );
            })}
          </div>
        </section>
      </div>

      <h2 className="section-title">{t.statsTitle}</h2>
      {result.stats.sampleSize === 0 ? (
        <p className="muted">{t.statsEmpty}</p>
      ) : (
        <>
          <div className="stats">
            <div className="stat">
              <span>{t.statBest}</span>
              <strong>{result.stats.bestViews === null ? "—" : formatCount(result.stats.bestViews)}</strong>
            </div>
            <div className="stat">
              <span>{t.statTypical}</span>
              <strong>{result.stats.typicalViews === null ? "—" : formatCount(result.stats.typicalViews)}</strong>
            </div>
            <div className="stat">
              <span>{t.statRatio}</span>
              <strong>{formatRatio(result.stats.bestToTypical) ?? "—"}</strong>
            </div>
            <div className="stat">
              <span>{t.statReach}</span>
              <strong>{formatPercent(result.stats.followerReach) ?? "—"}</strong>
            </div>
          </div>
          <p className="meta-line">{fill(t.statsSample, { n: result.stats.sampleSize })}</p>
        </>
      )}

      <h2 className="section-title">{t.share}</h2>
      <div className="share-row">
        <a className="primary" href={shareIntentUrl(shareText)} target="_blank" rel="noreferrer">
          {t.share}
        </a>
        <button className="secondary" type="button" onClick={copyLink}>
          {copied ? t.copied : t.copyLink}
        </button>
      </div>
      <p className="meta-line">{t.shareNote}</p>
      <p className="meta-line">{pageUrl}</p>
    </article>
  );
}
