import type { Metadata } from "next";
import { SiteChrome } from "@/components/site-chrome";
import { LanguageProvider } from "@/components/language";
import { htmlLang } from "@/lib/locale";
import { currentLang } from "@/lib/request-context";
import "./globals.css";

export const metadata: Metadata = {
  title: "xianliu-check",
  description: "Check whether an X account is missing from search or from replies. Thin evidence stays Unknown.",
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const lang = await currentLang();
  return (
    <html lang={htmlLang(lang)}>
      <body>
        <LanguageProvider initialLang={lang}>
          <SiteChrome>{children}</SiteChrome>
        </LanguageProvider>
      </body>
    </html>
  );
}
