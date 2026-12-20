import Link from "next/link";

const phaseOne = [
  "Masters: makes, models, variants, one insurer list, parts and labour",
  "Customers and vehicles with mandatory VIN",
  "Job cards, estimates with versions, line-item approvals",
  "Billing: invoices, payments, receivables",
  "OKMechanic history imported as seed data",
];

export default function Home() {
  return (
    <main className="mx-auto flex w-full max-w-2xl flex-1 flex-col gap-8 px-6 py-20">
      <header className="flex flex-col gap-2">
        <p className="text-sm font-medium uppercase tracking-widest text-zinc-500">Carage</p>
        <h1 className="text-3xl font-semibold tracking-tight">Garage software for our service center and its franchises</h1>
        <p className="text-zinc-600 dark:text-zinc-400">
          Every job card is tied to a VIN, so estimates, approvals and service history build on real data.
        </p>
        <Link href="/login" className="mt-2 w-fit rounded-md bg-zinc-900 px-4 py-2 text-sm font-medium text-white dark:bg-white dark:text-zinc-900">
          Staff sign in
        </Link>
      </header>
      <section className="flex flex-col gap-3">
        <h2 className="text-lg font-semibold">Phase 1: core workshop</h2>
        <ul className="list-disc space-y-1 pl-5 text-zinc-700 dark:text-zinc-300">
          {phaseOne.map((item) => (
            <li key={item}>{item}</li>
          ))}
        </ul>
      </section>
    </main>
  );
}
