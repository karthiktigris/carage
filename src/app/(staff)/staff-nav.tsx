import Link from "next/link";
import { Logo } from "@/components/icons";
import { getStaffContext } from "@/lib/auth/dal";
import { can } from "@/lib/auth/roles";
import { BottomNavLinks, SideNavLinks, type NavItem } from "./nav-links";

export async function StaffNav() {
  const { active } = await getStaffContext();
  const items: NavItem[] = [
    { href: "/dashboard", label: "Home", icon: "home" },
    { href: "/jobs", label: "Jobs", icon: "jobs" },
  ];
  if (active && can(active.role, "customers.read")) items.push({ href: "/vehicles", label: "Vehicles", icon: "car" });
  if (active && can(active.role, "customers.read")) items.push({ href: "/follow-ups", label: "Follow-ups", icon: "bell" });
  if (active && can(active.role, "customers.read")) items.push({ href: "/bookings", label: "Bookings", icon: "calendar" });
  if (active && can(active.role, "billing.read")) items.push({ href: "/billing", label: "Billing", icon: "billing" });
  if (active && can(active.role, "billing.read")) items.push({ href: "/parts", label: "Parts", icon: "parts", railOnly: true });
  if (active && can(active.role, "team.manage")) items.push({ href: "/team", label: "Team", icon: "team" });
  // Phones get five slots at most; Parts stays on the tablet rail and inside Billing.
  const phoneItems = items.filter((i) => !i.railOnly).slice(0, 5);

  return (
    <>
      <nav aria-label="Main" className="hidden w-[88px] shrink-0 flex-col items-center gap-5 bg-navy py-4 md:flex print:hidden">
        <Link href="/dashboard" aria-label="Carage home">
          <Logo size={44} />
        </Link>
        <SideNavLinks items={items} />
      </nav>
      <nav
        aria-label="Main"
        className="fixed inset-x-0 bottom-0 z-20 border-t border-line bg-surface pb-[env(safe-area-inset-bottom)] md:hidden print:hidden"
      >
        <BottomNavLinks items={phoneItems} />
      </nav>
    </>
  );
}

export function StaffNavFallback() {
  return <div className="hidden w-[88px] shrink-0 bg-navy md:block print:hidden" />;
}
