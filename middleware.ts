import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { LANG_COOKIE, LANG_HEADER, parseLang, resolveLang } from "./lib/locale";

export function middleware(request: NextRequest) {
  const urlLang = parseLang(request.nextUrl.searchParams.get("lang"));
  const lang = resolveLang(urlLang, request.cookies.get(LANG_COOKIE)?.value);
  const requestHeaders = new Headers(request.headers);
  requestHeaders.set(LANG_HEADER, lang);
  const response = NextResponse.next({ request: { headers: requestHeaders } });
  if (urlLang) {
    response.cookies.set(LANG_COOKIE, urlLang, {
      path: "/",
      maxAge: 60 * 60 * 24 * 365,
      sameSite: "lax",
    });
  }
  return response;
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)"],
};
