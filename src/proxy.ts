import { NextResponse, type NextRequest } from "next/server";

const dev = process.env.NODE_ENV === "development";

function pickLang(req: NextRequest): "en" | "es" {
  const saved = req.cookies.get("lang")?.value;
  if (saved === "en" || saved === "es") return saved;
  const first = (req.headers.get("accept-language") ?? "").match(/\b(en|es)\b/i)?.[1]?.toLowerCase();
  return first === "es" ? "es" : "en";
}

/** Sets a fresh nonce for each page and picks the language without a redirect. */
export function proxy(req: NextRequest) {
  const nonce = Buffer.from(crypto.getRandomValues(new Uint8Array(16))).toString("base64");
  const secure = req.nextUrl.protocol === "https:";
  const csp = [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${dev ? " 'unsafe-eval'" : ""}`,
    `style-src 'self' ${dev ? "'unsafe-inline'" : `'nonce-${nonce}'`}`,
    "style-src-attr 'unsafe-inline'",
    "img-src 'self' data:",
    "font-src 'self'",
    `connect-src 'self'${dev ? " ws:" : ""}`,
    "object-src 'none'",
    "base-uri 'none'",
    "form-action 'self'",
    "frame-ancestors 'none'",
    ...(secure ? ["upgrade-insecure-requests"] : []),
  ].join("; ");

  const { pathname } = req.nextUrl;
  const lang = pathname === "/es" ? "es" : pathname === "/en" ? "en" : pickLang(req);
  const headers = new Headers(req.headers);
  headers.set("content-security-policy", csp);
  headers.set("x-lang", lang);
  const res = pathname === "/en" || pathname === "/es"
    ? NextResponse.rewrite(new URL("/", req.url), { request: { headers } })
    : NextResponse.next({ request: { headers } });
  res.headers.set("content-security-policy", csp);
  return res;
}

export const config = { matcher: ["/((?!api/|_next/|.*\\.(?:png|ico|svg|txt|xml|webmanifest|woff2)$).*)"] };
