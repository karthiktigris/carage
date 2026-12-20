// Import the cleaned OKMechanic export into Carage.
//
//   DATABASE_URL=postgres://... npm run import:okmechanic -- \
//     --data-dir /path/to/okmechanic-export/clean --workshop-slug coimbatore [--dry-run]
//
// Use the direct (non-pooled) connection string with the service role
// (postgres user) so RLS doesn't apply. Customer data never goes into git.

import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { parseArgs } from "node:util";
import { parse } from "csv-parse/sync";
import { Pool } from "pg";
import { load } from "./load";
import type { Row } from "./parse";
import { transform, type SourceData } from "./transform";

const FILES: Record<keyof SourceData, string> = {
  customers: "customers.csv",
  vehicles: "vehicles.csv",
  workOrders: "work_orders.csv",
  serviceLines: "service_lines.csv",
  partLines: "part_lines.csv",
  partsMaster: "parts_master.csv",
  servicesMaster: "services_master.csv",
};

async function main() {
  const { values } = parseArgs({
    options: {
      "data-dir": { type: "string" },
      "workshop-slug": { type: "string" },
      "workshop-name": { type: "string" },
      "report-dir": { type: "string", default: "import-reports" },
      "dry-run": { type: "boolean", default: false },
    },
  });
  const dataDir = values["data-dir"];
  const slug = values["workshop-slug"];
  if (!dataDir || !slug) {
    console.error("Usage: --data-dir <clean export dir> --workshop-slug <slug> [--workshop-name <name>] [--dry-run]");
    process.exit(2);
  }
  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) {
    console.error("Set DATABASE_URL (direct Postgres connection string). Don't paste it into chat or commit it.");
    process.exit(2);
  }

  const src = {} as SourceData;
  const checksums: Record<string, string> = {};
  for (const [key, file] of Object.entries(FILES) as [keyof SourceData, string][]) {
    const buf = readFileSync(join(dataDir, file));
    checksums[file] = createHash("sha256").update(buf).digest("hex");
    src[key] = parse(buf, { columns: true, skip_empty_lines: true, bom: true, relax_column_count: true }) as Row[];
  }

  const pool = new Pool({ connectionString: databaseUrl, ssl: /localhost|127\.0\.0\.1/.test(databaseUrl) ? undefined : { rejectUnauthorized: false } });
  const db = await pool.connect();
  try {
    const aliases = await db.query<{ alias: string; name: string }>(
      `select a.alias::text as alias, m.name from public.vehicle_make_aliases a join public.vehicle_makes m on m.id = a.make_id`,
    );
    const makeByAlias = new Map(aliases.rows.map((r) => [r.alias.toUpperCase(), r.name]));
    const resolveMake = (text: string) => makeByAlias.get(text.trim().toUpperCase().replace(/\s+/g, " ")) ?? null;

    const plan = transform(src, resolveMake);

    await db.query("begin");
    const result = await load(db, plan, {
      workshopSlug: slug,
      workshopName: values["workshop-name"] ?? slug,
      fileChecksums: checksums,
    });
    await db.query(values["dry-run"] ? "rollback" : "commit");

    const issueCounts: Record<string, number> = {};
    for (const i of plan.issues) issueCounts[`${i.entity}.${i.code}`] = (issueCounts[`${i.entity}.${i.code}`] ?? 0) + 1;
    const report = { dryRun: values["dry-run"], ...result, sourceRows: Object.fromEntries(Object.entries(src).map(([k, v]) => [k, v.length])), issueCounts };

    // The report contains customer details, so it stays out of git (see .gitignore).
    mkdirSync(values["report-dir"]!, { recursive: true });
    const reportPath = join(values["report-dir"]!, `okmechanic-${new Date().toISOString().replace(/[:.]/g, "-")}.json`);
    writeFileSync(reportPath, JSON.stringify({ ...report, issues: plan.issues }, null, 2));

    console.log(JSON.stringify(report, null, 2));
    console.log(`Full report with every issue: ${reportPath}`);
  } catch (err) {
    await db.query("rollback").catch(() => {});
    throw err;
  } finally {
    db.release();
    await pool.end();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
