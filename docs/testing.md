# Testing

Playwright runs against a **production build** of the frontend, never the Nuxt dev server. That way it tests what deploys, including build-time problems the dev server skips.

## In CI (every pull request and main)

`.github/workflows/quality.yml` runs two jobs:

- **dependency audit:** `pnpm audit --prod --audit-level=high`. Advisories without a usable fix are listed in `package.json` under `pnpm.auditConfig.ignoreGhsas`. One is left: GHSA-vfj7-8cjw-p6xm in `braces`, which Nitro's build tooling pulls in through `globby`; it does not ship in `.output`. Re-check the list after each framework upgrade. The Nuxt 4 move (#98) took `@nuxtjs/i18n` to 10 and vue-i18n to 11, which closed the vue-i18n advisory, and the simple-git and node-forge entries went when those packages left the tree or were patched.
- **translations as HTML:** `pnpm run lint:v-html` fails when a template puts `$t()` output in `v-html`.
- **e2e smoke + axe:**
  - builds with `NUXT_SKIP_PRERENDER=1`, starts `node .output/server/index.mjs`, and runs the smoke specs and the axe suite (`tests/e2e/a11y`, WCAG 2.0 and 2.1 A + AA) in Chromium;
  - runs with no backend and no mock MitID, so the specs that need a logged-in persona skip themselves (`E2E_FULL_AUTH`);
  - runs `session-contract.spec.ts` against a stub backend the spec starts on `E2E_STUB_BACKEND`: cookie attributes, no session id in any response, the id sent to Drupal as a Bearer token only, a client `workflow_id` replaced, cross-site posts refused;
  - every demo spec imports `test` from `tests/fixtures/test.ts`, which fails a test when a request URL or a response body carries a session id;
  - uploads `test-results/` on failure.

- **performance budget:**
  - `pnpm run budget:bundle` compares the gzip size of the built client bundle with `performance-budget.json` (the measured size plus 10 percent). Raise a budget only in the change that needs it, with the reason.
  - `pnpm run budget:lighthouse` runs Lighthouse CI (`lighthouserc.json`) on the landing page, the demo hub, two scenarios and the contact page, three runs each, and fails on a median performance score under 80, LCP over 2.5 s or CLS over 0.1. Reports are uploaded as the `lighthouse-reports` artifact.
  - Locally the DDEV router owns port 3000, so start the build on another port and pass the URLs: `PORT=3077 node .output/server/index.mjs`, then `pnpm run budget:lighthouse --collect.url=http://127.0.0.1:3077/`. Under WSL, set `TMPDIR=/tmp` for that command, or Chrome's launcher leaves `C:\Users\...` profile folders in the working directory.

`build-check.yml` also builds the production Docker image.

`deploy.yml` runs when Quality finishes green on main, so a red audit, build or e2e run does not reach production.

## Locally, with the full backend (DDEV)

The full-auth specs log in with real mock-MitID personas and need the backend DDEV project and Keycloak running.

```bash
# DDEV serves a production build: rebuild after every change.
ddev exec "NUXT_SKIP_PRERENDER=1 pnpm run build" && ddev restart

# Everything, with logins (chromium).
BASE_URL=https://aabenforms-frontend.ddev.site:3001 E2E_FULL_AUTH=1 \
  pnpm exec playwright test --project=chromium --workers=1

# One scenario, with screenshots for material.
SCREENSHOT_DIR=/tmp/shots BASE_URL=https://aabenforms-frontend.ddev.site:3001 E2E_FULL_AUTH=1 \
  pnpm exec playwright test tests/e2e/demo-skoleskift.spec.ts --project=chromium
```

Personas: `freja.nielsen`, `lars.andersen`, `mikkel.jensen`, `sofie.hansen`, `birthe.jensen`, password `test1234`.

Many test logins inside one minute can hit the backend's rate limits (#142). Clear them locally with:

```bash
cd ../backend && ddev drush sqlq "DELETE FROM flood WHERE event LIKE 'aabenforms%'"
```

## Walking a deployed site

`E2E_REMOTE=1` runs the same full-auth specs against a deployed site, where no drush is at hand: the specs skip their seeding and database checks and assert what a visitor sees. Every scenario submits its form, so this creates demo cases on that site.

```bash
E2E_REMOTE=1 E2E_FULL_AUTH=1 BASE_URL=https://aabenforms.dk API_BASE=https://api.aabenforms.dk \
  pnpm exec playwright test tests/e2e/byggetilladelse-demo.spec.ts tests/e2e/demo-*.spec.ts tests/e2e/logout.spec.ts \
  --project=chromium --workers=1
```

- Klage and klage med fuldmagt both spend Birthe's appealable case. Run `drush aabenforms:demo:seed-klage-case --reset` on the server between them and after the walk.
- The skoleskift walk logs in as `skoleleder`; set `E2E_SKOLELEDER_PASSWORD` when it is not the demo default.

## What is covered

| Area | Specs |
|---|---|
| Front page, cookie banner, accessibility statement | `landing.spec.ts`, `cookies.spec.ts`, `a11y/` |
| Demo hub and every scenario | `demo-hub.spec.ts`, `byggetilladelse-demo.spec.ts`, `demo-*.spec.ts` |
| Logout, session handling | `logout.spec.ts`, `session-contract.spec.ts` |
| Citizen's own data, /mine-oplysninger (stub backend, needs `NUXT_PUBLIC_PRIVACY_PORTAL_ENABLED=true`) | `privacy-portal.spec.ts`, `session-contract.spec.ts` |
| Backend API contracts (protected forms refuse anonymous submits) | `workflows.spec.ts`, `specs/` |
| Caseworker inbox | `cases-inbox.spec.ts` |
| Screenshots for presentation material | `pitch-screens.spec.ts`, `school-family-*.spec.ts` |
