# Year-Round Wishlist

Anonymous wishlists for the Netherlands. The same Flutter project serves web, Android and iOS. The Worker handles assets and JSON. Local development uses the same API with Node SQLite. No checkout or payment integration.

## Local setup

Target Node 24 with built-in TypeScript stripping and SQLite, Flutter 3.50.2 / Dart 3.14.2, Python 3 and Wrangler 4. Use a standard Flutter SDK with web artifacts installed. Run commands at repository root.

```sh
npm ci
npm run migrate:local
npm test
npm run lint
flutter pub get
npm run build
npm run dev
```

Open http://localhost:8787. The local adapter stores data in wishlist.sqlite and also initializes the schema on startup. It binds to loopback. Set LOCAL_ORIGIN to the exact browser origin without a trailing slash for port forwarding. Keep localhost as the hostname consistently. PUBLIC_ORIGIN defaults to https://wishlist.example. Copy only the generated /s/... path onto localhost and open it in a separate profile. For transfer testing keep /transfer and the entire fragment. A real device needs an authorized reachable HTTPS origin set as PUBLIC_ORIGIN, serving both app and API. For forwarding through a trusted TLS proxy set LOCAL_ORIGIN to its browser origin and forward to loopback on the configured port. The local adapter assumes a single trusted developer and uses a development rate secret. Never expose it publicly.

The local Node path has no npm runtime dependencies. The lockfile covers that path. Debian builds without native TS support can use system Babel core and plugin-transform-typescript via offline.cjs. Optional tooling requires registry access and is installed separately. Flutter top-level dependencies are pinned. The transitive Flutter lockfile and optional tool locks still need generating in a connected environment.

```sh
npm run tools
npm run typecheck
flutter analyze
flutter test
npx playwright install chromium
cp .dev.vars.example .dev.vars
# replace RATE_SECRET locally with a private random value
npm run migrate:d1
npm run dev:d1
```

Stop the Node server before starting Wrangler. In another terminal run `npm run smoke:web` and `npm run test:browser` against Wrangler. The browser test uses three contexts and jsQR on downloaded SVGs. Node tests use temporary SQLite files and mocked fetch. No live retailer credentials are needed. The lint script checks syntax. The type checker is separate.

## Android and iOS

Run `python3 native/setup.py` once before the first native build. It creates stock Flutter Android and iOS projects in a temporary directory, copies them into missing platform directories and installs the Kotlin and Swift share handlers. It refuses to overwrite an existing project. Keep the generated projects for subsequent builds. The iOS template uses AppDelegate lifecycle. Check compatibility with your Xcode and Flutter template before distribution. Set your own application IDs, signing team and release keys outside version control. Install Android SDK and JDK, or Xcode and CocoaPods on macOS, and check `flutter doctor`. Enable Keychain Sharing for Runner with the app's own access group. Run `flutter pub get` again.

```sh
flutter build apk --release --dart-define=WISHLIST_ORIGIN=https://your-domain.example
flutter build ios --release --dart-define=WISHLIST_ORIGIN=https://your-domain.example
```

Android accepts ACTION_SEND text/plain. The browser PWA needs HTTPS or localhost. In a supporting Android browser choose Install app from its menu, launch once and then share a product URL to it. Navigation requires network access. iPhone and iPad users can create **Save to Wishlist** in Shortcuts. Enable Show in Share Sheet, set input to URLs, URL Encode Shortcut Input, use a URL action with https://<service-host>/import?url= followed by the encoded variable, then Open URLs. For the native client use yearroundwishlist://import?url= instead. Paste remains available. Native cookies are stored separately per origin in encrypted Android preferences or iOS Keychain.

## Configuration and databases

### Render with Supabase

Create a Render Web Service from this repository using the Docker runtime. Choose the Free instance type for a hobby deployment and set the health check path to `/`. The included `onrender.com` URL is available to the server through `RENDER_EXTERNAL_URL`. Set `PUBLIC_ORIGIN` to the canonical HTTPS origin if you add a custom domain.

Set `DATABASE_URL` to the Supabase session pooler URL using the restricted `wishlist_worker.<project-ref>` login on port 5432. Set `DATABASE_CA_CERT` to the PEM certificate from Supabase Database Settings and `RATE_SECRET` to a private random value of at least 32 characters. Add these values in Render's environment settings. The Docker build compiles Flutter and the production Node server serves the web assets and API together.

### Cloudflare Workers

Copy wrangler.toml into an ignored wrangler.production.toml. Replace placeholders, remove LOCAL_ORIGIN for production and supply a high entropy RATE_SECRET using a secret binding. Use a single HTTPS PUBLIC_ORIGIN without a path. Disable request URL logging, analytics and body capture at every proxy and observability layer. Do not retain transfer fragments, cookies, recovery codes, personal notes or network identifiers in logs. Keep private configuration, SQL exports and database files outside the checkout.

