import type { Metadata } from "next";
import { InvalidView, ResultView } from "@/components/result-view";
import { dictionary, fill } from "@/lib/i18n";
import { parseHandle } from "@/lib/parse-handle";
import { currentLang, currentOrigin } from "@/lib/request-context";
import { runCheck } from "@/lib/run-check";

export const dynamic = "force-dynamic";

type Params = { handle: string };

function decodeHandle(value: string): string {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

export async function generateMetadata({ params }: { params: Promise<Params> }): Promise<Metadata> {
  const lang = await currentLang();
  const t = dictionary(lang);
  const { handle } = await params;
  const parsed = parseHandle(decodeHandle(handle));
  const name = parsed.ok ? `@${parsed.handle}` : "xianliu-check";
  return {
    title: fill(t.resultTitle, { handle: name }),
    description: t.resultDescription,
  };
}

export default async function ResultPage({ params }: { params: Promise<Params> }) {
  const { handle } = await params;
  const parsed = parseHandle(decodeHandle(handle));
  if (!parsed.ok) return <InvalidView raw={decodeHandle(handle)} />;
  const [result, origin] = await Promise.all([runCheck(parsed.handle), currentOrigin()]);
  return <ResultView result={result} origin={origin} />;
}
