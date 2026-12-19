/**
 * Asks for one of the signed-in citizen's cases to be erased (GDPR art. 17).
 *
 * Only the case id is forwarded. Whose case it is, and whether it may be
 * erased, is decided by the backend from the session, never from the browser.
 */
export default defineEventHandler(async (event) => {
  assertSameOrigin(event)
  const session = requirePrivacySession(event)
  const body = await readJsonBody<{ case_id?: unknown }>(event)
  const caseId = Number(body?.case_id)
  if (!Number.isInteger(caseId) || caseId < 1 || caseId > 999_999_999) {
    setResponseStatus(event, 400)
    return { error: 'Invalid case' }
  }
  return drupalFetch(event, '/api/privacy/erasure', { method: 'POST', body: { case_id: caseId }, session })
})
