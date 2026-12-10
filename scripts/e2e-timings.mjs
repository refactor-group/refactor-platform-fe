#!/usr/bin/env node
// Regenerates the E2E shard timings from a merged Playwright JSON report.
// Usage: node scripts/e2e-timings.mjs <merged-report.json> [--force]
//   e.g. download CI's playwright-json-report artifact, then run this on its report.json.
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const OUT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '__tests__', 'e2e', 'shard-timings.json')
const MIN_COVERAGE = 0.9

const args = process.argv.slice(2)
const force = args.includes('--force')
const [reportPath] = args.filter((arg) => arg !== '--force')
if (!reportPath) {
  console.error('Usage: node scripts/e2e-timings.mjs <merged-report.json> [--force]')
  process.exit(1)
}

const median = (values) => {
  const sorted = [...values].sort((a, b) => a - b)
  const mid = Math.floor(sorted.length / 2)
  return Math.round(sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2)
}

// Failed attempts (timeouts, retries) would inflate a test's cost; a runtime skip really costs about nothing.
const COUNTED = new Set(['passed', 'skipped'])

const durations = new Map()
const walk = (suite, titles) => {
  for (const spec of suite.specs ?? []) {
    for (const test of spec.tests) {
      const runs = test.results.filter((r) => COUNTED.has(r.status)).map((r) => r.duration)
      if (!runs.length) continue
      const key = [test.projectName, spec.file, ...titles, spec.title].join(' › ')
      durations.set(key, [...(durations.get(key) ?? []), ...runs])
    }
  }
  for (const child of suite.suites ?? []) walk(child, child.title ? [...titles, child.title] : titles)
}
for (const file of JSON.parse(readFileSync(reportPath, 'utf8')).suites) walk(file, [])

const previous = existsSync(OUT) ? Object.keys(JSON.parse(readFileSync(OUT, 'utf8'))).length : 0
if (!force && durations.size < previous * MIN_COVERAGE) {
  console.error(`The report has ${durations.size} timed tests against ${previous} today; a shard may be missing. Rerun with --force to write anyway.`)
  process.exit(1)
}

const timings = Object.fromEntries([...durations].sort(([a], [b]) => (a < b ? -1 : 1)).map(([key, runs]) => [key, median(runs)]))
writeFileSync(OUT, JSON.stringify(timings, null, 2) + '\n')
console.log(`Wrote ${Object.keys(timings).length} timings to ${path.relative(process.cwd(), OUT)}`)
