/**
 * A machine-readable copy of the signed-in citizen's data (GDPR art. 15,
 * stk. 3), sent as a download. Nothing is stored on the way.
 */
export default defineEventHandler(async (event) => {
  const session = requirePrivacySession(event)
  const copy = await drupalFetch<unknown>(event, '/api/privacy/export', { session })
  if (getResponseStatus(event) === 200) {
    setResponseHeader(event, 'Content-Disposition', 'attachment; filename="mine-oplysninger.json"')
  }
  return copy
})
