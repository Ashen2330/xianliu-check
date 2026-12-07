"use client";

import { useI18n } from "@/components/language";

export default function ErrorPage({ reset }: { error: Error; reset: () => void }) {
  const { t } = useI18n();
  return (
    <article className="card">
      <h1 className="page-title">{t.errorTitle}</h1>
      <p>{t.errorBody}</p>
      <button className="primary" type="button" onClick={() => reset()}>
        {t.retry}
      </button>
    </article>
  );
}
