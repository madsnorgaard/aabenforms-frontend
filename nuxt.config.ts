import dkfdsRemRebase from './postcss/dkfds-rem-rebase.mjs'

// https://nuxt.com/docs/api/configuration/nuxt-config
export default defineNuxtConfig({
  compatibilityDate: '2026-11-01',
  devtools: { enabled: true },

  modules: [
    '@nuxtjs/tailwindcss',
    '@nuxtjs/i18n',
    '@pinia/nuxt',
    '@vueuse/nuxt'
  ],

  // DKFDS (borger.dk theme) is the design system. @nuxtjs/tailwindcss injects
  // its own stylesheet first, so DKFDS loads after the Tailwind utilities and
  // wins on any shared class name. See docs/DKFDS_REFERENCE.md.
  css: ['~/assets/css/dkfds.scss'],

  hooks: {
    // Rescales DKFDS rem values from its 10px root to our 16px root. Pushed
    // onto the resolved PostCSS chain here because `postcss.plugins` entries
    // are resolved by name through jiti, which silently drops local files.
    'vite:extendConfig'(config) {
      // Vite 8 types the resolved config as read-only; we mutate it on purpose.
      const vite = config as { css?: { postcss?: string | { plugins?: unknown[] } } }
      vite.css ??= {}
      if (!vite.css.postcss || typeof vite.css.postcss === 'string') {
        vite.css.postcss = { plugins: [] }
      }
      ;(vite.css.postcss.plugins ??= []).push(dkfdsRemRebase())
    },
  },

  features: {
    // Emit the (Tailwind + DKFDS, ~250 KB) global CSS as cacheable files
    // instead of inlining it into every SSR response.
    inlineStyles: false,
  },

  app: {
    head: {
      htmlAttrs: { lang: 'da' },
      title: 'AabenForms',
      titleTemplate: (title?: string) =>
        title && title !== 'AabenForms' ? `${title} · AabenForms` : 'AabenForms',
      meta: [
        { charset: 'utf-8' },
        { name: 'viewport', content: 'width=device-width, initial-scale=1' },
        {
          name: 'description',
          content: 'Åben kildekode til digital selvbetjening i danske kommuner. Borgeren logger ind med MitID, og det, kommunen allerede ved, bliver hentet i stedet for at blive spurgt om igen.',
        },
        { name: 'theme-color', content: '#0059B3' },
        { property: 'og:type', content: 'website' },
        { property: 'og:site_name', content: 'AabenForms' },
        { property: 'og:title', content: 'AabenForms' },
        {
          property: 'og:description',
          content: 'Åben kildekode til digital selvbetjening i danske kommuner. Borgeren logger ind med MitID, og det, kommunen allerede ved, bliver hentet i stedet for at blive spurgt om igen.',
        },
        { property: 'og:url', content: 'https://aabenforms.dk' },
        { property: 'og:image', content: 'https://aabenforms.dk/og-image.png' },
        { property: 'og:image:width', content: '1200' },
        { property: 'og:image:height', content: '630' },
        { name: 'twitter:card', content: 'summary_large_image' },
        { name: 'twitter:title', content: 'AabenForms' },
        {
          name: 'twitter:description',
          content: 'Åben kildekode til digital selvbetjening i danske kommuner. Borgeren logger ind med MitID, og det, kommunen allerede ved, bliver hentet i stedet for at blive spurgt om igen.',
        },
        { name: 'twitter:image', content: 'https://aabenforms.dk/og-image.png' },
      ],
      link: [
        { rel: 'icon', type: 'image/svg+xml', href: '/favicon.svg' },
        { rel: 'icon', type: 'image/png', sizes: '32x32', href: '/favicon-32.png' },
        { rel: 'apple-touch-icon', sizes: '180x180', href: '/apple-touch-icon-180.png' },
        { rel: 'manifest', href: '/manifest.webmanifest' },
        // The four IBM Plex Sans files every page uses, fetched alongside the
        // stylesheet so text does not reflow when they swap in (CLS). The
        // URLs match what DKFDS's @font-face rules resolve to; Regular is
        // .woff because DKFDS lists it before .woff2 for that weight.
        ...[
          ['woff/IBMPlexSans-Regular.woff', 'font/woff'],
          ['woff2/IBMPlexSans-Medium.woff2', 'font/woff2'],
          ['woff2/IBMPlexSans-SemiBold.woff2', 'font/woff2'],
          ['woff2/IBMPlexSans-Bold.woff2', 'font/woff2'],
        ].map(([file, type]) => ({
          rel: 'preload',
          as: 'font' as const,
          type,
          href: `/dkfds/fonts/IBMPlexSans/complete/${file}`,
          crossorigin: 'anonymous' as const,
        })),
      ],
    },
  },

  runtimeConfig: {
    // Server-only: Adressevælger access token, injected by the proxy route so it
    // never reaches the browser. Defaults to our own unique token (never the shared
    // demo token), swappable for a registered token when KDS Brugerstyring launches.
    adressevaelgerToken: process.env.NUXT_ADRESSEVAELGER_TOKEN || 'aabenforms-adr-2026',
    adressevaelgerApiUrl: process.env.NUXT_ADRESSEVAELGER_API_URL || 'https://adressevaelger.dk',
    // Server-only: where the session routes reach Drupal without the public
    // proxy, so Drupal sees the citizen's IP in X-Forwarded-For (production:
    // http://aabenforms_drupal on the shared docker network). Empty = apiBase.
    apiInternalBase: process.env.NUXT_API_INTERNAL_BASE || '',
    public: {
      apiBase: process.env.API_BASE_URL || 'https://aabenforms.ddev.site',
      mitidEnabled: process.env.NUXT_PUBLIC_MITID_ENABLED !== 'false',
      demoByggetilladelseEnabled: process.env.NUXT_PUBLIC_DEMO_BYGGETILLADELSE_ENABLED === 'true',
      // The citizen's data-subject-rights page (/mine-oplysninger). Off until
      // the backend's /api/privacy/* endpoints are deployed.
      privacyPortalEnabled: process.env.NUXT_PUBLIC_PRIVACY_PORTAL_ENABLED === 'true',
      // URL of a statistics script. Empty (default) = none. When set it is
      // injected by plugins/consent.client.ts only after cookie acceptance.
      analyticsScript: process.env.NUXT_PUBLIC_ANALYTICS_SCRIPT || ''
    }
  },

  i18n: {
    locales: [
      { code: 'da', language: 'da-DK', name: 'Dansk', file: 'da.json' },
      { code: 'en', language: 'en-GB', name: 'English', file: 'en.json' }
    ],
    defaultLocale: 'da',
    strategy: 'prefix_except_default',
    // Absolute URLs for hreflang alternates and og:url (useLocaleHead in app.vue).
    baseUrl: 'https://aabenforms.dk',
    langDir: 'locales',
    detectBrowserLanguage: {
      useCookie: true,
      cookieKey: 'i18n_redirected',
      redirectOn: 'root'
    }
  },

  typescript: {
    strict: true,
    typeCheck: false // Disable for now to avoid vite-plugin-checker issues
  },

  // Enable SSR for better initial load performance
  ssr: true,

  // Production build optimizations
  // Note: do NOT transpile 'vue' here - it drags the CJS compiler through
  // interop and breaks the server build ("entities/decode" default export).
  build: {
    transpile: ['pinia'],
  },

  // Nitro configuration for production.
  // Pages are not prerendered: the Content-Security-Policy in
  // server/plugins/csp.ts hashes each page's inline script at render time,
  // which a static file cannot carry. A side effect is that the image build
  // no longer needs the backend to be reachable.
  nitro: {
    compressPublicAssets: true,
    prerender: { crawlLinks: false, routes: [] },
  },

  // Route rules for caching and optimization
  routeRules: {
    // The landing page is server-rendered like every other page: no prerender
    // (the CSP plugin hashes the inline script per response) and no shared
    // cache, because a cached response would replay the first visitor's
    // i18n_redirected cookie to everyone.

    // The MitID callback reads the one-time ?code=...; a prerendered copy
    // hydrates with a query-less page route and stalls the login flow.
    '/auth/callback': { prerender: false },
    '/en/auth/callback': { prerender: false },

    // Server API routes - no caching. The session routes hold the MitID
    // session cookie: never cached, and no CORS headers at all.
    '/api/adressevaelger/**': { cors: true, headers: { 'cache-control': 'no-cache' } },
    '/api/session/**': { headers: { 'cache-control': 'no-store, private' } },

    // Form pages are rendered per request, like the landing page: Nitro's
    // route cache stores the first render's headers, Set-Cookie included.

    // Workflow pages - SSR, no cache (user-specific data)
    '/workflows/**': { ssr: true },
  },

  // Vite configuration
  vite: {
    build: {
      // Chunk size warning limit (in KB)
      chunkSizeWarningLimit: 1000,

      // Let Nuxt handle chunk splitting automatically

      // Vite 8 minifies CSS for Safari 16.4 and newer by default, which
      // rewrites every min-width/max-width media query to range syntax
      // (width>=768px). Safari before 16.4 ignores those, so iOS 15 and
      // 16.0-16.3 lost all DKFDS and Tailwind breakpoints. These are the
      // targets Vite 7 used, which keep the classic syntax.
      cssTarget: ['chrome107', 'edge107', 'firefox104', 'safari16'],
    },

    // CSS code splitting
    css: {
      devSourcemap: true,
    },

    // The dev server host is set in devServer.host below (Nuxt 4 drops vite.server.host).
    server: {
      strictPort: false,
      allowedHosts: ['aabenforms-frontend.ddev.site', 'localhost', '127.0.0.1'],
      hmr: {
        protocol: 'wss',
        clientPort: 3001
      },
      watch: {
        usePolling: true
      }
    },

    // Optimize dependencies
    optimizeDeps: {
      include: ['vue', '@vueuse/core', 'ofetch', 'dkfds'],
    },
  },

  // Payload extraction and JSON payloads are Nuxt 4 defaults; typed pages are opt-in.
  experimental: {
    typedPages: true,
  },

  // Disable host check in development
  devServer: {
    host: '0.0.0.0'
  }
})
