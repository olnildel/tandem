# Tandem

A shared tracker for two people: workouts, steps and, at most once a week, weight. Each person logs from their own phone and both see the same statistics.

- **Log:** workouts (type, minutes, note), steps and the weekly weigh-in. Step back to fill in a forgotten day.
- **Us:** the week together, day by day, steps, the last 8 weeks, weight change since the start, and every day of the year as a dot.
- **Settings:** name, step goal, workout goal, invite link, sign out.

## How it is protected

The page itself is public, like any GitHub Pages site. The data is not in it: it lives in Cloud Firestore, and [`firestore.rules`](firestore.rules) decide on Google's side who gets in. The first account opens the space, the second joins with a one-time invite link, and after that every other account is refused. Each person can only change their own entries. The rules also hold weight to one entry per person per calendar week (Monday to Sunday); a typo can be fixed for 24 hours.

`src/config.js` holds the Firebase web config. Those values identify the project and are not secrets.

## Develop

`npm ci`, then `npm test` (calculations), `npm run test:rules` (access rules, needs Java 25) and `npm run build` (output in `dist/`).

To try it locally, run `npm run build:emulator`, `npx firebase-tools@16 emulators:start --project demo-tandem` and a static server on `dist-emulator/`.

Every push to `main` runs `npm test` and publishes to GitHub Pages. If you change `firestore.rules`, also paste them into Firebase console > Firestore > Rules.

Fonts: Doto and Geist Mono, both under the SIL Open Font License 1.1.
