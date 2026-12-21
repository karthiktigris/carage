import type { Metadata } from "next";
import { Suspense } from "react";
import { createClient } from "@/lib/supabase/server";
import { OwnerSignInForm } from "../../sign-in-form";
import { AcceptInvite } from "./accept-button";

export const metadata: Metadata = { title: "Your DRVYN invite" };

type Props = { params: Promise<{ token: string }> };

type Preview = { workshop_name: string; customer_first_name: string; cars: number; valid: boolean };

export default function InvitePage({ params }: Props) {
  return (
    <>
      <header className="bg-ink px-6 pt-12 pb-8 text-white">
        <div className="mx-auto max-w-md">
          <p className="text-2xl font-bold tracking-[0.25em]">DRVYN</p>
        </div>
      </header>
      <main className="mx-auto flex w-full max-w-md flex-col gap-5 px-6 py-8">
        <Suspense fallback={<p className="text-muted">Loading…</p>}>
          <Invite params={params} />
        </Suspense>
      </main>
    </>
  );
}

async function Invite({ params }: Props) {
  const { token } = await params;
  const supabase = await createClient();
  const [{ data }, { data: auth }] = await Promise.all([
    supabase.rpc("owner_invite_preview", { p_token: token }),
    supabase.auth.getUser(),
  ]);
  const invite = (data as Preview[] | null)?.[0];
  if (!invite || !invite.valid) {
    return (
      <>
        <h1 className="text-2xl font-semibold">This invite link has expired or was already used</h1>
        <p className="text-muted">Ask your workshop to send you a new one, or sign in with the mobile number they have on file.</p>
        <a href="/drvyn" className="btn-primary">Sign in</a>
      </>
    );
  }
  return (
    <>
      <div className="flex flex-col gap-2">
        <h1 className="text-2xl leading-snug font-semibold">
          {invite.customer_first_name ? `${invite.customer_first_name}, ` : ""}
          {invite.workshop_name} has invited you to DRVYN
        </h1>
        <p className="text-muted">
          See the service history of your {invite.cars === 1 ? "car" : `${invite.cars} cars`}, get reminders before things fall
          due, and keep track of what your car costs.
        </p>
      </div>
      {auth.user ? (
        <AcceptInvite token={token} />
      ) : (
        <>
          <p className="text-sm font-semibold">Sign in or create your account to continue</p>
          <OwnerSignInForm next={`/drvyn/invite/${token}`} />
        </>
      )}
    </>
  );
}
