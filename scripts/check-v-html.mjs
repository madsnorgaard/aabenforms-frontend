#!/usr/bin/env node
// Fails when a template renders a translation as HTML. vue-i18n messages are
// plain text here: v-html on $t()/t() output would turn a translated string,
// or a parameter interpolated into it, into markup (GHSA-83rm-6c8r-g728).
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

const TRANSLATED_HTML = /v-html\s*=\s*"[^"]*(?:\$t|\$rt|\bt|\brt)\s*\(/

function vueFiles(dir) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name)
    if (entry.isDirectory()) return vueFiles(path)
    return entry.name.endsWith('.vue') ? [path] : []
  })
}

const hits = []
for (const file of vueFiles('app')) {
  readFileSync(file, 'utf8').split('\n').forEach((line, index) => {
    if (TRANSLATED_HTML.test(line)) hits.push(`${file}:${index + 1}: ${line.trim()}`)
  })
}

if (hits.length) {
  console.error('v-html must not render translations:\n' + hits.join('\n'))
  process.exit(1)
}
console.log('No v-html on translations.')
