import { NextResponse, type NextRequest } from "next/server";
import { safeNext } from "@/lib/drvyn/data";
import { createClient } from "@/lib/supabase/server";

// Email sign-in link: exchanges the one-time code for a session, then sends
// the user on. Works when the link is opened in the browser that asked for it.
// DRVYN owners come back with ?next=/drvyn/...; staff go to the dashboard.
export async function GET(request: NextRequest) {
  const { searchParams, origin } = request.nextUrl;
  const code = searchParams.get("code");
  const next = searchParams.get("next");
  const owner = !!next?.startsWith("/drvyn");
  if (code) {
    const supabase = await createClient();
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) {
      if (owner) {
        await supabase.rpc("link_owner_accounts");
        return NextResponse.redirect(`${origin}${safeNext(next)}`);
      }
      await supabase.rpc("accept_workshop_invites");
      return NextResponse.redirect(`${origin}/dashboard`);
    }
  }
  return NextResponse.redirect(owner ? `${origin}/drvyn?error=link` : `${origin}/login?error=link`);
}
