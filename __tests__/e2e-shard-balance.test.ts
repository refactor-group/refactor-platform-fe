import { describe, it, expect } from 'vitest'
import timingsFile from './e2e/shard-timings.json'
import { assignShards, medianMs, type ShardTest, type Timings } from './e2e/shard-balance'

const realTimings: Timings = timingsFile
const realTests: ShardTest[] = Object.keys(realTimings).map((key) => ({ key, group: key }))

const tests: ShardTest[] = [
  { key: 'a', group: 'a' },
  { key: 'b', group: 'b' },
  { key: 'c1', group: 'c' },
  { key: 'c2', group: 'c' },
  { key: 'c3', group: 'c' },
  { key: 'd', group: 'd' },
  { key: 'e', group: 'e' },
  { key: 'unknown', group: 'unknown' },
]
const timings: Timings = { a: 900, b: 800, c1: 100, c2: 100, c3: 100, d: 400, e: 300 }

const sorted = (keys: string[]) => [...keys].sort()

const SHARD_COUNTS = [4, 6]

describe('assignShards', () => {
  it.each(SHARD_COUNTS)('partitions the tests exactly across %i shards', (total) => {
    const all = assignShards(realTests, realTimings, total).flatMap((shard) => shard.keys)
    expect(all).toHaveLength(realTests.length)
    expect(sorted(all)).toEqual(sorted(realTests.map((test) => test.key)))
  })

  it('gives the same shards for the same tests in any order', () => {
    const first = assignShards(tests, timings, 3)
    expect(assignShards(tests, timings, 3)).toEqual(first)
    expect(assignShards([...tests].reverse(), timings, 3)).toEqual(first)
    expect(assignShards([...realTests].reverse(), realTimings, 4)).toEqual(assignShards(realTests, realTimings, 4))
  })

  it('keeps a group in one shard', () => {
    const shards = assignShards(tests, timings, 3)
    const holding = shards.filter((shard) => shard.keys.some((key) => key.startsWith('c')))
    expect(holding).toHaveLength(1)
    expect(holding[0].keys).toEqual(expect.arrayContaining(['c1', 'c2', 'c3']))
  })

  it.each(SHARD_COUNTS)('balances the measured suite across %i shards to within 15% of the mean', (total) => {
    const loads = assignShards(realTests, realTimings, total).map((shard) => shard.ms)
    const mean = loads.reduce((sum, ms) => sum + ms, 0) / loads.length
    expect(Math.max(...loads)).toBeLessThanOrEqual(mean * 1.15)
  })

  it('counts an unmeasured test at the median duration', () => {
    expect(medianMs(timings)).toBe(300)
    const [only] = assignShards(tests, timings, 1)
    expect(only.ms).toBe(900 + 800 + 300 + 400 + 300 + 300)
  })
})
