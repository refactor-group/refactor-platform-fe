import { readFileSync } from 'node:fs'
import path from 'node:path'
import type { FullConfig, Reporter, Suite, TestCase, TestRun } from '@playwright/test/reporter'
import { assignShards, type ShardTest, type Timings } from './shard-balance'

// Not in Playwright's public types; it is how the runner decides which tests must share a worker.
type ParallelMode = 'none' | 'default' | 'serial' | 'parallel'
const parallelMode = (suite: Suite) => (suite as unknown as { _parallelMode: ParallelMode })._parallelMode

const keyOf = (titles: string[]) => titles.filter(Boolean).join(' › ')
const fileSuiteOf = (test: TestCase) => {
  let suite = test.parent
  while (suite.type !== 'file') suite = suite.parent!
  return suite
}

/** Mirrors Playwright's test groups: serial and default-mode suites inside a parallel run stay whole, and so does a non-parallel file. */
function groupOf(test: TestCase): string {
  let insideParallel = false
  let outermostSequential: Suite | undefined
  for (let suite: Suite | undefined = test.parent; suite; suite = suite.parent) {
    const mode = parallelMode(suite)
    if (mode === 'serial' || mode === 'default') outermostSequential = suite
    insideParallel ||= mode === 'parallel'
  }
  if (!insideParallel) return keyOf(fileSuiteOf(test).titlePath())
  return keyOf((outermostSequential ?? test).titlePath())
}

/** Picks this shard's tests by measured duration (shard-timings.json) instead of Playwright's count-based split. */
export default class ShardReporter implements Reporter {
  printsToStdio() {
    return false
  }

  preprocess({ config, suite, testRun }: { config: FullConfig; suite: Suite; testRun: TestRun }) {
    if (!config.shard) return
    testRun.skipSharding()

    const timings: Timings = JSON.parse(readFileSync(path.join(__dirname, 'shard-timings.json'), 'utf8'))
    const tests = suite.allTests()
    const items: ShardTest[] = tests.map((test) => ({ key: keyOf(test.titlePath()), group: groupOf(test) }))
    const shards = assignShards(items, timings, config.shard.total)
    const kept = new Set(shards[config.shard.current - 1].keys)

    for (const project of suite.suites) {
      for (const file of project.suites) {
        const fileTests = file.allTests()
        const keep = fileTests.filter((test) => kept.has(keyOf(test.titlePath())))
        if (!keep.length) testRun.exclude(file)
        else for (const test of fileTests) if (!keep.includes(test)) testRun.exclude(test)
      }
      if (!project.allTests().length) testRun.exclude(project)
    }
  }
}
