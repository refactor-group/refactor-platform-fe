import { describe, it, expect } from 'vitest'
import { readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { PHONE_MAX_WIDTH } from './e2e/browser-tags'

const E2E_DIR = path.resolve(__dirname, 'e2e')
const PHONE_SIGNALS = /isMobile|hasTouch|\.tap\(|touchscreen|devices\[/
const VIEWPORT_WIDTH = /\bwidth:\s*(\d+)\s*,\s*height:|\bheight:\s*\d+\s*,\s*width:\s*(\d+)/g
const PHONE_TAGGED = /@phone|widthTags\(/
const RETIRED_TAGS = /@desktop|@chromium-only/

const PHONE_TAG_EXEMPT: Record<string, string> = {
  'new-session-dialog-layout.spec.ts':
    'Measures engine differences at phone widths it sets itself; the mobile projects would add nothing.',
}

const specs = readdirSync(E2E_DIR, { recursive: true, encoding: 'utf8' })
  .filter((name) => name.endsWith('.spec.ts'))
  .map((name) => ({ name, source: readFileSync(path.join(E2E_DIR, name), 'utf8') }))

function usesPhone(source: string): boolean {
  if (PHONE_SIGNALS.test(source)) return true
  return [...source.matchAll(VIEWPORT_WIDTH)].some(([, a, b]) => Number(a ?? b) <= PHONE_MAX_WIDTH)
}

describe('E2E browser tags', () => {
  it.each(specs.filter(({ name, source }) => usesPhone(source) && !(name in PHONE_TAG_EXEMPT)))(
    '$name exercises a phone, so it tags its phone tests @phone',
    ({ source }) => {
      expect(source).toMatch(PHONE_TAGGED)
    }
  )

  it.each(specs)('$name carries no retired tag', ({ source }) => {
    expect(source).not.toMatch(RETIRED_TAGS)
  })

  it.each(Object.keys(PHONE_TAG_EXEMPT))('exempt spec %s still exists', (name) => {
    expect(specs.map((spec) => spec.name)).toContain(name)
  })
})
