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

The key stays server-side. Chat sends the recent conversation and catalog to OpenAI. The app does not save conversation history in Firestore. The site uses anonymous Firebase sessions and a shared limit of 200 model requests per UTC day.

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

### Quick picks

Budget filters apply to listed item prices before tax and fees. Quick picks can use
the authenticated `restaurantPick` callable without consuming chat quota. The
frontend uses the same ranker and bundled catalog if the callable is unavailable.
Source-checked menus live in `functions/pilot-menus.json`. The bundled enrichment
contains 21 venues, 67 menu entries, and 56 listed prices checked on December 3,
2026. It supplements the historical listings locally and in both server callables,
including general AI chat. Firestore records with a nonempty, source-checked menu
take precedence over the bundle. Empty or unverified historical menus receive the
bundled details. Listings without verified
menus can appear as leads for requests that do not require item facts.

The saved catalog works for quick picks without Firebase credentials or an OpenAI
key. It includes Southside burgers under $20 (IB’s and Bongo Burger), pizza and
Mexican options on Northside, and Downtown pizza and Chinese options. Frozen
yogurt at Yogurt Park has no published price in its official source, so it appears
with **Any budget**, but is excluded from budget searches. Unsupported filter
combinations remain empty; buttons offer single-filter changes only when the
catalog contains a match. A filter changes only when you click its suggestion.

New menu evidence comes from [IB’s](https://ibscheesesteaks.com/best-burgers-berkeley/),
[Bongo Burger’s ordering menu](https://withbites.com/merchants/bongoburger),
[La Val’s](https://order.toasttab.com/online/lavals-pizza-1834-euclid-ave),
[La Burrita Euclid](https://withbites.com/merchants/laburritaeuclid),
[Tacos Sinaloa Telegraph](https://order.toasttab.com/online/tacos-sinaloa-telegraph-2384-telegraph-ave),
[Great China](https://www.greatchinaberkeley.com/dinner-1),
[Steve’s Korean BBQ](https://order.online/business/6261/store/7588),
[Yogurt Park](https://yogurtpark.com/),
[Super Duper](https://www.superduperburgers.com/menu/), and
[SLIVER Shattuck](https://order.toasttab.com/online/sliver-pizzeria-shattuck-2174-shattuck-ave).
Each enriched record retains its menu source and verification date. Prices are
the source’s listed item prices; ordering-channel prices and in-store prices may
differ. Meal totals, live availability, and allergy suitability are not verified.
Neighborhood tags identify the campus Southside and Northside areas and Downtown
from the recorded addresses; they are not distance or travel-time estimates.
Dish categories keep desserts and salads from matching a burger or pizza request.

Accept, reject, and undo are scoped to the current decision in the page. Reset
clears both the filters and the decision. The app does not send feedback events
to Firestore.

Deploy both callables after authenticating with the Firebase project:

```sh
firebase deploy --only functions:restaurantPick,functions:restaurantChat --project crup-project
```

For a demo, choose Spicy and Under $15, reject the first pick, undo, and then
accept a pick to open directions. Try the same prompt in a fresh chat. Run
`npm test` for ranking fixtures and `npm run build` for the production build.
The test suite checks the actual saved catalog against the reported Southside
burger search, all 192 quick-pick filter combinations, strict price caps,
unknown-price exclusion, rejection, and actionable filter suggestions. Some
combinations still lack evidence; menu coverage remains a curated subset of the
historical directory. Updating the frontend refreshes local saved picks; deploy
both callables above to update server recommendations and AI chat as well.

### Additional catalog coverage

All 311 historical listings were reviewed for category consistency; 39 records had
category spelling/case normalized without adding unsupported menu facts. Additional
source-checked records cover Smokehouse, GIOIA, Asha Tea House, Jupiter, Ippuku,
and Gather. Gather currently has venue details only: its retrieved catering menu
was not treated as an individual dining menu.

Published hours include their own source, check date, and Pacific timezone. Cards
show these schedules with a reminder to confirm before visiting. They are not live
open/closed status and may have holiday exceptions. Hours are forwarded to AI chat;
the local category search still cannot answer live availability questions.

Additional evidence: [Smokehouse](https://www.eatsmokehouse.com/),
[GIOIA Berkeley menu](https://www.gioiapizzeria.com/menus-berkeley),
[Asha locations](https://ashateahouse.com/pages/locations),
[Jupiter menu](https://www.jupiterbeer.com/menu/),
[Jupiter hours](https://www.jupiterbeer.com/),
[Ippuku](https://ippukuberkeley.com/), and
[Gather](https://gatherberkeley.com/menu).
Most historical directory entries still have no independently checked menu or
hours; their original source dates remain historical, not current verification.

### Sync enriched records into Firestore

The original seed importer skips existing IDs. To update historical records with
bundled menu details and published hours, use the dedicated sync instead:

```sh
node functions/sync-catalog.js # local preview; no credentials required
npm --prefix functions ci
gcloud auth application-default login
node functions/sync-catalog.js --apply
```

This targets `crup-project/bbbRestaurants` (or `demo-bbb` when
`FIRESTORE_EMULATOR_HOST` is set). It syncs only the 21 enriched record IDs,
preserves other documents, and keeps existing source-checked Firestore menus in
preference to bundled menus. Empty or historical menus receive the enrichment.
Deploy both callables after syncing so published hours are read and returned:

```sh
firebase deploy --only functions:restaurantPick,functions:restaurantChat --project crup-project
```