* D1 uses binding DB and migrations/001.sql. The local placeholder ID must be replaced with the intended database ID for a remote configuration. Rehearse migrations against an isolated copy first.
* Supabase uses `psql -X -v ON_ERROR_STOP=1 -f postgres.sql` as administrator on an empty database. Set the wishlist_worker password interactively using psql's \password command. Exclude wishlist from exposed Data API schemas, revoke any inherited grants, and verify anonymous and authenticated API roles cannot access it. Use only the worker login in Hyperdrive. Configure query caching **off**, verify the role search path is wishlist through the actual connection and use TLS. Replace the D1 block with wrangler.pg.example.toml's binding. Install pg via the tools script before bundling.
* The same SQL schema is used on both engines. Every application write batch checks a global revision in rate_limits. A stale writer triggers a constraint rollback and rereads state. Preserve the revision row during maintenance. This serializes mutations and limits throughput. Run competing-write and maximum-size restore tests on the selected binding before launch. The integration suite currently exercises SQLite only.

## Retailers

All switches default off. See .dev.vars.example for exact keys. BOL_SEARCH_ENABLED needs BOL_CLIENT_ID and BOL_CLIENT_SECRET. BOL_AFFILIATE_ENABLED needs BOL_SITE_ID. AMAZON_SEARCH_ENABLED needs AMAZON_CLIENT_ID, AMAZON_CLIENT_SECRET, AMAZON_AFFILIATE_ENABLED and AMAZON_PARTNER_TAG. The native client sends X-Native and also needs NATIVE_RETAILER_SEARCH_ENABLED. This header is a client feature gate, not application attestation. Keep credentials server-side. Explicit review can fetch canonical product HTML even when catalog search is disabled.

The adapters were written against mock contracts. Before enabling any switch, verify current official bol Marketing Catalog v1 and partner click specifications, Amazon Creators API endpoint, Login with Amazon scope, authorization headers, resource names, issued Special Links, required attribution, quotas and disclosure language. Obtain approval for the exact destination domain and unlisted user-generated pages, plus separate native app approval where applicable. Keep search and tagging off if approval or contract checks are outstanding.

## Recovery drills

A portable wishlist-backup-v1.json contains notes and bought status. It restores copies with new links. Keep it private. Recover original browser ownership with a recovery code. A private transfer QR adds a device for the owner and can be claimed once in five minutes.

Operator snapshots preserve all six tables, including live access. Restrict access, encrypt at rest and in transit, audit restores and expire snapshots on a defined schedule. Rehearse on isolated infrastructure with fixture credentials. Pause writes, record a timestamp and row counts, and take a fresh snapshot before a cutover.

1. For a D1 drill use `wrangler d1 time-travel info NAME --timestamp TIMESTAMP` to record a bookmark on an isolated database. Make a fixture change and use `wrangler d1 time-travel restore NAME --bookmark BOOKMARK` on that drill database only. Verify fixture access and row counts. Time Travel rewinds the database and can revive revoked credentials.
2. Export with `wrangler d1 export NAME --remote --output=/restricted/export.sql`. Rehearse restoration with `wrangler d1 execute EMPTY_DRILL --remote --file=/restricted/export.sql` on a separate empty drill target. For SQLite conversion load a trusted export into a new file using `sqlite3 /restricted/source.sqlite < /restricted/export.sql`. For local SQLite take a consistent snapshot with SQLite's .backup command.
3. For Supabase create the empty schema as above. Run `umask 077`, then `python3 convert.py /restricted/source.sqlite > /restricted/import.sql` and `psql -X -v ON_ERROR_STOP=1 -f /restricted/import.sql` on the isolated target. The converter checks foreign keys and emits transactional COPY statements, preserving live IDs, digests, epochs, expiry times and reservation holders. The target must be empty except for the initial revision. For subsequent PostgreSQL drills use restricted pg_dump and pg_restore snapshots with the worker role provisioned separately.
4. Compare counts for owners, sessions, lists, gifts, transfers and rate_limits. Check ordering, a known authorized browser, an unrelated browser, an existing guest URL and reservation, and fixture recovery and transfer replay. Use disposable fixtures for consuming credentials. Reconcile deletions and revocations since the snapshot. Switch the binding only after verification, keep the old store read-only until rollback is no longer needed, then resume writes on one store.

## Device checklist

- Check Android PWA and native cold and warm shares, iOS Shortcut and cold and warm custom URLs. Verify that nothing saves before confirmation.
- Export and reimport JSON using Files. Save recovery text and both QR SVGs. Check cancellation and invalid files.
- Scan the guest QR with a stock camera in another browser. Race two reservations, release, declare bought, rotate, revoke and check old QR failure.
- Scan a private transfer. Verify that preview does nothing, confirmation adds a session, replay fails and the sender remains signed in. Test cancellation, timeout and recovery rotation.
- Check keyboard focus, dialog escape, screen-reader labels, enlarged text, narrow landscape screens, blocked images and offline retry.

## Verification limits

This workspace ran Node 22.22.1 with the Babel fallback. SQLite tests and fixture-based Worker checks ran locally. Flutter, Chromium, native builds, D1, PostgreSQL, Hyperdrive, provider contracts and physical devices still need verification. No deployment is part of these instructions.
