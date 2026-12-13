import { createServer, type IncomingMessage, type Server } from 'node:http'
import { test, expect } from '@playwright/test'
import { SESSION_COOKIE, SESSION_ID_PATTERN } from '../fixtures/session'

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
const STUB = process.env.E2E_STUB_BACKEND || ''
const SESSION = 'wf_0123456789abcdef0123456789abcdef'
const FOREIGN = 'wf_ffffffffffffffffffffffffffffffff'
const SAME_ORIGIN = { 'sec-fetch-site': 'same-origin' }

interface Seen { method: string, url: string, authorization: string, body: string }

let stub: Server
let seen: Seen[] = []

function read(req: IncomingMessage): Promise<string> {
  return new Promise((resolve) => {
    let body = ''
    req.on('data', (chunk) => { body += chunk })
    req.on('end', () => resolve(body))
  })
}

test.describe('session routes keep the MitID session id on the server', () => {
  test.skip(!STUB, 'set E2E_STUB_BACKEND to the API base the server under test was started with')
  test.describe.configure({ mode: 'serial' })

  test.beforeAll(async () => {
    stub = createServer(async (req, res) => {
      const body = await read(req)
      const url = req.url ?? ''
      seen.push({ method: req.method ?? '', url, authorization: req.headers.authorization ?? '', body })
      const json = (status: number, data: unknown) => {
        res.writeHead(status, { 'content-type': 'application/json' })
        res.end(JSON.stringify(data))
      }
      const session = {
        data: {
          type: 'mitid_session',
          id: SESSION,
          attributes: { name: 'Freja Nielsen', expiry: Math.floor(Date.now() / 1000) + 600 },
        },
      }
      if (url === '/api/mitid/session/exchange') return json(200, session)
      if (url === '/api/mitid/session') {
        return req.headers.authorization === `Bearer ${SESSION}` ? json(200, session) : json(401, { error: 'expired' })
      }
      if (url.startsWith('/api/prefill/')) return json(200, { data: { fields: [] } })
      if (/^\/api\/webform\/[a-z_]+\/submit$/.test(url)) return json(200, { data: { attributes: { sid: 1 } } })
      if (url === '/api/mitid/session/revoke') return json(200, { data: null })
      return json(404, { error: 'not stubbed' })
    })
    await new Promise<void>((resolve) => stub.listen(Number(new URL(STUB).port), '127.0.0.1', resolve))
  })

  test.afterAll(async () => {
    await new Promise((resolve) => stub.close(resolve))
  })

  test.beforeEach(() => {
    seen = []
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
