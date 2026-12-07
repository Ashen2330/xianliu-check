import type { Metadata } from "next";
import { HomeView } from "@/components/home-view";
import { dictionary } from "@/lib/i18n";
import { isDemoMode } from "@/lib/run-check";
import { currentLang } from "@/lib/request-context";

export async function generateMetadata(): Promise<Metadata> {
  const lang = await currentLang();
  const t = dictionary(lang);
  return { title: t.metaTitle, description: t.metaDescription };
}

export default function HomePage() {
  return <HomeView demoMode={isDemoMode()} />;
}
