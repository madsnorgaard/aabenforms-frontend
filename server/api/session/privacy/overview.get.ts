/**
 * What is registered about the signed-in citizen (GDPR art. 15): their
 * cases, and the register lookups made on them.
 */
export default defineEventHandler((event) => {
  const session = requirePrivacySession(event)
  return drupalFetch(event, '/api/privacy/overview', { session })
})
