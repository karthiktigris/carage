import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { notFound } from "next/navigation";
import { Icon } from "@/components/icons";
import { requireActiveOutlet } from "@/lib/auth/dal";
import { can } from "@/lib/auth/roles";
import { createClient } from "@/lib/supabase/server";
import { SettingsForm } from "./settings-form";

export const metadata: Metadata = { title: "Billing settings · Carage" };

export default function SettingsPage() {
  return (
    <Suspense fallback={<p className="text-muted">Loading…</p>}>
      <Settings />
    </Suspense>
  );
}

async function Settings() {
  const { active } = await requireActiveOutlet();
  if (!can(active.role, "workshop.settings")) notFound();
  const supabase = await createClient();
  const { data, error } = await supabase.from("workshops").select("*").eq("id", active.workshopId).maybeSingle();
  if (error) throw new Error(error.message);
  const values = Object.fromEntries(Object.entries(data ?? {}).map(([k, v]) => [k, v == null ? "" : String(v)]));
  return (
    <div className="flex flex-col gap-6">
      <Link href="/billing" className="btn-link self-start px-0">
        <Icon name="arrowLeft" size={18} />
        Billing
      </Link>
      <div className="flex flex-col gap-1">
        <h1 className="text-[28px] leading-tight font-semibold">Billing settings</h1>
        <p className="text-muted">What prints at the top and bottom of every invoice from {active.name}.</p>
      </div>
      <SettingsForm values={values} />
    </div>
  );
}
