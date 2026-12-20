import type { Metadata } from "next";
import { requireOwner } from "@/lib/drvyn/data";
import { formatPhone } from "@/lib/format";
import { ownerSignOut } from "../../actions";

export const metadata: Metadata = { title: "Account" };

export default async function AccountPage() {
  const user = await requireOwner();
  const phone = user.phone ? formatPhone(user.phone.replace(/^91/, "")) : null;
  return (
    <>
      <h1 className="text-[26px] leading-tight font-semibold">Account</h1>
      <section className="card flex flex-col gap-1 p-4">
        <p className="text-sm text-muted">Signed in as</p>
        <p className="font-semibold">{phone ? <span className="num">+91 {phone}</span> : user.email}</p>
      </section>
      <form action={ownerSignOut}>
        <button className="btn-secondary w-full">Sign out</button>
      </form>
    </>
  );
}
