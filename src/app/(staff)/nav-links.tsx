"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Icon, type IconName } from "@/components/icons";

export type NavItem = { href: string; label: string; icon: IconName; railOnly?: boolean };

function isActive(pathname: string, href: string) {
  return pathname === href || pathname.startsWith(`${href}/`);
}

/** Icon rail on tablets and desktop. */
export function SideNavLinks({ items }: { items: NavItem[] }) {
  const pathname = usePathname();
  return (
    <ul className="flex flex-col items-center gap-1.5">
      {items.map((item) => {
        const active = isActive(pathname, item.href);
        return (
          <li key={item.href}>
            <Link
              href={item.href}
              aria-current={active ? "page" : undefined}
              className={`flex h-16 w-[72px] flex-col items-center justify-center gap-1 rounded-[10px] text-xs font-medium text-white transition-colors duration-150 hover:bg-white/10 ${active ? "bg-white/15" : ""}`}
            >
              <Icon name={item.icon} size={22} />
              {item.label}
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

/** Bottom bar on phones. */
export function BottomNavLinks({ items }: { items: NavItem[] }) {
  const pathname = usePathname();
  return (
    <ul className="flex justify-around">
      {items.map((item) => {
        const active = isActive(pathname, item.href);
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
  );
}
