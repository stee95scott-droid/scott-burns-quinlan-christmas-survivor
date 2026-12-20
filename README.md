# SCOTT • BURNS • QUINLAN CHRISTMAS SURVIVOR

“11 enter. One survives. Nobody keeps their dignity.”

A mobile-first family game-show web app. The static client is hosted on GitHub Pages; private game state and answer checking live in a Supabase Edge Function backed by the free Supabase database tier.

## Status

This is an **incomplete implementation**, not the requested finished game. The client and Supabase-backed game flow are started, but:

- The bundled bank currently contains 24 questions, not the requested 1,000; all are multiple choice.
- Client updates poll the server every 1.8 seconds rather than using a real-time subscription.
- The game has not been deployed or tested across 11 devices, iPhone Safari, Android Chrome, reconnects, or a full final.
- No published game link exists yet. A Supabase project, Edge Function deployment, client anon-key configuration, and GitHub Pages setup are still required.

Do not treat this repository as a finished or ready-to-play game.

## Host setup (free tiers)

1. Create a Supabase project on its free plan.
2. Apply the SQL migration in `supabase/migrations`.
3. Deploy the `game` Edge Function in `supabase/functions/game` (for example, `supabase functions deploy game`).
4. Set `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` as Edge Function secrets. Never put the service-role key in the browser.
5. Add the Supabase project URL and **anon** key to `config.js`.
6. Enable GitHub Pages for this repository using **GitHub Actions**, then run the **Publish Christmas Survivor** workflow manually.
7. Open the published URL on the host's phone, create a room, and share the invite link/code. Contestants select their own named profile; Stan and Josiah can use separate profiles on a shared device.

The client uses the browser Web Audio API to synthesize original countdown notes, ticks, and game cues; it does not embed commercial Christmas recordings. Browsers require a user gesture before audio, so the host must tap **Create Lobby** to unlock it.

## Local preview

Serve this directory with any static web server and open `index.html`. The page layout can be previewed without a backend, but creating or joining a lobby requires the Supabase setup above.
