// Gives someone access before anyone in the outlet can invite them: the first
// owner of an outlet, or a head-office member of a network. Uses the direct
// database connection (service role), so run it only from a trusted machine.
//
//   # first owner of an outlet (accepted when they first sign in)
//   DATABASE_URL=postgres://... npm run grant-access -- --workshop coimbatore --role owner --phone 9876543210 --name Karthik
//
//   # create a network, put outlets in it, and make someone its head-office owner
//   DATABASE_URL=postgres://... npm run grant-access -- --network drvyn --network-name "DRVYN network" \
//     --add-workshop coimbatore --role owner --email owner@example.com
import { parseArgs } from "node:util";
import { Pool } from "pg";
import { parseSignInIdentifier } from "../src/lib/auth/identifier";
import { isRole } from "../src/lib/auth/roles";

const { values } = parseArgs({
  options: {
    workshop: { type: "string" },
    network: { type: "string" },
    "network-name": { type: "string" },
    "add-workshop": { type: "string", multiple: true },
    role: { type: "string", default: "owner" },
    phone: { type: "string" },
    email: { type: "string" },
    name: { type: "string" },
  },
});

function fail(message: string): never {
  console.error(message);
  process.exit(1);
}

async function main() {
  if (!process.env.DATABASE_URL) fail("Set DATABASE_URL.");
  const role = values.role;
  if (!isRole(role)) fail(`Unknown role ${role}.`);
  const id = parseSignInIdentifier(values.phone ?? values.email);
  if ((values.phone || values.email) && !id) fail("Give a valid --phone (Indian mobile) or --email.");

  const pool = new Pool({ connectionString: process.env.DATABASE_URL });
  const db = await pool.connect();
  try {
    await db.query("begin");

    if (values.workshop) {
      if (!id) fail("Give --phone or --email for the person to invite.");
      const ws = await db.query("select id from public.workshops where slug = $1", [values.workshop]);
      if (!ws.rowCount) fail(`No outlet with slug ${values.workshop}.`);
      await db.query(
        `insert into public.workshop_invites (workshop_id, phone, email, role, display_name) values ($1, $2, $3, $4, $5)`,
        [ws.rows[0].id, id.kind === "phone" ? id.phone : null, id.kind === "email" ? id.email : null, role, values.name ?? null],
      );
      // If they have signed in before, turn the invite into a membership now.
      const user = await db.query(
        id.kind === "phone"
          ? `select id from auth.users where right(regexp_replace(coalesce(phone, ''), '[^0-9]', '', 'g'), 10) = $1`
          : `select id from auth.users where lower(email) = $1`,
        [id.kind === "phone" ? id.phone : id.email],
      );
      if (user.rowCount) {
        await db.query(
          `insert into public.workshop_members (workshop_id, user_id, role, display_name) values ($1, $2, $3, $4)
           on conflict (workshop_id, user_id) do update set role = excluded.role`,
          [ws.rows[0].id, user.rows[0].id, role, values.name ?? null],
        );
        await db.query(
          `update public.workshop_invites set accepted_at = now(), accepted_by = $2
           where workshop_id = $1 and accepted_at is null and (phone = $3 or email = $4)`,
          [ws.rows[0].id, user.rows[0].id, id.kind === "phone" ? id.phone : null, id.kind === "email" ? id.email : null],
        );
        console.log(`${values.phone ?? values.email} is now ${role} of ${values.workshop}.`);
      } else {
        console.log(`Invited ${values.phone ?? values.email} as ${role} of ${values.workshop}; it applies at their first sign-in.`);
      }
    }

    if (values.network) {
      const org = await db.query(
        `insert into public.organizations (slug, name) values ($1, $2)
         on conflict (slug) do update set name = coalesce($3, public.organizations.name) returning id`,
        [values.network, values["network-name"] ?? values.network, values["network-name"] ?? null],
      );
      const orgId = org.rows[0].id;
      for (const slug of values["add-workshop"] ?? []) {
        const res = await db.query("update public.workshops set organization_id = $1 where slug = $2", [orgId, slug]);
        if (!res.rowCount) fail(`No outlet with slug ${slug}.`);
        console.log(`Outlet ${slug} is in network ${values.network}.`);
      }
      if (id) {
        if (!["owner", "manager", "viewer"].includes(role)) fail("Network roles are owner, manager or viewer.");
        const user = await db.query(
          id.kind === "phone"
            ? `select id from auth.users where right(regexp_replace(coalesce(phone, ''), '[^0-9]', '', 'g'), 10) = $1`
            : `select id from auth.users where lower(email) = $1`,
          [id.kind === "phone" ? id.phone : id.email],
        );
        if (!user.rowCount) fail("That person hasn't signed in yet. Ask them to sign in once, then run this again.");
        await db.query(
          `insert into public.organization_members (organization_id, user_id, role) values ($1, $2, $3)
           on conflict (organization_id, user_id) do update set role = excluded.role`,
          [orgId, user.rows[0].id, role],
        );
        console.log(`${values.phone ?? values.email} is ${role} of network ${values.network}.`);
      }
    }

    if (!values.workshop && !values.network) fail("Pass --workshop or --network. See the comment at the top of this file.");
    await db.query("commit");
  } catch (err) {
    await db.query("rollback");
    throw err;
  } finally {
    db.release();
    await pool.end();
  }
}

main().catch((err) => fail(err instanceof Error ? err.message : String(err)));
