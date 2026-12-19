/**
 * The citizen's own data (GDPR art. 15 and 17), as the backend's
 * /api/privacy/* endpoints answer for the signed-in person.
 */

/** A case as CaseLookup::summarize() describes it: nothing about third parties. */
export interface PrivacyCase {
  case_id: number
  title: string
  case_type: string
  status: string
  status_label: string
  afgoerelse_type: string | null
  afgoerelse_date: string | null
  klagefrist: string | null
}

/** One register lookup made on the citizen, from the audit log. */
export interface PrivacyLookup {
  /** ISO 8601 */
  time: string
  register: string
  purpose: string
  legal_basis: string | null
}

export interface PrivacyOverview {
  cases: PrivacyCase[]
  lookups: PrivacyLookup[]
}

/** Why an erasure was refused (RetentionVerdict on the backend). */
export type ErasureRefusal = 'open' | 'unjournalised' | 'legal_hold' | 'pending_decision'

export interface ErasureResult {
  outcome: 'purged' | 'refused' | 'not_found'
  refusal: ErasureRefusal | null
}
