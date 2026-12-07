"use client";

import { useI18n } from "@/components/language";

export default function Loading() {
  const { t } = useI18n();
  return <p className="muted">{t.loading}</p>;
}
