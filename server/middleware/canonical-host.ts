/**
 * One origin per site: www.<host> answers with a permanent redirect to
 * <host>. The session cookie is host-only (`__Host-`), so serving both
 * would let one citizen hold two independent sessions.
 */
export default defineEventHandler((event) => {
  const host = getRequestHeader(event, 'host') ?? ''
  if (!/^www\.[a-z0-9.-]+(:\d+)?$/i.test(host)) return
  if (event.method !== 'GET' && event.method !== 'HEAD') return
  const { pathname, search } = getRequestURL(event)
  return sendRedirect(event, `https://${host.slice(4)}${pathname}${search}`, 308)
})
