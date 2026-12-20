# Coaching platform: notes for Claude

Owner: Sammie (non-technical coach). Live site: https://thehormonemethodcoachingplatform.netlify.app
Supabase project ref: zwfhrojonpvmyqdnwhwi. Netlify deploys every push to `main`.

## How changes ship (Sammie's rule)
1. Design ideas go into the clickable preview artifact first ("Coaching platform preview", https://claude.ai/artifact/DYvV8x4GCsi8zZDBvf4wyL).
2. Once approved, build on a branch and open a PR; share Netlify's deploy preview link for her to try.
3. Merge to `main` (goes live) only after she says so.
Database changes: Sammie runs SQL in the Supabase SQL editor herself; give her a ready-to-paste migration and keep `supabase/schema.sql` the full current schema.

## Stack
React + Vite PWA (`src/`), Supabase (auth, Postgres with RLS, storage), Netlify functions (`netlify/functions`).
Brand: Sammie Marfell design system (greige, white, mauve, navy, beige; pinks retired, browns set aside; Fraunces/DM Sans). Australian English, no em dashes in copy.
Stages: 1 core (done), 2 workouts/meal plans/nutrition logging, 3 Stripe, onboarding automations, challenges, community.
