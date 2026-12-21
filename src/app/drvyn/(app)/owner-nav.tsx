"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Icon, type IconName } from "@/components/icons";

const ITEMS: { href: string; label: string; icon: IconName; match: string[] }[] = [
  { href: "/drvyn/garage", label: "Garage", icon: "home", match: ["/drvyn/garage", "/drvyn/cars"] },
  { href: "/drvyn/costs", label: "Costs", icon: "rupee", match: ["/drvyn/costs"] },
  { href: "/drvyn/book", label: "Book", icon: "calendar", match: ["/drvyn/book"] },
  { href: "/drvyn/account", label: "Account", icon: "user", match: ["/drvyn/account"] },
];

/** Bottom bar on phones, a row of tabs on wider screens. */
export function OwnerNav() {
  const pathname = usePathname();
  return (
    <nav aria-label="Main" className="fixed inset-x-0 bottom-0 z-20 print:hidden border-t border-line bg-surface pb-[env(safe-area-inset-bottom)]">
      <ul className="mx-auto flex max-w-xl justify-around">
        {ITEMS.map((item) => {
          const active = item.match.some((m) => pathname === m || pathname.startsWith(`${m}/`));
          return (
            <li key={item.href} className="flex-1">
              <Link
                href={item.href}
                aria-current={active ? "page" : undefined}
                className={`flex h-16 flex-col items-center justify-center gap-1 text-xs font-semibold ${active ? "text-primary" : "text-muted"}`}
              >
                <Icon name={item.icon} size={22} />
                {item.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
