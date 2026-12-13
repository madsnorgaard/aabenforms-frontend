<template>
  <div>
    <SiteHeader :solution-title="$t('privacy.title')" />

    <main id="main" tabindex="-1" class="container py-8">
      <div class="row">
        <div class="col-12 col-lg-10">
          <h1>{{ $t('privacy.title') }}</h1>
          <p class="font-lead">{{ $t('privacy.lead') }}</p>

          <div v-if="!ready || loading" class="privacy-loading" role="status">
            <span class="spinner spinner-small" aria-hidden="true" />
            {{ $t('privacy.loading') }}
          </div>

          <section v-else-if="!isAuthenticated" aria-labelledby="privacy-login">
            <h2 id="privacy-login">{{ $t('privacy.login.heading') }}</h2>
            <p>{{ $t('privacy.login.body') }}</p>
            <FdsButton variant="primary" data-testid="privacy-login" @click="logIn">
              {{ $t('privacy.login.cta') }}
            </FdsButton>
          </section>

          <FdsAlert
            v-else-if="loadFailed"
            type="error"
            :heading="$t('privacy.loadError.heading')"
            :text="$t('privacy.loadError.body')"
          />

          <template v-else-if="overview">
            <section aria-labelledby="privacy-cases" class="mt-7">
              <h2 id="privacy-cases">{{ $t('privacy.cases.heading') }}</h2>

              <div ref="erasureFeedback" tabindex="-1" class="privacy-feedback">
                <FdsAlert
                  v-if="erasure?.outcome === 'purged'"
                  type="success"
                  role="status"
                  :heading="$t('privacy.erasure.purged.heading', { id: erasure.caseId })"
                  :text="$t('privacy.erasure.purged.body')"
                  class="mb-5"
                  data-testid="privacy-erasure-purged"
                />
                <FdsAlert
                  v-else-if="erasure?.outcome === 'refused'"
                  type="warning"
                  role="alert"
                  :heading="$t('privacy.erasure.refused.heading', { id: erasure.caseId })"
                  class="mb-5"
                  data-testid="privacy-erasure-refused"
                >
                  <p>{{ refusalText(erasure.refusal) }}</p>
                  <p>{{ $t('privacy.erasure.refused.basis') }}</p>
                  <p class="mb-0">
                    {{ $t('privacy.erasure.refused.complaint') }}
                    <a href="https://www.datatilsynet.dk/" rel="noopener">datatilsynet.dk</a>.
                  </p>
                </FdsAlert>
                <FdsAlert
                  v-else-if="erasure?.outcome === 'not_found'"
                  type="info"
                  role="status"
                  :text="$t('privacy.erasure.notFound')"
                  class="mb-5"
                />
                <FdsAlert
                  v-else-if="erasure?.outcome === 'error'"
                  type="error"
                  role="alert"
                  :text="$t('privacy.erasure.error')"
                  class="mb-5"
                />
              </div>

              <p v-if="!overview.cases.length">{{ $t('privacy.cases.empty') }}</p>
              <table v-else class="table table--responsive-headers" data-testid="privacy-cases">
                <thead>
                  <tr>
                    <th scope="col">{{ $t('privacy.cases.case') }}</th>
                    <th scope="col">{{ $t('privacy.cases.status') }}</th>
                    <th scope="col">{{ $t('privacy.cases.decision') }}</th>
                    <th scope="col">{{ $t('privacy.cases.deadline') }}</th>
                    <th scope="col">{{ $t('privacy.cases.action') }}</th>
                  </tr>
                </thead>
                <tbody>
                  <tr v-for="item in overview.cases" :key="item.case_id">
                    <th scope="row" :data-title="$t('privacy.cases.case')">#{{ item.case_id }} {{ item.title }}</th>
                    <td :data-title="$t('privacy.cases.status')">{{ item.status_label }}</td>
                    <td :data-title="$t('privacy.cases.decision')">
                      <template v-if="item.afgoerelse_type">
                        {{ item.afgoerelse_type }}<template v-if="item.afgoerelse_date">, {{ formatDate(item.afgoerelse_date) }}</template>
                      </template>
                      <template v-else>{{ $t('privacy.cases.none') }}</template>
                    </td>
                    <td :data-title="$t('privacy.cases.deadline')">
                      {{ item.klagefrist ? formatDate(item.klagefrist) : $t('privacy.cases.none') }}
                    </td>
                    <td :data-title="$t('privacy.cases.action')">
                      <FdsButton
                        variant="tertiary"
                        :disabled="erasing"
                        :aria-label="$t('privacy.cases.eraseLabel', { id: item.case_id })"
                        @click="askErasure(item.case_id)"
                      >
                        {{ $t('privacy.cases.erase') }}
                      </FdsButton>
                    </td>
                  </tr>
                </tbody>
              </table>

              <div
                v-if="pendingCaseId !== null"
                ref="confirmBox"
                tabindex="-1"
                class="privacy-confirm mt-5"
                role="group"
                aria-labelledby="privacy-confirm-heading"
                data-testid="privacy-confirm"
              >
                <h3 id="privacy-confirm-heading" class="mt-0">
                  {{ $t('privacy.erasure.confirm.heading', { id: pendingCaseId }) }}
                </h3>
                <p>{{ $t('privacy.erasure.confirm.body') }}</p>
                <div class="button-group">
                  <FdsButton variant="warning" :disabled="erasing" @click="confirmErasure">
                    {{ $t('privacy.erasure.confirm.yes') }}
                  </FdsButton>
                  <FdsButton variant="secondary" :disabled="erasing" @click="pendingCaseId = null">
                    {{ $t('privacy.erasure.confirm.no') }}
                  </FdsButton>
                </div>
              </div>
            </section>

            <section aria-labelledby="privacy-lookups" class="mt-8">
              <h2 id="privacy-lookups">{{ $t('privacy.lookups.heading') }}</h2>
              <p>{{ $t('privacy.lookups.intro') }}</p>
              <p v-if="!overview.lookups.length">{{ $t('privacy.lookups.empty') }}</p>
              <table v-else class="table table--responsive-headers" data-testid="privacy-lookups">
                <thead>
                  <tr>
                    <th scope="col">{{ $t('privacy.lookups.time') }}</th>
                    <th scope="col">{{ $t('privacy.lookups.register') }}</th>
                    <th scope="col">{{ $t('privacy.lookups.purpose') }}</th>
                    <th scope="col">{{ $t('privacy.lookups.legalBasis') }}</th>
                  </tr>
                </thead>
                <tbody>
                  <tr v-for="(lookup, index) in overview.lookups" :key="index">
                    <td :data-title="$t('privacy.lookups.time')">{{ formatDateTime(lookup.time) }}</td>
                    <td :data-title="$t('privacy.lookups.register')">{{ lookup.register }}</td>
                    <td :data-title="$t('privacy.lookups.purpose')">{{ lookup.purpose }}</td>
                    <td :data-title="$t('privacy.lookups.legalBasis')">{{ lookup.legal_basis || $t('privacy.cases.none') }}</td>
                  </tr>
                </tbody>
              </table>
            </section>

            <section aria-labelledby="privacy-copy" class="mt-8">
              <h2 id="privacy-copy">{{ $t('privacy.copy.heading') }}</h2>
              <p>{{ $t('privacy.copy.body') }}</p>
              <p>{{ $t('privacy.copy.note') }}</p>
              <FdsAlert v-if="copyFailed" type="error" role="alert" :text="$t('privacy.copy.error')" class="mb-5" />
              <FdsButton variant="secondary" :disabled="copying" data-testid="privacy-copy" @click="downloadCopy">
                {{ $t('privacy.copy.cta') }}
              </FdsButton>
            </section>
          </template>
        </div>
      </div>
    </main>

    <FdsFooter />
  </div>
