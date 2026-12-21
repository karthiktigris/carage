# Carage

Garage software for our multi-brand service center in Coimbatore and its future franchises. DRVYN, the app for vehicle owners, reads the same data. Every job card is tied to a VIN, so parts, prices and approvals build into a VIN-to-parts database over time.

This repository holds phase 1, the core workshop that replaces OKMechanic.

## Stack

| Layer | Choice |
| --- | --- |
| Web app | Next.js (App Router, TypeScript, Tailwind) on Vercel, functions pinned to Mumbai (`bom1`, see `vercel.json`) |
| Database, auth, files | Supabase Pro, Mumbai region (`ap-south-1`) |
| Background jobs (later) | Fly.io machine in Mumbai (`bom`) |

## Getting started

```bash
npm install
cp .env.example .env.local   # fill in from the Supabase dashboard; never commit it
npm run dev
```

| Script | What it does |
| --- | --- |
| `npm run dev` / `build` | Next.js dev server / production build |
| `npm run lint`, `npm run typecheck`, `npm test` | ESLint, TypeScript, Vitest |
| `npm run db:test` | Applies every migration to a scratch Postgres (`DATABASE_URL`) and runs the SQL tests for tenant isolation, mandatory VIN, roles and network history |
| `npm run import:okmechanic` | Imports the cleaned OKMechanic export (see below) |
| `npm run grant-access` | Gives the first owner of an outlet access, or sets up a network and its head office (see Sign-in) |

## Database

Migrations live in `supabase/migrations/` and are plain SQL, applied in filename order.

