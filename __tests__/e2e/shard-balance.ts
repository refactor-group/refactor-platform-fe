export interface ShardTest {
  key: string
  /** Tests that share a group must run in the same shard. */
  group: string
}

export type Timings = Readonly<Record<string, number>>

export interface Shard {
  keys: string[]
  ms: number
}

interface Group {
  id: string
  keys: string[]
  ms: number
}

const byKey = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0)

export function medianMs(timings: Timings): number {
  const sorted = Object.values(timings).sort((a, b) => a - b)
  if (!sorted.length) return 0
  const mid = Math.floor(sorted.length / 2)
  return Math.round(sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2)
}

function toGroups(tests: readonly ShardTest[], timings: Timings): Group[] {
  const fallback = medianMs(timings)
  const groups = new Map<string, Group>()
  for (const { key, group } of tests) {
    const entry = groups.get(group) ?? { id: group, keys: [], ms: 0 }
    entry.keys.push(key)
    entry.ms += timings[key] ?? fallback
    groups.set(group, entry)
  }
  return [...groups.values()].sort((a, b) => b.ms - a.ms || byKey(a.id, b.id))
}

/** Longest-first greedy: each group goes to the least-loaded shard, lowest index on ties. */
export function assignShards(tests: readonly ShardTest[], timings: Timings, total: number): Shard[] {
  const shards: Shard[] = Array.from({ length: total }, () => ({ keys: [], ms: 0 }))
  for (const group of toGroups(tests, timings)) {
    const lightest = shards.reduce((min, shard) => (shard.ms < min.ms ? shard : min))
    lightest.keys.push(...group.keys)
    lightest.ms += group.ms
  }
  for (const shard of shards) shard.keys.sort(byKey)
  return shards
}
