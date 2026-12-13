#!/usr/bin/env node
// Compares the built client bundle with performance-budget.json and fails
// when a budget is exceeded. Run after `nuxt build`.
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { gzipSync } from 'node:zlib'

const DIR = '.output/public/_nuxt'
const { budgets } = JSON.parse(readFileSync('performance-budget.json', 'utf8'))

const sizes = readdirSync(DIR)
  .filter((name) => name.endsWith('.js') || name.endsWith('.css'))
  .map((name) => ({ name, gzip: gzipSync(readFileSync(join(DIR, name))).length }))

const of = (ext) => sizes.filter((file) => file.name.endsWith(ext))
const total = (files) => files.reduce((sum, file) => sum + file.gzip, 0)
const largest = of('.js').reduce((max, file) => (file.gzip > max.gzip ? file : max), { name: '', gzip: 0 })

const measured = {
  jsTotal: total(of('.js')),
  jsLargestChunk: largest.gzip,
  cssTotal: total(of('.css')),
}

const kb = (bytes) => `${(bytes / 1000).toFixed(1)} kB`
let failed = false
for (const [key, budget] of Object.entries(budgets)) {
  const over = measured[key] > budget
  failed ||= over
  console.log(`${over ? 'OVER ' : 'ok   '} ${key.padEnd(15)} ${kb(measured[key]).padStart(9)} of ${kb(budget).padStart(9)} gzip`)
}
console.log(`largest chunk: ${largest.name}`)

if (failed) {
  console.error('Bundle budget exceeded. Shrink the bundle, or raise performance-budget.json in the same change with the reason.')
  process.exit(1)
}