</template>

<script setup lang="ts">
import type { ErasureRefusal, ErasureResult, PrivacyOverview } from '~/types/privacy'

const config = useRuntimeConfig()
if (!config.public.privacyPortalEnabled) {
  throw createError({ statusCode: 404, statusMessage: 'Page not found', fatal: true })
}

const { t, locale } = useI18n()
const route = useRoute()
const { isAuthenticated, restoreSession, login } = useAuth()

useHead({ title: () => t('privacy.title') })
useSeoMeta({ robots: 'noindex' })

const ready = ref(false)
const loading = ref(false)
const loadFailed = ref(false)
const overview = ref<PrivacyOverview | null>(null)

const pendingCaseId = ref<number | null>(null)
const erasing = ref(false)
const erasure = ref<{ caseId: number, outcome: ErasureResult['outcome'] | 'error', refusal: ErasureRefusal | null } | null>(null)
const erasureFeedback = ref<HTMLElement | null>(null)
const confirmBox = ref<HTMLElement | null>(null)

const copying = ref(false)
const copyFailed = ref(false)

async function loadOverview() {
  loading.value = true
  loadFailed.value = false
  try {
    const res = await $fetch<{ data: PrivacyOverview }>('/api/session/privacy/overview', {
      headers: { Accept: 'application/json' },
    })
    overview.value = { cases: res.data?.cases ?? [], lookups: res.data?.lookups ?? [] }
  }
  catch {
    loadFailed.value = true
  }
  finally {
    loading.value = false
  }
}

