import type { Metadata } from "next";
import { Suspense } from "react";
import { redirect } from "next/navigation";
import { safeNext } from "@/lib/drvyn/data";
import { createClient } from "@/lib/supabase/server";
import { OwnerSignInForm } from "./sign-in-form";

export const metadata: Metadata = { title: "Sign in" };

type Props = { searchParams: Promise<{ next?: string; error?: string }> };

export default function DrvynHome({ searchParams }: Props) {
  return (
    <>
      <section className="bg-ink px-6 pt-16 pb-10 text-white">
        <div className="mx-auto flex max-w-md flex-col gap-3">
          <p className="text-3xl font-bold tracking-[0.25em]">DRVYN</p>
          <h1 className="text-2xl leading-snug font-semibold">Your car&apos;s whole story, in one place.</h1>
          <p className="text-[15px] leading-relaxed text-slate-300">
            Service history from your workshop, reminders before things fall due, advice made for your exact model, and what
            the car really costs you.
          </p>
        </div>
      </section>
      <main className="mx-auto flex w-full max-w-md flex-col gap-4 px-6 py-8">
        <h2 className="text-xl font-semibold">Sign in</h2>
        <Suspense fallback={null}>
          <SignIn searchParams={searchParams} />
        </Suspense>
        <p className="text-xs leading-relaxed text-muted">
          You choose which reminders you get, and you can remove a car from your garage at any time.
        </p>
      </main>
    </>
  );
}

async function SignIn({ searchParams }: Props) {
  const { next, error } = await searchParams;
  const supabase = await createClient();
  const { data } = await supabase.auth.getUser();
  if (data.user) redirect(safeNext(next));
  return (
    <>
      {error === "link" && (
        <p role="alert" className="text-sm font-medium text-danger-ink">
          That sign-in link didn&apos;t work. Ask for a new code below.
        </p>
      )}
      <OwnerSignInForm next={next} />
    </>
  );
}
