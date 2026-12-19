import AxeBuilder from '@axe-core/playwright'
import { test, expect } from '../fixtures/test'
import { SESSION_COOKIE } from '../fixtures/session'
import { STUB_BACKEND, STUB_SESSION, startStubBackend, stubSession, type StubBackend } from '../fixtures/stubBackend'

/**
 * /mine-oplysninger: the citizen's own data (GDPR art. 15 and 17).
 *
 * Runs against a stub backend (E2E_STUB_BACKEND) with the portal switched on
 * (NUXT_PUBLIC_PRIVACY_PORTAL_ENABLED=true), so it needs neither Drupal nor
 * a MitID login: the session cookie is added to the page's API calls.
 */
const SCREENSHOT_DIR = process.env.SCREENSHOT_DIR
const WCAG_AA_TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']

const OVERVIEW = {
  data: {
    cases: [
      { case_id: 41, title: 'Merudgifter til Emil', case_type: 'merudgifter', status: 'afgoerelse', status_label: 'Afgjort', afgoerelse_type: 'afslag', afgoerelse_date: '2026-11-02', klagefrist: '2026-11-30' },
      { case_id: 42, title: 'Skoleskift for Emil', case_type: 'skoleskift', status: 'lukket', status_label: 'Lukket', afgoerelse_type: 'medhold', afgoerelse_date: '2026-10-01', klagefrist: null },
    ],
    lookups: [
      { time: '2026-11-01T09:15:00+01:00', register: 'CPR Familie+', purpose: 'Merudgifter: børn og forældremyndighed', legal_basis: 'Serviceloven § 41' },
    ],
  },
}

async function scan(page: any) {
  const { violations } = await new AxeBuilder({ page }).withTags(WCAG_AA_TAGS).analyze()
  expect(violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`)).toEqual([])
}

let stub: StubBackend

test.describe('Dine oplysninger', () => {
  test.skip(!STUB_BACKEND, 'set E2E_STUB_BACKEND; the server under test needs NUXT_PUBLIC_PRIVACY_PORTAL_ENABLED=true')
  test.describe.configure({ mode: 'serial' })

  test.beforeAll(async () => {
    stub = await startStubBackend(({ url, method, authorization, body }) => {
      if (authorization !== `Bearer ${STUB_SESSION}`) return { status: 401, json: { error: 'expired' } }
      if (url === '/api/mitid/session') return { status: 200, json: stubSession() }
      if (url === '/api/privacy/overview') return { status: 200, json: OVERVIEW }
      if (url === '/api/privacy/export') return { status: 200, json: { data: OVERVIEW.data } }
      if (url === '/api/privacy/erasure' && method === 'POST') {
        const caseId = JSON.parse(body).case_id
        return { status: 200, json: { data: caseId === 42 ? { outcome: 'purged', refusal: null } : { outcome: 'refused', refusal: 'unjournalised' } } }
      }
      return undefined
    })
  })

  test.afterAll(async () => {
    await stub.close()
  })

  test('without a login the page asks for MitID and fetches nothing', async ({ page }) => {
    stub.clear()
    await page.goto('/mine-oplysninger', { waitUntil: 'networkidle' })
    await expect(page.locator('h1')).toHaveText('Dine oplysninger')
    await expect(page.getByRole('heading', { name: 'Log ind for at se dine oplysninger' })).toBeVisible()
    await expect(page.getByTestId('privacy-login')).toBeVisible()
    await expect(page.getByTestId('privacy-cases')).toHaveCount(0)
    expect(stub.seen.filter((s) => /\/api\/(privacy|mitid)\//.test(s.url))).toHaveLength(0)
    await scan(page)
  })

  test('a signed-in citizen sees cases and lookups, gets a copy, and asks for erasure', async ({ page, context }) => {
    // The browser refuses a Secure __Host- cookie on the plain-HTTP test
    // origin, so the session cookie is added to the page's own API calls.
    await context.route('**/api/session/**', async (route) => {
      const response = await route.fetch({ headers: { ...route.request().headers(), cookie: `${SESSION_COOKIE}=${STUB_SESSION}` } })
      await route.fulfill({ response })
    })
    await page.goto('/mine-oplysninger', { waitUntil: 'networkidle' })

    const cases = page.getByTestId('privacy-cases')
    await expect(cases.locator('tbody tr')).toHaveCount(2)
    await expect(cases).toContainText('#41 Merudgifter til Emil')
    await expect(cases).toContainText('afslag, 2. november 2026')
    await expect(cases).toContainText('30. november 2026')
    await expect(page.getByTestId('privacy-lookups')).toContainText('CPR Familie+')
    await expect(page.getByTestId('privacy-lookups')).toContainText('Serviceloven § 41')
    await expect(page.getByText(/artikel 20\) gælder ikke for kommunens sagsbehandling/)).toBeVisible()
    await scan(page)

    // A copy, as a file download.
    const [download] = await Promise.all([page.waitForEvent('download'), page.getByTestId('privacy-copy').click()])
    expect(download.suggestedFilename()).toBe('mine-oplysninger.json')

    // Erasure is asked for per case and confirmed first; cancel changes nothing.
    stub.clear()
    await page.getByRole('button', { name: 'Bed om sletning af sag 41' }).click()
    const confirm = page.getByTestId('privacy-confirm')
    await expect(confirm.getByRole('heading', { name: 'Vil du bede om at få sag 41 slettet?' })).toBeVisible()
    await expect(confirm).toBeFocused()
    await scan(page)
    await confirm.getByRole('button', { name: 'Fortryd' }).click()
    await expect(confirm).toHaveCount(0)
    expect(stub.seen.filter((s) => s.url === '/api/privacy/erasure')).toHaveLength(0)

    // Refused: the reason, the legal basis and where to complain; the case stays.
    await page.getByRole('button', { name: 'Bed om sletning af sag 41' }).click()
    await confirm.getByRole('button', { name: 'Ja, bed om sletning' }).click()
    const refused = page.getByTestId('privacy-erasure-refused')
    await expect(refused).toContainText('Vi kan ikke slette sag 41 nu')
    await expect(refused).toContainText('endnu ikke journaliseret')
    await expect(refused).toContainText('artikel 17, stk. 3, litra b')
    await expect(refused.getByRole('link', { name: 'datatilsynet.dk' })).toBeVisible()
    await expect(cases.locator('tbody tr')).toHaveCount(2)
    await scan(page)
    if (SCREENSHOT_DIR) await page.screenshot({ path: `${SCREENSHOT_DIR}/mine-oplysninger-refused.png`, fullPage: true })

    // Purged: confirmed on the page and gone from the list.
    await page.getByRole('button', { name: 'Bed om sletning af sag 42' }).click()
    await confirm.getByRole('button', { name: 'Ja, bed om sletning' }).click()
    await expect(page.getByTestId('privacy-erasure-purged')).toContainText('Sag 42 er slettet')
    await expect(cases.locator('tbody tr')).toHaveCount(1)
    await expect(cases).not.toContainText('#42')
  })
})
