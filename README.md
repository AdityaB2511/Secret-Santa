# Secret Santa

Private, full-stack Secret Santa application built with React, Vite, Supabase, and Bootstrap.

## Phase 1 status

The initial project shell includes:

- React and TypeScript with Vite
- React Router routes for dashboard and login
- Bootstrap 5.3 and Bootstrap Icons
- Mobile-first festive theme
- Public Supabase browser client
- Public environment variable template

## Local setup

1. Install Node.js 20 or newer.
2. Run `npm install`.
3. Copy `.env.example` to `.env.local`.
4. Add the public Supabase project URL and anon/publishable key.
5. Run `npm run dev`.

Never place the Supabase service-role key in an environment variable used by Vite or in frontend source.

## Supabase setup

1. Create a Supabase project.
2. Install the Supabase CLI.
3. Link the project with `supabase link --project-ref <project-ref>`.
4. Apply migrations with `supabase db push`.
5. Set Edge Function secrets:
   - `SUPABASE_URL`
   - `SUPABASE_ANON_KEY`
   - `SUPABASE_SERVICE_ROLE_KEY`
   - `ALLOWED_ORIGINS` (comma-separated exact browser origins; no trailing slash)
6. Deploy functions:
   - `supabase functions deploy public-signup`
   - `supabase functions deploy admin-participants`
   - `supabase functions deploy admin-settings`
   - `supabase functions deploy start-draw`
   - `supabase functions deploy reset-game`
   - `supabase functions deploy admin-cleanup`
   - `supabase functions deploy get-recipient`
   - `supabase functions deploy spin-wheel`

Supabase provides `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` automatically in Edge Functions. The deploy-time secret `SUPABASE_ANON_KEY` is the public key and may also be supplied in the function environment.

The `ALLOWED_ORIGINS` value must include the deployed frontend origin, for example `https://your-project.vercel.app`. Include `http://localhost:5173` only if you need local development against these deployed functions. Add any preview deployment origins you intend to use explicitly. The Edge Functions return CORS headers only for configured origins.

## Authentication model

Participants sign in with mobile number and password. The secure account creation function converts the normalized `+91` mobile number to a private synthetic email address (`91XXXXXXXXXX@secret-santa.local`) for Supabase password authentication. Only public/anon configuration is sent to the browser.

The public sign-up form creates participant accounts only. It never accepts a role, and the function checks that registration is open. The admin can close or reopen sign-ups from the admin dashboard. Sign-ups are limited to 25 attempts per IP per hour. Passwords are handled by Supabase Auth and are never written to application tables or logs. Mobile numbers are not verified by SMS, so public sign-up does not prove control of the number entered.

The `public-signup` Edge Function is configured with JWT verification disabled because it is callable before a user has signed in. It still validates all fields, checks the registration setting, applies the IP rate limit, and always assigns the participant role. Keep its deployment and the database rate-limit migration together.

Participant sign-in remains available while the app is closed. Admins schedule the opening time from the dashboard; participants see a live countdown and workflow instructions until then. Access opens automatically at `game_settings.participant_access_opens_at` (stored as a timestamp with time zone), and can also be opened immediately or closed again by an admin. A `NULL` opening time means participant access is closed. Admins are not blocked, and the access schedule is enforced by route guards, database row-level security, and participant Edge Functions.

Admins can also schedule or clear a separate Secret Santa draw countdown from **Game controls**. Participants see it on the dashboard, and at zero the admin must manually start the draw; the timer never starts it automatically. While the draw is being generated, open dashboards show an animated shuffle until the draw completes.

## Clearing participant data

The admin dashboard has two cleanup actions. **Reset game + food answers** clears all food questionnaire answers, assignments, reveals, snapshots, and the budget while preserving accounts, profiles, and delivery details. **Delete all non-admin accounts** permanently deletes non-admin Auth accounts and their participant data while preserving admin accounts and admin data; it resets the game, reopens registration, and leaves participant app access closed.

Both dashboard actions require registration and participant app access to be closed. The full account deletion also requires typing its confirmation phrase. The manual SQL script at `supabase/scripts/clear_non_admin_data.sql` remains available for emergencies; close registration and apply the scheduled participant access migration before running it in the Supabase SQL Editor.

For testing only, the Admin dashboard's **Add 5 test users** button creates five active accounts with generated login numbers, fake delivery details, and complete sample food answers. Their one-time passwords are shown to the admin, and they participate in the next draw alongside all other active users. Do not use the button for a real gift exchange.

The manual `supabase/scripts/fill_test_participant_data.sql` script remains available to fill blank profile and food-answer fields for existing participant accounts. It preserves non-empty values, excludes admins, and uses each participant's existing mobile number as their delivery contact. Its delivery addresses and food answers are fake; do not run it on data intended for an actual gift exchange.

After participant sign-in, participants with an incomplete profile are redirected to `/profile` until they provide their name and either a written delivery address plus city, state, PIN code, and delivery contact number, or an HTTPS delivery link. When a delivery link is used, the other delivery fields are optional. One-time share links may expire after 24 hours; recipients see the link only after their food choice is locked. Admin access is not blocked by this onboarding gate.

Signed-in admins can reset participant passwords from the Participants table; the new generated password is shown once and must be shared privately. An admin can reset their own password while signed in. If the sole admin is locked out, reset that account through the Supabase Auth Admin API.

The food questionnaire contains Everyday Love, Bucket List, Childhood Flashback, Guilty Pleasure, Sweet Surrender, and Never Ever. The recipient reveal game shuffles three unique choices from Everyday Love, Bucket List, and Childhood Flashback. Accepting choice one locks the game; rejecting it gives one guess from the participant list. A wrong guess incurs one dessert penalty. Rejecting choice two forces choice three; after locking the final choice, the participant is reminded to add one dessert and one beverage or side dish as penalties. The wrong-guess dessert counts toward that one dessert and does not stack. The recipient's Sweet Surrender answer is shown as optional dessert inspiration at choice three. Recipient identity and delivery details are revealed only after the final choice is locked. Choices and penalty requirements persist server-side. The food personality migrations remove the unused legacy My Personality column and use the six current answers.

## Initial admin

No public registration is provided. Create the first auth user and profile in SQL or with a one-time service-role script:

1. Create the auth user with the Supabase Dashboard or Admin API.
2. Insert the corresponding profile with `role = 'admin'`.
3. Insert a matching `participant_details` row.
4. Insert any required `food_preferences` row only after the admin participant submits it.
5. Sign in using the admin's normalized mobile number and assigned password.

Keep the initial password offline and regenerate it through the admin participant management function if needed.

## Available validation

- `npm run build`
- `npm run lint`

## Vercel deployment

1. Push the repository to GitHub and import it in Vercel.
2. Use the repository root as the project root. Vercel's Vite defaults should be:
   - Build command: `npm run build`
   - Output directory: `dist`
   - Install command: `npm install`
3. Add these environment variables in Vercel for the environments you will deploy:
   - `VITE_SUPABASE_URL`
   - `VITE_SUPABASE_ANON_KEY`
4. Deploy. `vercel.json` rewrites browser routes to `index.html`, so paths such as `/profile` continue to work after refresh.
5. After Vercel gives you the public deployment domain, add its exact origin to the Supabase `ALLOWED_ORIGINS` secret. The Vercel project dashboard URL is not the website origin; use the URL shown under the project's Domains section.
6. Set the deployed URL as the Supabase Auth Site URL. Redeploy after changing Vercel environment variables.
7. Deploy changes to Supabase separately with `supabase db push` and the `supabase functions deploy <function-name>` commands above. Vercel deploys only this frontend.