onMounted(async () => {
  await restoreSession()
  ready.value = true
  if (isAuthenticated.value) await loadOverview()
})

function logIn() {
  login(route.fullPath)
}

async function askErasure(caseId: number) {
  erasure.value = null
  pendingCaseId.value = caseId
  await nextTick()
  confirmBox.value?.focus()
}

async function confirmErasure() {
  const caseId = pendingCaseId.value
  if (caseId === null) return
  erasing.value = true
  try {
    const res = await $fetch<{ data: ErasureResult }>('/api/session/privacy/erasure', {
      method: 'POST',
      body: { case_id: caseId },
      headers: { Accept: 'application/json' },
    })
    erasure.value = { caseId, outcome: res.data.outcome, refusal: res.data.refusal }
    if (res.data.outcome !== 'refused' && overview.value) {
      overview.value.cases = overview.value.cases.filter((item) => item.case_id !== caseId)
    }
  }
  catch {
    erasure.value = { caseId, outcome: 'error', refusal: null }
  }
  finally {
    erasing.value = false
    pendingCaseId.value = null
    await nextTick()
    erasureFeedback.value?.focus()
  }
}

function refusalText(refusal: ErasureRefusal | null): string {
  const known: ErasureRefusal[] = ['open', 'unjournalised', 'legal_hold', 'pending_decision']
  return t(`privacy.erasure.refused.reasons.${refusal && known.includes(refusal) ? refusal : 'open'}`)
}

async function downloadCopy() {
  copying.value = true
  copyFailed.value = false
  try {
    const copy = await $fetch<Blob>('/api/session/privacy/export', { responseType: 'blob' })
    const url = URL.createObjectURL(copy)
    const link = document.createElement('a')
    link.href = url
    link.download = 'mine-oplysninger.json'
    document.body.appendChild(link)
    link.click()
    link.remove()
    URL.revokeObjectURL(url)
  }
  catch {
    copyFailed.value = true
  }
  finally {
    copying.value = false
  }
}

const dateLocale = computed(() => (locale.value === 'en' ? 'en-GB' : 'da-DK'))

function formatDate(iso: string): string {
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return iso
  return new Intl.DateTimeFormat(dateLocale.value, { day: 'numeric', month: 'long', year: 'numeric' }).format(date)
}

function formatDateTime(iso: string): string {
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return iso
  return new Intl.DateTimeFormat(dateLocale.value, {
    day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit',
  }).format(date)
}
</script>

<style scoped>
.privacy-loading {
  display: flex;
  align-items: center;
  gap: 0.75rem;
}

.privacy-feedback:focus {
  outline: none;
}

.privacy-confirm {
  border-left: 4px solid #b0891a;
  background: #fff7e0;
  padding: 1.5rem;
}
</style>
