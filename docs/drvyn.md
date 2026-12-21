# DRVYN, the app for vehicle owners

DRVYN lives in this repo under `/drvyn` and uses the same Supabase project as Carage. It is an installable web app (add to home screen); the workshop app is untouched by its service worker, which is scoped to `/drvyn/`.

Plan and mockups: "DRVYN owner app: v1 plan" doc and "DRVYN owner app v1 mockups" canvas.

## Screens

| Path | What it is |
| --- | --- |
| `/drvyn` | Sign in with mobile number or email (one-time code) |
| `/drvyn/invite/[token]` | Invite link a workshop sends on WhatsApp |
| `/drvyn/garage` | Cars and what's coming up |
| `/drvyn/cars/[id]` | One car: coming up, service history |
| `/drvyn/cars/[id]/plan` | Service plan: last done, next due, "cars like yours" |
| `/drvyn/cars/[id]/edit` | Odometer, insurance, PUC and battery dates; "I sold this car" |
| `/drvyn/cars/new` | Add a car by hand |
| `/drvyn/costs/[carId]` | Cost dashboard; `/add` to log fuel, charging or an expense; `/export` CSV; `/report` printable PDF |
| `/drvyn/book` | Request a service; status of requests |
| `/drvyn/account` | Reminders on or off, sign out |
| Carage `/bookings` | Advisors confirm or decline requests and check the car in |
| Carage customer page | "Invite to DRVYN" sends the invite link on WhatsApp |

## Who sees what

- An owner's login is linked to workshop customer records only by a confirmed sign-in with the same mobile number (or email), or by an invite link the workshop created. Typing a number plate never links anything.
- Owners never read workshop tables. `owner_garage()`, `owner_car_history()` and `owner_car_insights()` return only their own data.
- History shows the owner's own visits with amounts, an earlier owner's visits without amounts, and never visits by a later owner.
- "Cars like yours" figures are aggregates over the same model across all workshops, shown only when 5 or more cars back them.
- Fuel, expense and garage rows are the owner's alone (row-level security).

Tests: `supabase/tests/drvyn_test.sql` (run with `npm run db:test`).

## Setting it up

### 1. Database

Run these four files in order in Supabase → SQL Editor, each once:

1. `supabase/migrations/20261221090001_drvyn_owners.sql`
2. `supabase/migrations/20261221090002_drvyn_service_plan.sql`
3. `supabase/migrations/20261221090003_drvyn_costs.sql`
4. `supabase/migrations/20261221090004_drvyn_bookings.sql`

### 2. Email sign-in links

Email codes work as they do for staff. For the link in the email to bring owners back to DRVYN, Supabase → Authentication → URL Configuration → Redirect URLs must allow `https://app.caragecarcare.com/auth/callback**` (and the preview domain if you test there).

### 3. WhatsApp sign-in codes (optional, replaces SMS)

WhatsApp codes don't need a DLT-registered SMS sender.

1. In Meta Business Manager, verify the business and add a WhatsApp Business phone number (one not used in the WhatsApp app).
2. Create a message template of category **Authentication** named `drvyn_login`, language English, with a "Copy code" button. Wait for approval.
3. Create a permanent System User access token with `whatsapp_business_messaging`.
4. In Vercel, add environment variables:
   - `WHATSAPP_ACCESS_TOKEN`: the token
   - `WHATSAPP_PHONE_NUMBER_ID`: the phone number's ID (not the number itself)
   - `WHATSAPP_OTP_TEMPLATE`: `drvyn_login` (default)
   - `DRVYN_PHONE_CHANNEL`: `whatsapp` (only changes the wording "We sent a code on WhatsApp")
5. In Supabase → Authentication → Sign In / Providers, enable Phone. Then Authentication → Hooks → Send SMS hook → HTTPS, URL `https://app.caragecarcare.com/api/auth/send-sms`. Generate the secret and add it to Vercel as `SEND_SMS_HOOK_SECRET`. Redeploy.

From then on every phone sign-in code (owners and staff) goes out on WhatsApp.

## Service schedules

`service_schedule_items` holds a typical schedule by fuel type (oil every 10,000 km or 12 months, spark plugs at 40,000 km on petrol, and so on). These are general figures, labelled as such in the app. Add rows for a make or model (with `source = 'maker'`) from the maker's service booklet to override them; the most specific row wins.
