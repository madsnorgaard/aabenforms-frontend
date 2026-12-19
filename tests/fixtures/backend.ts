import { execSync } from 'node:child_process'

/**
 * E2E_REMOTE=1 walks a deployed site (BASE_URL, API_BASE), where no drush
 * is at hand. The specs then skip their seeding and their database checks
 * and assert only what a visitor can see.
 */
export const REMOTE = process.env.E2E_REMOTE === '1'

const BACKEND_DIR = process.env.BACKEND_DIR || '../backend'

/** Runs a drush command in the backend DDEV project; null in remote mode. */
export function drush(command: string): string | null {
  if (REMOTE) return null
  return execSync(`ddev drush ${command} 2>&1`, { cwd: BACKEND_DIR }).toString()
}

/** Like drush(), but returns stdout only (a value, without drush's log lines). */
export function drushValue(command: string): string | null {
  if (REMOTE) return null
  return execSync(`ddev drush ${command} 2>/dev/null`, { cwd: BACKEND_DIR }).toString().trim()
}
