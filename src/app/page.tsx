import Link from "next/link";
import { Icon, Logo } from "@/components/icons";

const phaseOne = [
  "Masters: makes, models, variants, one insurer list, parts and labour",
  "Customers and vehicles with mandatory VIN",
  "Job cards, estimates with versions, line-item approvals",
  "Billing: invoices, payments, receivables",
  "OKMechanic history imported as seed data",
];

export default function Home() {
  return (
    <main className="mx-auto flex w-full max-w-2xl flex-1 flex-col gap-10 px-4 py-16 sm:px-6 sm:py-20">
      <header className="flex flex-col gap-4">
        <span className="w-fit rounded-xl bg-navy p-1">
          <Logo size={44} />
        </span>
        <p className="text-sm font-semibold uppercase tracking-wider text-primary">Carage</p>
        <h1 className="text-3xl leading-tight font-bold sm:text-4xl">Garage software for our service center and its franchises</h1>
        <p className="text-lg text-muted">
          Every job card is tied to a VIN, so estimates, approvals and service history build on real data.
        </p>
        <Link href="/login" className="btn-primary mt-2 w-fit">
          Staff sign in
          <Icon name="arrowRight" size={18} />
        </Link>
      </header>
      <section className="card flex flex-col gap-4 p-6">
        <h2 className="text-xl font-semibold">Phase 1: core workshop</h2>
        <ul className="flex flex-col gap-3">
          {phaseOne.map((item) => (
            <li key={item} className="flex items-start gap-3 text-ink-soft">
              <Icon name="check" size={18} className="mt-0.5 shrink-0 text-primary" />
              {item}
            </li>
          ))}
        </ul>
      </section>
    </main>
  );
}
