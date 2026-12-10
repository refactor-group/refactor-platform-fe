import { describe, it, expect } from 'vitest'
import { readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'

const E2E_DIR = path.resolve(__dirname, 'e2e')
const PHONE_MAX_WIDTH = 430
const PHONE_SIGNALS = /isMobile|hasTouch|\.tap\(|touchscreen/
const VIEWPORT_WIDTH = /\{\s*width:\s*(\d+),\s*height:/g
const RETIRED_TAGS = /@desktop|@chromium-only/

const PHONE_TAG_EXEMPT: Record<string, string> = {
  'new-session-dialog-layout.spec.ts':
    'Measures engine differences at phone widths it sets itself; the mobile projects would add nothing.',
}

const specs = readdirSync(E2E_DIR)
  .filter((name) => name.endsWith('.spec.ts'))
  .map((name) => ({ name, source: readFileSync(path.join(E2E_DIR, name), 'utf8') }))

function usesPhone(source: string): boolean {
  if (PHONE_SIGNALS.test(source)) return true
  return [...source.matchAll(VIEWPORT_WIDTH)].some(([, width]) => Number(width) <= PHONE_MAX_WIDTH)
}

describe('E2E browser tags', () => {
  it.each(specs.filter(({ name, source }) => usesPhone(source) && !(name in PHONE_TAG_EXEMPT)))(
    '$name exercises a phone, so it carries @phone',
    ({ source }) => {
      expect(source).toContain('@phone')
    }
  )

  it.each(specs)('$name carries no retired tag', ({ source }) => {
    expect(source).not.toMatch(RETIRED_TAGS)
  })
})
