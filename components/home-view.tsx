"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { HISTORY_KEY, parseHistory, type HistoryEntry } from "@/lib/history";
import { resultPath } from "@/lib/locale";
import { parseHandle } from "@/lib/parse-handle";
import { useI18n } from "./language";

const CHECKS = ["suggestion", "search", "ghost", "deboost"] as const;

export function HomeView({ demoMode }: { demoMode: boolean }) {
  const { lang, t } = useI18n();
  const router = useRouter();
  const [value, setValue] = useState("");
  const [error, setError] = useState<"empty" | "invalid" | null>(null);
  const [history, setHistory] = useState<HistoryEntry[]>([]);

  useEffect(() => {
    setHistory(parseHistory(localStorage.getItem(HISTORY_KEY)));
  }, []);

  function onSubmit(event: React.FormEvent) {
    event.preventDefault();
    const parsed = parseHandle(value);
    if (!parsed.ok) {
      setError(parsed.reason);
      return;
    }
    setError(null);
    router.push(resultPath(parsed.handle, lang));
  }

  function clearHistory() {
    localStorage.removeItem(HISTORY_KEY);
    setHistory([]);
  }

  return (
    <>
      <p className="kicker">{t.tagline}</p>
      <section className="hero">
        <h1>{t.heroTitle}</h1>
        <p className="lede">{t.heroBody}</p>
        <form onSubmit={onSubmit}>
          <label className="field-label" htmlFor="handle">
            {t.handleLabel}
          </label>
          <div className="check-form">
            <input
              id="handle"
              name="handle"
              value={value}
              placeholder={t.handlePlaceholder}
              autoCapitalize="off"
              autoCorrect="off"
              spellCheck={false}
              aria-invalid={error !== null}
              onChange={(event) => setValue(event.target.value)}
            />
            <button className="primary" type="submit">
              {t.submit}
            </button>
          </div>
        </form>
        {error ? <p className="form-error">{error === "empty" ? t.errorEmpty : t.errorInvalid}</p> : null}
        <div className="examples">
          <span>{t.examples}</span>
          <a href={resultPath("Ashen6tooatt", lang)}>{t.exampleOwner}</a>
          {demoMode ? <a href={resultPath("demo_limited", lang)}>{t.exampleLimited}</a> : null}
        </div>
        {demoMode ? <p className="note">{t.demoHome}</p> : null}
      </section>

      <h2 className="section-title">{t.howTitle}</h2>
      <div className="method-grid">
        {CHECKS.map((id) => (
          <article className="card" key={id}>
            <h3>{t.checkTitle[id]}</h3>
            <p>{t.checkMeaning[id]}</p>
            <p className="muted small">{t.checkReliability[id]}</p>
          </article>
        ))}
      </div>

      <div className="section-title" style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
        <h2 style={{ margin: 0, fontSize: "1.15rem" }}>{t.historyTitle}</h2>
        {history.length > 0 ? (
          <button className="text-button" type="button" onClick={clearHistory}>
            {t.historyClear}
          </button>
        ) : null}
      </div>
      {history.length === 0 ? (
        <p className="muted">{t.historyEmpty}</p>
      ) : (
        <ul className="history-list">
          {history.map((entry) => (
            <li key={entry.handle}>
              <a href={resultPath(entry.handle, lang)}>
                <span>@{entry.handle}</span>
                <span>
                  {t.verdict[entry.headline]} · {entry.score}
                </span>
              </a>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
