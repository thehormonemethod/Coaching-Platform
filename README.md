# Sammie Coaching platform

Coach portal (desktop) and client app (phone, installable) in one site.

- **Front end:** React + Vite, installable on phones (PWA) with push reminders.
- **Data, logins and files:** Supabase. Schema and privacy rules: `supabase/schema.sql`.
- **Hosting and server jobs:** Netlify. Functions in `netlify/functions`:
  - `create-client`: coach adds a client login
  - `reset-password`: coach sets a new password for a client
  - `notify`: phone notifications for messages, reviews, new check-ins and protocols
  - `reminders`: hourly job, check-in reminders 6pm the day before and 8am on the day (client's time zone)

## Stage 1 (Core) includes
Client logins with private areas, per-client coach dashboard, weekly check-ins (custom forms, photos, coach reviews),
reminders, habits, protocols with history, messaging with attachments, measurements and progress, coach notes,
tasks and an overview dashboard.

## Later stages
New tables hang off `profiles(id)`: programs/workouts/logs and meal plans/macros/food logs (stage 2),
Stripe subscriptions, onboarding automations, challenges and community (stage 3).

## Set up
1. Supabase: new project, then SQL Editor, paste `supabase/schema.sql`, Run.
2. Netlify: import this repo, add the variables in `.env.example`, deploy.
3. Open the site, choose “First time setting up? (coach only)” and create the coach login. The first account is the coach.
4. Supabase > Authentication > Sign In / Providers: turn off “Allow new users to sign up”. Clients are added from inside the app.

Local dev: `npm install`, put the variables in `.env.local`, `npm run dev`.
