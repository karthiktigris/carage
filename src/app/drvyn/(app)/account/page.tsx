import type { Metadata } from "next";
import { requireOwner } from "@/lib/drvyn/data";
import { createClient } from "@/lib/supabase/server";
import { setReminders } from "./actions";
import { SignOutButton } from "./sign-out-button";
import { formatPhone } from "@/lib/format";
import { ownerSignOut } from "../../actions";

export const metadata: Metadata = { title: "Account" };

export default async function AccountPage() {
  const user = await requireOwner();
  const supabase = await createClient();
  const { data: settings } = await supabase.from("owner_settings").select("reminders_on").maybeSingle();
  const remindersOn = settings?.reminders_on ?? true;
  const phone = user.phone ? formatPhone(user.phone.replace(/^91/, "")) : null;
  return (
    <>
      <h1 className="text-[26px] leading-tight font-semibold">Account</h1>
      <section className="card flex flex-col gap-1 p-4">
        <p className="text-sm text-muted">Signed in as</p>
        <p className="font-semibold">{phone ? <span className="num">+91 {phone}</span> : user.email}</p>
      </section>
      <section className="card flex flex-col gap-3 p-4">
        <div>
          <h2 className="font-semibold">Reminders</h2>
          <p className="text-sm text-muted">
            {remindersOn
              ? "On. We remind you before services, insurance and PUC fall due. Your workshops can see that you've agreed to this."
              : "Off. You won't get reminders, and your workshops are told you don't want them."}
          </p>
        </div>
        <form action={setReminders}>
          <input type="hidden" name="on" value={remindersOn ? "false" : "true"} />
          <button className={remindersOn ? "btn-secondary btn-sm" : "btn-primary btn-sm"}>
            {remindersOn ? "Turn reminders off" : "Turn reminders on"}
          </button>
        </form>
      </section>
      <form action={ownerSignOut}>
        <SignOutButton />
      </form>
    </>
  );
}
