import type { H3Event } from 'h3'

/**
 * The data-subject-rights routes exist only where the portal is switched on
 * (NUXT_PUBLIC_PRIVACY_PORTAL_ENABLED), and only for a signed-in citizen.
 * Returns the session id from the cookie.
 */
export function requirePrivacySession(event: H3Event): string {
  if (!useRuntimeConfig().public.privacyPortalEnabled) {
    throw createError({ statusCode: 404, statusMessage: 'Not found' })
  }
  const session = readSessionId(event)
  if (!session) {
    throw createError({ statusCode: 401, statusMessage: 'MitID session required' })
  }
  return session
}