| Migration | Contents |
| --- | --- |
| `…01_foundation` | Workshops (one per garage or franchise), members and roles, RLS helper functions |
| `…02_masters` | Shared vehicle catalogue (makes, models, variants, spelling aliases) and insurer master; per-workshop employees, suppliers, parts, part fitments, labour items |
| `…03_customers_vehicles` | Customers (merged by mobile number), DPDP consent log, vehicles with VIN rules |
| `…04_job_cards` | Job cards, technicians, status history, billed lines, estimates with versions, estimate lines, line-item approvals |
| `…05_billing_and_imports` | Invoices, payments, import runs and import issues |
| `…06_rls` | Row-level security on every table |
| `…07_reference_data` | Indian car makes with common misspellings; general insurers with alias spellings |
| `20261220…02_auth_roles` | Networks (franchise groups) and head-office members, per-role access rules, staff invites, master vehicle record and network service history |
| `20261220…03_check_in` | Job numbers that continue the RO series per outlet, check-in photos and signature (private `job-media` Storage bucket), and `open_job_card()` which opens the card, records the odometer and attaches the photos in one go |
| `20261220…10_crm` | CRM: follow-up tasks and the customer contact log, `crm_vehicle_status` (last visit, last service, km per day, next service due, renewals), `crm_refresh_queue()` which fills the day's follow-ups, and `crm_log_contact()` which records a call or message and moves the task on |
| `20261221…01_billing` | Parts and labour lines on job cards with GST worked out in the database (parts priced GST-included like OKMechanic, labour before GST), estimate approval (at the counter or through the customer's link, no sign-in), GST invoices numbered per financial year (`INV/26-27/0001`) with CGST/SGST or IGST, cancellation, payments that keep the job card's due amount live, and stock movements |

Design rules carried from the v0 spec:

- **Multi-tenant.** Every workshop-owned row has `workshop_id`. RLS shows a signed-in user only the workshops they belong to, filtered by their role (see Sign-in and roles); only owners and managers can delete. Composite foreign keys stop a row in one workshop from pointing at another workshop's customer, vehicle or part.
- **Mandatory VIN.** A vehicle needs a well-formed 17-character VIN (no I, O or Q), and a job card can't be opened on a vehicle without one. Vehicles imported from OKMechanic have no VIN, so they carry `vin_status = 'pending'` and the import may open their historic job cards. Capturing the VIN flips the status to `captured`. The North American check digit is checked in `src/lib/vehicle/vin.ts` and `public.vin_check_digit_valid()` as a warning only, because many Indian VINs don't use it.
- **One spelling per insurer and make.** Free-text names resolve through `insurer_aliases` and `vehicle_make_aliases`.
- **Every estimate version is kept**, each line has its own approval status, and a refused line needs a reason.
- **Consent is logged** per purpose before data is used beyond the owner's own job.

### Applying to Supabase

Keys stay out of chat and out of git. Once the Supabase project exists in Mumbai, add its values as environment secrets (for example `SUPABASE_ACCESS_TOKEN`, `SUPABASE_PROJECT_REF`, `SUPABASE_DB_PASSWORD`) and run:

```bash
npx supabase link --project-ref "$SUPABASE_PROJECT_REF"
npx supabase db push
```

Until then, `npm run db:test` checks the migrations against any local or CI Postgres. The stand-in for Supabase's `auth` schema used there (`supabase/tests/supabase_stub.sql`) must never run on Supabase.

## Sign-in and roles

Staff sign in with a one-time code sent to their mobile number (SMS) or email. There are no passwords. Pages live under `src/app/login`, `src/app/(staff)` and `src/lib/auth`; the database enforces every rule below with row-level security, and the app only uses the same matrix (`src/lib/auth/roles.ts`) to decide what to show.

**Who sees what**

- An **outlet** (`workshops` row) is one garage. Staff belong to an outlet with one role.
- A **network** (`organizations`) groups outlets, e.g. the franchise group. Head-office members (`organization_members`) get their role in every outlet of the network without being added to each one.
- **Master vehicle record.** Every vehicle row links to one `vehicle_identities` row, matched by VIN, or by registration number until the VIN is captured (capturing it later merges the records). When an outlet has a vehicle on its books, its office roles can read that vehicle's service history from every outlet in the same network: job cards, work and parts lines, and status history. This history is read-only. Other outlets' customers, estimates, invoices and payments stay private, and outlets outside the network see nothing. The DRVYN owner app will read the same master record.

| Role | Can do |
| --- | --- |
| Owner | Everything, including the team and outlet settings |
| Manager | Everything in the outlet; masters and price lists; deletions; manages advisor, technician, accounts and viewer logins |
| Advisor | Customers, vehicles, job cards, estimates, approvals; collects payments |
| Technician | Only job cards assigned to them (through their staff record): reads them and the vehicle, updates status (in progress, on hold, awaiting parts, ready) and notes. No customer details, no billing |
| Accounts | Reads everything; invoices, payments, suppliers; job card amounts |
| Viewer | Reads everything, changes nothing |

**Adding people.** Owners and managers invite staff from the Team page by mobile number or email. The invite becomes a membership the first time that person signs in. Link a technician's invite to their staff record so their assigned job cards show up. An outlet always keeps at least one owner.

**First owner and networks.** Nobody can invite the first owner, so use the script with the direct database connection:

```bash
DATABASE_URL=postgres://… npm run grant-access -- --workshop coimbatore --role owner --phone 9876543210 --name Karthik
# Put outlets in a network and add a head-office owner (they must have signed in once):
DATABASE_URL=postgres://… npm run grant-access -- --network drvyn --network-name "DRVYN network" --add-workshop coimbatore --role owner --phone 9876543210
```

**Supabase settings**

- Authentication → URL configuration: set the site URL to the deployed app and add `https://<app>/auth/callback` as a redirect URL.
- Authentication → Email templates → Magic link: include `{{ .Token }}` so the email shows the 6-digit code (the link alone also works when opened on the same device).
- Phone sign-in needs an SMS provider under Authentication → Providers → Phone (for India, a DLT-registered sender and template). Until then, staff can sign in by email.

## OKMechanic import

The importer reads the cleaned export (`customers.csv`, `vehicles.csv`, `work_orders.csv`, `service_lines.csv`, `part_lines.csv`, `parts_master.csv`, `services_master.csv`) and loads it in one transaction.

```bash
DATABASE_URL=postgres://… npm run import:okmechanic -- \
  --data-dir /path/to/okmechanic-export/clean \
  --workshop-slug coimbatore --workshop-name "Coimbatore service center" \
  --dry-run          # drop this flag to commit
```

How it maps the data:

- **Customers** are merged by normalised 10-digit mobile. Numbers that aren't valid Indian mobiles are kept in `phone_raw` and flagged.
- **Vehicles** are keyed by normalised plate. Duplicate plates become one vehicle owned by the customer on its latest work order. Plates that don't match the Indian format are flagged for review. Makes map to the master through aliases; free-text models become unverified models for later cleanup. Every imported vehicle is VIN pending.
- **Work orders** become job cards. Invoice numbers restart each financial year in OKMechanic, so a job card is keyed on invoice no., date and plate. The RO number comes from the service lines. The export's summary rows (blank ref) are skipped.
- **Service and part lines** become billed job card lines. Service lines match on invoice no. and order date. Part lines match through the invoice no. and invoice date on the service lines, then fall back to the latest work order with that invoice no. on or before the line's date.
- **Invoices and payments.** Each invoiced work order gets an invoice, and the amount received becomes one `legacy_import` payment.
- **Anything doubtful** goes to `import_issues` for an owner or manager to review rather than being dropped silently.

Re-running is safe: masters, customers, vehicles and job cards are upserted on their OKMechanic reference (a VIN captured since is never overwritten); imported lines, invoices and payments are rebuilt. The JSON report goes to `import-reports/`, which is git-ignored because it contains customer details. **Never commit the export or the reports.**

Result on the 19 Dec 2026 export (local Postgres): 3,773 job cards, 2,691 vehicles, 2,018 customers, 19,966 lines, 3,673 invoices and 247 issues to review, in about 2 seconds.

## Screens

| Path | Who | What |
| --- | --- | --- |
| `/vehicles` | Office roles | One search box: plate (any part), mobile (any part), name or VIN |
| `/vehicles/new` | Owner, manager, advisor | New owner (merged by mobile) and vehicle; VIN required, checked live (length, no I/O/Q, check digit as a warning), camera scan where the browser reads barcodes |
| `/vehicles/[id]` | Office roles | Vehicle profile: VIN capture for imported cars, owner, odometer and due dates, and the service history from every outlet in the network (amounts only for your own outlet) |
| `/vehicles/[id]/check-in` | Owner, manager, advisor | Odometer, fuel, complaint, walk-around photos, belongings, WhatsApp consent, customer signature; opens a job card |
| `/jobs/[id]` | Office roles, assigned technician | Check-in record of the job card |
| `/customers/[id]` | Office roles | Customer contact details and their vehicles |
| `/jobs/[id]` (billing) | Office roles | Status buttons, estimates (add from the parts and labour masters, send on WhatsApp, record the answer), work and parts to bill, GST invoice, payments. Technicians see the work to do without prices |
| `/approve/[token]` | The customer, no sign-in | Approve or decline each estimate line |
| `/invoices/[id]` | Office roles | Printable A4 tax invoice with HSN/SAC tax summary and amount in words |
| `/billing` | Office roles | Unpaid, today's and all invoices; cars ready or delivered without an invoice |
| `/billing/settings` | Owner | GSTIN, address, invoice prefix, UPI, bank details and terms printed on invoices |
| `/parts` | Office roles | Parts and labour price lists; managers edit, managers and accounts record stock received or counted |

Photos are shrunk to 1600 px JPEGs on the phone before upload and go straight to Storage; dates and times show in IST.

## Not yet built

Drag-and-drop status board, technician assignment, automatic WhatsApp/SMS sending (needs a DLT-registered sender; today the advisor sends the approval link from their own WhatsApp), e-invoicing (IRN, only needed above ₹5 crore turnover), supplier purchases and insurance claims (phase 2).

## CRM (follow-ups)

`/follow-ups` is the front desk's call list. Nothing is sent automatically: each follow-up has a call button and, where the customer said yes to reminders (or opted in to WhatsApp updates at check-in), a WhatsApp click-to-chat and email link with the message already written. Bulk SMS waits for a DLT-registered sender.

- **Today**: service due within 7 days or up to 30 days overdue, a check-in call 3 days after delivery (jobs opened in Carage), insurance expiring within 30 days and PUC within 15. The page tops the queue up each time the front desk opens it; a reminder is never added twice.
- **Service due**: cars due in the next 30 days or up to 60 days overdue, plus renewals. The due date is 6 months or 10,000 km after the last service (whichever comes first, using each car's own km per day), or the date typed on the vehicle when it is sensible.
- **Lapsed customers**: no visit in 6 to 12, 12 to 18 or 18+ months, biggest spenders first, with "Add to follow-ups".
- **Customer profile**: visits, spend, dues, next service per car, follow-ups, consent (DPDP log), notes and every call or message.

Outcomes: "Stop reminders" logs the customer's no and cancels their other reminders; "Car sold" takes the car off the lists. The intervals are per outlet (`workshops.crm_service_interval_months`, `crm_service_interval_km`, `crm_followup_after_days`).
