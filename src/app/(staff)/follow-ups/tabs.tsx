import Link from "next/link";

const TABS = [
  { href: "/follow-ups", label: "Today" },
  { href: "/follow-ups/due", label: "Service due" },
  { href: "/follow-ups/lapsed", label: "Lapsed customers" },
] as const;

export function FollowUpTabs({ current }: { current: (typeof TABS)[number]["href"] }) {
  return (
    <nav aria-label="Follow-up lists">
      <ul className="flex flex-wrap gap-2">
        {TABS.map((t) => (
          <li key={t.href}>
            <Link
              href={t.href}
              aria-current={t.href === current ? "page" : undefined}
              className={`chip min-h-11 px-4 text-sm ${t.href === current ? "bg-navy text-white" : "border border-line bg-surface text-ink-soft hover:border-line-strong"}`}
            >
              {t.label}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
