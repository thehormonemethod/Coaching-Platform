# Coaching platform: notes for Claude

Owner: Sammie (non-technical coach). Live site: https://app.thehormonemethod.com.au (the old thehormonemethodcoachingplatform.netlify.app address still works)
Supabase project ref: zwfhrojonpvmyqdnwhwi. Netlify deploys every push to `main` (Personal plan, 1,000 credits a month; each production deploy costs 15). If the monthly credits run out, production deploys show "Skipped" and the live site stays on the last version.

## How changes ship (Sammie's rule)
1. Design ideas go into the clickable preview artifact first ("Coaching platform preview", https://claude.ai/artifact/DYvV8x4GCsi8zZDBvf4wyL).
2. Once approved, build on a branch and open a PR; share Netlify's deploy preview link for her to try.
3. Merge to `main` (goes live) only after she says so.
Database changes: Sammie runs SQL in the Supabase SQL editor herself; give her a ready-to-paste migration and keep `supabase/schema.sql` the full current schema.

## Stack
React + Vite PWA (`src/`), Supabase (auth, Postgres with RLS, storage), Netlify functions (`netlify/functions`).
Brand: Sammie Marfell design system (greige, white, mauve, navy, beige; pinks retired, browns set aside; Fraunces/DM Sans). Australian English, no em dashes in copy.
Stages: 1 core (done), 2 workouts/meal plans/nutrition logging, 3 Stripe, onboarding automations, challenges, community.

## Netlify environment variables (values live only in Netlify, never in chat or code)
- VITE_SUPABASE_URL, VITE_SUPABASE_ANON_KEY, SUPABASE_SERVICE_ROLE_KEY
- VAPID_PUBLIC_KEY / VITE_VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY (push notifications)
- RESEND_API_KEY (invite and welcome emails from sammie@thehormonemethod.com.au; optional EMAIL_FROM, REPLY_TO_EMAIL)
- STRIPE_SECRET_KEY (sk_live_…, Stripe only shows it once), STRIPE_WEBHOOK_SECRET (whsec_…). Webhook destination: events from "Your account" (not Connected accounts), snapshot payload, URL <site>/.netlify/functions/stripe-webhook, events checkout.session.completed, invoice.payment_failed, customer.subscription.deleted. Zapier is also connected to her Stripe; leave it alone. If a webhook is missed, the Finish setup button on an invite checks Stripe and sets the client up.
- OURA_CLIENT_ID / OURA_CLIENT_SECRET and WHOOP_CLIENT_ID / WHOOP_CLIENT_SECRET (wearables; redirect URI <site>/.netlify/functions/wearable-callback). A Connect button only shows once its pair is set.
- GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET (Sammie's Google Calendar for call booking; redirect URI <site>/.netlify/functions/google-callback, one per address including each test link). The Google app must be "In production", or Google signs out after 7 days.
- HEALTH_SHORTCUT_URL (optional): the iCloud link to Sammie's "Send to Sammie" Apple Health Shortcut, which posts to <site>/.netlify/functions/wearable-push.
New variables only take effect after the next deploy. Each variable needs scope Functions and a value for every deploy context (Production and Deploy Previews), or test links can't see it.

## Call booking
Invite only: clients never see a booking button unless Sammie sends an invite (Calendar page). `src/lib/booking.ts` works out free times for app and server; event details from Google only ever go to Sammie. If Google can't be read, no times are offered.

## Claude connector (look only)
Claude reads check-ins through a custom connector at <site>/mcp (`netlify/functions/mcp.mts`). Sammie approves it at /connect-claude and disconnects it in Settings. It only works once migration 020 has been run. Keep it look only unless Sammie asks: `netlify/lib/checkins.mts` uses the server key, which skips the database's rules, so every lookup must start from the coach's own clients. A connection made on a test link works only on that link, and test links use real client data. "Accountability" means a form with that word in its name, or an extra check-in after the main one for that period.

## Test links can lag one push behind
Netlify sometimes builds a PR's deploy preview from GitHub's merge ref before it has caught up, so the test link serves the previous commit even though the status says success. After a push, check the deployed /index.html asset names against a local build; if stale, the next real push fixes it.

## "View their app" (the eye icon)
The coach sees a client's app at `/view-as/<client id>` inside a phone frame, signed in as herself (`src/lib/viewAs.ts`). Every change is turned away in `readOnlyFetch`. Two things to keep in mind when adding to the client app: anything that saves by itself on load (like marking messages read) must check `viewAs` first, and any query that relies on the database to hide rows needs the same filter for `viewAs`, because the coach can read more than the client. A function of ours that only looks something up needs adding to `READ_FNS`, or a page that calls it on load will keep redrawing.

## Progress photos
`src/lib/photos.ts` gathers every photo of a client: those sent with check-ins and weigh-ins (`checkins.photo_paths`) and those the coach adds. Coach-added ones have no table row: the file name in the `photos` bucket says it all, `<client id>/progress/<date>_<front|side|back>_<time>.jpg`. Client Home shows no weight or photos on purpose (Sammie's call); they live on `/progress`, behind the My progress button.
