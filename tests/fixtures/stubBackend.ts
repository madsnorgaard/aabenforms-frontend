import { createServer, type IncomingMessage, type Server } from 'node:http'

/**
 * A stand-in for Drupal, for specs that test the Nitro session layer without
 * a backend. The server under test must have been started with its API base
 * pointing at E2E_STUB_BACKEND (http://127.0.0.1:<port>); the spec listens
 * there for as long as it runs.
 */
export const STUB_BACKEND = process.env.E2E_STUB_BACKEND || ''

export const STUB_SESSION = 'wf_0123456789abcdef0123456789abcdef'

export interface StubRequest { method: string, url: string, authorization: string, body: string }
export interface StubReply { status: number, json: unknown }
export type StubHandler = (req: StubRequest) => StubReply | undefined

export interface StubBackend {
  /** Every request received since the last clear(). */
  seen: StubRequest[]
  clear(): void
  close(): Promise<void>
}

function read(req: IncomingMessage): Promise<string> {
  return new Promise((resolve) => {
    let body = ''
    req.on('data', (chunk) => { body += chunk })
    req.on('end', () => resolve(body))
  })
}

/** The MitID session resource the backend answers for STUB_SESSION. */
export function stubSession() {
  return {
    data: {
      type: 'mitid_session',
      id: STUB_SESSION,
      attributes: { name: 'Freja Nielsen', expiry: Math.floor(Date.now() / 1000) + 600 },
    },
  }
}

export async function startStubBackend(handler: StubHandler): Promise<StubBackend> {
  const seen: StubRequest[] = []
  const server: Server = createServer(async (req, res) => {
    const request: StubRequest = {
      method: req.method ?? '',
      url: req.url ?? '',
      authorization: req.headers.authorization ?? '',
      body: await read(req),
    }
    seen.push(request)
    const reply = handler(request) ?? { status: 404, json: { error: 'not stubbed' } }
    res.writeHead(reply.status, { 'content-type': 'application/json' })
    res.end(JSON.stringify(reply.json))
  })
  await new Promise<void>((resolve) => server.listen(Number(new URL(STUB_BACKEND).port), '127.0.0.1', resolve))
  return {
    seen,
    clear: () => { seen.length = 0 },
    close: () => new Promise((resolve) => server.close(() => resolve())),
  }
}
