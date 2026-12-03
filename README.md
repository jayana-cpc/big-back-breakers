# Big Back Breakers

Big Back Breakers helps Berkeley students choose a restaurant. Ask in your own words, compare options, or follow up with a new constraint. GPT-5 mini uses a curated Firestore catalog to answer. The catalog only supports facts that have been recorded, so the app may ask a question or tell you that it cannot verify current hours or availability.

## Develop

Use Node.js 22 or newer.

```sh
npm ci
npm --prefix functions ci
npm test
npm run build
npm run dev
```

The development frontend calls the deployed Firebase function by default. To use emulators, start Auth, Functions, and Firestore with `firebase emulators:start --config firebase.emulator.json --project demo-bbb --only auth,functions,firestore`. Start Vite with `VITE_USE_EMULATORS=true npm run dev`. For model calls in the emulator, supply `OPENAI_API_KEY` through the ignored `functions/.secret.local` file. Seed the emulator via its Admin SDK or UI before testing chat.

The independent local Firestore rules check uses a demo project:

```sh
firebase emulators:exec --only firestore --config firebase.emulator.json --project demo-bbb 'node catalog/check-rules.mjs'
```

## Prepare Firebase

1. In project `crup-project`, confirm Firestore is available, enable Anonymous Authentication, and add `jayana-cpc.github.io` to Authentication's authorized domains. Visitors need no sign-up. Cloud Functions requires Firebase Blaze billing.
2. Use the Firebase Console to create documents in `bbbRestaurants`. Verify each record against a published source first. Candidate venues to research include Yogurt Park, Top Dog, and Sliver Pizzeria. The field layout below shows example values only.

   | Field | Type | Example |
   | --- | --- | --- |
   | `name` | string | Demo Restaurant |
   | `neighborhood` | string | Southside |
   | `sourceUrl` | string | https://example.com/menu |
   | `verifiedOn` | string | Calendar date in YYYY-MM-DD format |
   | `menu` | array of maps | `[{ "name": "Spicy tofu", "tags": ["spicy", "vegetarian"], "priceCents": 950 }]` |
   | `notes` | string, optional | Source-supported details useful for picking a venue |

   The app can read up to 500 restaurants. Omit prices or details you cannot verify. Test that the catalog includes meaningful coverage for the demo prompts.
3. Review the project's deployed Firestore rules. Merge the `bbbRestaurants` match from `catalog/emulator.rules` with the existing rules if public catalog reads are desired. The function reads with the Admin SDK. Check that other rules cannot grant browser writes to the catalog or client access to `bbbInternal`. That collection holds the daily request counter. The separate emulator rules file is for local verification and is excluded from Firebase deployment.
4. With Firebase CLI access, store the OpenAI key in Secret Manager and deploy the function:

   ```sh
   firebase functions:secrets:set OPENAI_API_KEY --project crup-project
   firebase deploy --only functions:restaurantChat --project crup-project
   ```

The key stays server-side. The app sends the recent chat and catalog to OpenAI for each reply and does not save conversation history in Firestore. The site uses anonymous Firebase sessions and a shared limit of 200 model requests per UTC day.

## Import the Berkeley listings

The included `catalog/berkeley.json` contains 311 Berkeley listings. The two sources are a [May 2026 directory sample](https://github.com/Beamstation-Datasets/all-restaurants-in-berkeley-california-us-sample-440696) and a [historical Berkeley restaurant inspection export](https://github.com/ninopierre/berkeley-restaurant-inspections/blob/1ed9f7da0a1832a330c7960c913641949d1b643d/Restaurant_Inspections.csv). Archived categories come from words in business names. The file makes no claims about current hours, menu items, or prices.

From the repository root, with the Google Cloud CLI installed, sign in to Application Default Credentials using an account with write access to Firestore:

```sh
npm --prefix functions ci
gcloud auth application-default login
node functions/seed-catalog.js catalog/berkeley.json --apply
npx firebase-tools deploy --only functions:restaurantChat --project crup-project
```

The importer skips existing document IDs. Omit `--apply` to validate the file locally. Deploy the updated function so it can read the larger catalog and recommend venue-level leads.

## Publish on GitHub Pages

Commit the app to the repository's `main` branch. In **Settings → Pages**, select **GitHub Actions** as the source. The workflow tests, builds, and deploys the frontend. The relative asset base supports a repository Pages URL. A private repository requires a GitHub plan that supports Pages for private repos. Confirm the site's intended visibility before enabling it.

Once Firebase and Pages are deployed, open the published site and verify that:

- “Where can I get froyo?” returns a sourced match when the catalog includes one.
- A follow-up like “Which of those works for a group?” uses the prior answer and acknowledges missing group information.
- “Find me spicy dishes under $10” only shows matches with a known item price below $10.
- A question about live hours reports the missing data.
