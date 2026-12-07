"use client";

import Link from "next/link";
import { useI18n } from "./language";

function Mark() {
  return (
    <svg className="mark" viewBox="0 0 32 32" aria-hidden="true">
      <rect width="32" height="32" rx="8" fill="#E7A090" />
      <path d="M8 22h16M8 16h11M8 10h7" stroke="#1C1915" strokeWidth="2.2" strokeLinecap="round" />
    </svg>
  );
}

export function SiteChrome({ children }: { children: React.ReactNode }) {
  const { lang, setLang, t } = useI18n();
  const home = `/?lang=${lang}`;

  return (
    <>
      <a className="skip" href="#content">
        {t.skip}
      </a>
      <header className="header">
        <Link className="brand" href={home}>
          <Mark />
          <span className="brand-text">
            <strong>{t.brand}</strong>
            <span>{t.tagline}</span>
          </span>
        </Link>
        <div className="lang-toggle" role="group" aria-label={t.languageLabel}>
          <button type="button" aria-pressed={lang === "en"} onClick={() => setLang("en")}>
            EN
          </button>
          <button type="button" aria-pressed={lang === "zh"} onClick={() => setLang("zh")}>
            中文
          </button>
        </div>
      </header>
      <main id="content" className="shell">
        {children}
      </main>
      <footer className="footer">
        <p>
          {t.footer}{" "}
          <a href="https://x.com/Ashen6tooatt" target="_blank" rel="noreferrer">
            @Ashen6tooatt
          </a>
        </p>
      </footer>
    </>
  );
}
