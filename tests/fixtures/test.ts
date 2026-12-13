import { test as base, expect } from '@playwright/test'
import { expectSessionHiddenFromPage, watchTrafficForSessionIds } from './session'

/**
 * `test` with the session-leak guard switched on for every test: no request
 * URL and no response body may carry a MitID session id, and at the end
 * nothing page JavaScript can read holds one (#252).
 */
export const test = base.extend<{ sessionLeakGuard: void }>({
  sessionLeakGuard: [
    async ({ page }, use) => {
      const leaks = watchTrafficForSessionIds(page)
      await use()
      if (!page.isClosed() && /^https?:/.test(page.url())) {
        await expectSessionHiddenFromPage(page)
      }
      expect(leaks(), 'session id seen in page traffic').toEqual([])
    },
    { auto: true },
  ],
})

export { expect }
