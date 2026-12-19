import { test, expect } from '@playwright/test'
import { SESSION_COOKIE, SESSION_ID_PATTERN } from '../fixtures/session'
import { STUB_BACKEND, STUB_SESSION, startStubBackend, stubSession, type StubBackend } from '../fixtures/stubBackend'

/**
 * The Nitro session layer against a stub Drupal (#252).
 *
 * The full-auth specs prove the same contract with a real login, but need
 * Keycloak and the backend. This one needs neither, so it runs in CI: the
 * server under test is started with its API base pointing at
 * E2E_STUB_BACKEND (http://127.0.0.1:<port>), and the spec listens there.
 *
 * Plain HTTP requests, no browser: the cookie is read from Set-Cookie and
 * sent back by hand, so its attributes are asserted as the server wrote them.
 */
const SESSION = STUB_SESSION
const FOREIGN = 'wf_ffffffffffffffffffffffffffffffff'
const SAME_ORIGIN = { 'sec-fetch-site': 'same-origin' }

let stub: StubBackend
let seen: StubBackend['seen'] = []

test.describe('session routes keep the MitID session id on the server', () => {
  test.skip(!STUB_BACKEND, 'set E2E_STUB_BACKEND to the API base the server under test was started with')
  test.describe.configure({ mode: 'serial' })

  test.beforeAll(async () => {
    stub = await startStubBackend(({ url, authorization }) => {
      if (url === '/api/mitid/session/exchange') return { status: 200, json: stubSession() }
      if (url === '/api/mitid/session') {
        return authorization === `Bearer ${SESSION}` ? { status: 200, json: stubSession() } : { status: 401, json: { error: 'expired' } }
      }
      if (url.startsWith('/api/prefill/')) return { status: 200, json: { data: { fields: [] } } }
      if (/^\/api\/webform\/[a-z_]+\/submit$/.test(url)) return { status: 200, json: { data: { attributes: { sid: 1 } } } }
      if (url === '/api/mitid/session/revoke') return { status: 200, json: { data: null } }
      if (url === '/api/privacy/overview') return { status: 200, json: { data: { cases: [], lookups: [] } } }
      if (url === '/api/privacy/export') return { status: 200, json: { data: { cases: [] } } }
      if (url === '/api/privacy/erasure') return { status: 200, json: { data: { outcome: 'refused', refusal: 'open' } } }
      return undefined
    })
    seen = stub.seen
  })

  test.afterAll(async () => {
    await stub.close()
  })

  test.beforeEach(() => {
    stub.clear()
  })

  let cookie = ''

  test('exchange sets an HttpOnly host cookie and returns no id', async ({ request }) => {
    const res = await request.post('/api/session/exchange', {
      headers: SAME_ORIGIN,
      data: { code: 'one-time-code', code_verifier: 'verifier' },
    })
    expect(res.status()).toBe(200)
    expect(await res.text()).not.toMatch(SESSION_ID_PATTERN)
    expect((await res.json()).data.attributes.name).toBe('Freja Nielsen')
    expect(res.headers()['cache-control']).toContain('no-store')

    const setCookie = res.headersArray().filter((h) => h.name.toLowerCase() === 'set-cookie').map((h) => h.value)
    const sessionCookie = setCookie.find((value) => value.startsWith(`${SESSION_COOKIE}=`)) ?? ''
    expect(sessionCookie).toContain(`${SESSION_COOKIE}=${SESSION}`)
    expect(sessionCookie).toMatch(/;\s*HttpOnly/i)
    expect(sessionCookie).toMatch(/;\s*Secure/i)
    expect(sessionCookie).toMatch(/;\s*SameSite=Strict/i)
    expect(sessionCookie).toMatch(/;\s*Path=\//i)
    expect(sessionCookie).not.toMatch(/;\s*Domain=/i)
    cookie = `${SESSION_COOKIE}=${SESSION}`
  })

  test('me sends the id to Drupal as a Bearer token only, and returns no id', async ({ request }) => {
    const res = await request.get('/api/session/me', { headers: { cookie } })
    expect(res.status()).toBe(200)
    expect(await res.text()).not.toMatch(SESSION_ID_PATTERN)
    expect(res.headers()['cache-control']).toContain('no-store')
    expect(seen).toHaveLength(1)
    expect(seen[0].authorization).toBe(`Bearer ${SESSION}`)
    expect(seen[0].url).not.toMatch(SESSION_ID_PATTERN)
  })

  test('me without a cookie never calls Drupal', async ({ request }) => {
    const res = await request.get('/api/session/me')
    expect(await res.json()).toEqual({ data: null })
    expect(seen).toHaveLength(0)
  })

  test('prefill forwards only the subject, never a session from the query', async ({ request }) => {
    const res = await request.get(`/api/session/prefill/klage?subject=2&session=${FOREIGN}`, { headers: { cookie } })
    expect(res.status()).toBe(200)
    expect(seen).toHaveLength(1)
    expect(seen[0].url).toBe('/api/prefill/klage?subject=2')
    expect(seen[0].authorization).toBe(`Bearer ${SESSION}`)
  })

  test('prefill without a cookie is refused before Drupal is called', async ({ request }) => {
    const res = await request.get('/api/session/prefill/klage')
    expect(res.status()).toBe(401)
    expect(seen).toHaveLength(0)
  })

  test('submit replaces any client workflow_id with the cookie session', async ({ request }) => {
    const res = await request.post('/api/session/submit/klage', {
      headers: { ...SAME_ORIGIN, cookie },
      data: { workflow_id: FOREIGN, data: { workflow_id: FOREIGN, attributes: { workflow_id: FOREIGN, reason: 'x' } } },
    })
    expect(res.status()).toBe(200)
    expect(await res.text()).not.toMatch(SESSION_ID_PATTERN)
    expect(seen).toHaveLength(1)
    expect(seen[0].url).toBe('/api/webform/klage/submit')
    expect(seen[0].body).not.toContain(FOREIGN)
    expect(JSON.parse(seen[0].body).data.workflow_id).toBe(SESSION)
  })

  test('privacy routes need a session and forward only the case id', async ({ request }) => {
    for (const path of ['/api/session/privacy/overview', '/api/session/privacy/export']) {
      expect((await request.get(path)).status(), path).toBe(401)
    }
    expect(seen).toHaveLength(0)

    const overview = await request.get(`/api/session/privacy/overview?cpr=0101011234&session=${FOREIGN}`, { headers: { cookie } })
    expect(overview.status()).toBe(200)
    expect(overview.headers()['cache-control']).toContain('no-store')
    const copy = await request.get('/api/session/privacy/export', { headers: { cookie } })
    expect(copy.headers()['content-disposition']).toContain('attachment')
    expect(copy.headers()['cache-control']).toContain('no-store')
    expect(seen.map((s) => s.url)).toEqual(['/api/privacy/overview', '/api/privacy/export'])
    expect(seen.every((s) => s.authorization === `Bearer ${SESSION}`)).toBe(true)

    stub.clear()
    const erasure = await request.post('/api/session/privacy/erasure', {
      headers: { ...SAME_ORIGIN, cookie },
      data: { case_id: 7, cpr: '0101011234', subject: 'someone-else', workflow_id: FOREIGN },
    })
    expect(erasure.status()).toBe(200)
    expect(JSON.parse(seen[0].body)).toEqual({ case_id: 7 })

    stub.clear()
    for (const caseId of ['7; DROP', -1, 1.5, null]) {
      const bad = await request.post('/api/session/privacy/erasure', { headers: { ...SAME_ORIGIN, cookie }, data: { case_id: caseId } })
      expect(bad.status()).toBe(400)
    }
    const crossSite = await request.post('/api/session/privacy/erasure', {
      headers: { 'sec-fetch-site': 'cross-site', cookie },
      data: { case_id: 7 },
    })
    expect(crossSite.status()).toBe(403)
    expect(seen).toHaveLength(0)
  })

  test('cross-site posts are refused before Drupal is called', async ({ request }) => {
    for (const path of ['/api/session/exchange', '/api/session/submit/klage', '/api/session/logout']) {
      const res = await request.post(path, {
        headers: { 'sec-fetch-site': 'cross-site', 'origin': 'https://evil.example', cookie },
        data: { data: {} },
      })
      expect(res.status(), path).toBe(403)
    }
    expect(seen).toHaveLength(0)
  })

  test('an expired session clears the cookie', async ({ request }) => {
    const res = await request.get('/api/session/me', { headers: { cookie: `${SESSION_COOKIE}=${FOREIGN}` } })
    expect(await res.json()).toEqual({ data: null })
    const setCookie = res.headersArray().filter((h) => h.name.toLowerCase() === 'set-cookie').map((h) => h.value).join('\n')
    expect(setCookie).toMatch(new RegExp(`${SESSION_COOKIE}=;`))
  })

  test('logout clears the cookie and revokes the session', async ({ request }) => {
    const res = await request.post('/api/session/logout', {
      headers: { ...SAME_ORIGIN, cookie },
      data: { idpLogout: false },
    })
    expect(res.status()).toBe(200)
    expect(await res.json()).toEqual({ redirect: null })
    const setCookie = res.headersArray().filter((h) => h.name.toLowerCase() === 'set-cookie').map((h) => h.value).join('\n')
    expect(setCookie).toMatch(new RegExp(`${SESSION_COOKIE}=;`))
    expect(seen.map((s) => s.url)).toEqual(['/api/mitid/session/revoke'])
    expect(JSON.parse(seen[0].body)).toEqual({ session_id: SESSION })
  })
})
