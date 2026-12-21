import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

const STAFF_PATHS = ["/dashboard", "/team", "/vehicles", "/customers", "/jobs", "/bookings", "/billing", "/invoices", "/parts"];
// DRVYN owner app: everything under /drvyn/ except invite
// links, and the app's static files (manifest, service worker, icons).
const OWNER_PUBLIC = ["/drvyn/invite", "/drvyn/sw.js", "/drvyn/manifest.webmanifest", "/drvyn/offline"];
// Domains that serve only the owner app (comma-separated in DRVYN_HOSTS).
const DRVYN_HOSTS = (process.env.DRVYN_HOSTS ?? "app.drvyn.in")
  .split(",")
  .map((h) => h.trim().toLowerCase())
  .filter(Boolean);

// Refreshes the Supabase session cookie on each request, sends signed-out
// visitors of staff pages to sign-in, and signed-in visitors of /login on.
// Pages still check the user themselves (src/lib/auth/dal.ts); the database
// enforces access with row-level security.
export async function proxy(request: NextRequest) {
  // On a DRVYN domain the home page is the owner app, and Carage's staff
  // pages aren't offered.
  const host = (request.headers.get("host") ?? "").split(":")[0].toLowerCase();
  if (DRVYN_HOSTS.includes(host)) {
    const p = request.nextUrl.pathname;
    if (p === "/" || p === "/login" || STAFF_PATHS.some((s) => p === s || p.startsWith(`${s}/`))) {
      const to = request.nextUrl.clone();
      to.pathname = "/drvyn";
      to.search = "";
      return NextResponse.redirect(to);
    }
  }
  let response = NextResponse.next({ request });
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) return response; // not configured yet (local dev without Supabase)

  const supabase = createServerClient(url, key, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet) {
        for (const { name, value } of cookiesToSet) request.cookies.set(name, value);
        response = NextResponse.next({ request });
        for (const { name, value, options } of cookiesToSet) response.cookies.set(name, value, options);
      },
    },
  });
  const {
    data: { user },
  } = await supabase.auth.getUser();

  const path = request.nextUrl.pathname;
  const isStaffPath = STAFF_PATHS.some((p) => path === p || path.startsWith(`${p}/`));
  if (!user && isStaffPath) return redirectKeepingCookies(request, response, "/login");
  const isOwnerPath = path.startsWith("/drvyn/") && !OWNER_PUBLIC.some((p) => path === p || path.startsWith(`${p}/`));
  if (!user && isOwnerPath) return redirectKeepingCookies(request, response, "/drvyn", `?next=${encodeURIComponent(path)}`);
  if (user && path === "/login") return redirectKeepingCookies(request, response, "/dashboard");
  return response;
}

function redirectKeepingCookies(request: NextRequest, response: NextResponse, pathname: string, search = "") {
  const url = request.nextUrl.clone();
  url.pathname = pathname;
  url.search = search;
  const redirect = NextResponse.redirect(url);
  for (const cookie of response.cookies.getAll()) redirect.cookies.set(cookie);
  return redirect;
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)"],
};
