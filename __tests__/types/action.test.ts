import { describe, it, expect } from 'vitest'
import { isAction, sortActionArray, sortByPositionMap, sortByDateField } from '@/types/action'
import { SortOrder } from '@/types/sorting'
import { ItemStatus } from '@/types/general'
import { Some, None } from '@/types/option'
import { DateTime } from 'ts-luxon'
import { wireInstantOf } from '@/types/wire-instant'
import type { Action } from '@/types/action'

const makeAction = (id: string, createdAt: string, updatedAt: string): Action => ({
  id,
  coaching_session_id: 'session-1',
  goal_id: None,
  user_id: 'user-1',
  body: `Action ${id}`,
  status: ItemStatus.NotStarted,
  status_changed_at: DateTime.now(),
  due_by: Some(DateTime.now()),
  created_at: DateTime.fromISO(createdAt),
  updated_at: DateTime.fromISO(updatedAt),
  updated_at_wire: wireInstantOf(DateTime.fromISO(updatedAt)),
  assignee_ids: [],
  viewer_last_reviewed_at: None,
})

describe('isAction — goal_id field', () => {
  const baseAction = {
    id: 'action-1',
    coaching_session_id: 'session-1',
    user_id: 'user-1',
    body: 'Test action',
    status: ItemStatus.NotStarted,
    status_changed_at: '2026-03-01T00:00:00Z',
    due_by: '2026-03-15T00:00:00Z',
    created_at: '2026-03-01T00:00:00Z',
    updated_at: '2026-03-01T00:00:00Z',
    assignee_ids: [],
  }

  it('accepts action with goal_id as a valid UUID string', () => {
    expect(isAction({ ...baseAction, goal_id: 'goal-uuid-123' })).toBe(true)
  })

  it('accepts action with goal_id as null (backend sends null for unlinked)', () => {
    expect(isAction({ ...baseAction, goal_id: null })).toBe(true)
  })

  it('accepts action with goal_id absent (optional field)', () => {
    expect(isAction({ ...baseAction })).toBe(true)
  })

  it('rejects action with goal_id as a number (wrong type)', () => {
    expect(isAction({ ...baseAction, goal_id: 123 })).toBe(false)
  })
})

describe('sortActionArray', () => {
  const actions = [
    makeAction('b', '2026-02-02', '2026-02-10'),
    makeAction('a', '2026-02-01', '2026-02-12'),
    makeAction('c', '2026-02-03', '2026-02-08'),
  ]

  it('sorts by created_at ascending', () => {
    const sorted = sortActionArray(actions, SortOrder.Asc, 'created_at')
    expect(sorted.map((a) => a.id)).toEqual(['a', 'b', 'c'])
  })

  it('sorts by created_at descending', () => {
    const sorted = sortActionArray(actions, SortOrder.Desc, 'created_at')
    expect(sorted.map((a) => a.id)).toEqual(['c', 'b', 'a'])
  })

  it('sorts by updated_at ascending', () => {
    const sorted = sortActionArray(actions, SortOrder.Asc, 'updated_at')
    expect(sorted.map((a) => a.id)).toEqual(['c', 'b', 'a'])
  })

  it('sorts by updated_at descending', () => {
    const sorted = sortActionArray(actions, SortOrder.Desc, 'updated_at')
    expect(sorted.map((a) => a.id)).toEqual(['a', 'b', 'c'])
  })

  it('defaults to updated_at when no field specified', () => {
    const sorted = sortActionArray(actions, SortOrder.Asc)
    expect(sorted.map((a) => a.id)).toEqual(['c', 'b', 'a'])
  })

  it('does not mutate the original array', () => {
    const original = [...actions]
    sortActionArray(actions, SortOrder.Asc, 'created_at')
    expect(actions.map((a) => a.id)).toEqual(original.map((a) => a.id))
  })

  describe('deterministic tiebreaker', () => {
    it('should produce stable order when primary sort field values are equal', () => {
      const sameDueBy = DateTime.fromISO('2026-02-10')
      const tiedActions = [
        { ...makeAction('zzz', '2026-02-01', '2026-02-10'), due_by: Some(sameDueBy) },
        { ...makeAction('aaa', '2026-02-01', '2026-02-10'), due_by: Some(sameDueBy) },
        { ...makeAction('mmm', '2026-02-01', '2026-02-10'), due_by: Some(sameDueBy) },
      ]

      const sorted = sortActionArray(tiedActions, SortOrder.Desc, 'due_by')
      // Primary field is equal for all; tiebreaker sorts ascending by id
      expect(sorted.map((a) => a.id)).toEqual(['aaa', 'mmm', 'zzz'])
    })

    it('should maintain primary sort order when values differ', () => {
      const distinctActions = [
        { ...makeAction('b', '2026-02-02', '2026-02-10'), due_by: Some(DateTime.fromISO('2026-02-05')) },
        { ...makeAction('a', '2026-02-01', '2026-02-12'), due_by: Some(DateTime.fromISO('2026-02-10')) },
        { ...makeAction('c', '2026-02-03', '2026-02-08'), due_by: Some(DateTime.fromISO('2026-02-01')) },
      ]

      const sorted = sortActionArray(distinctActions, SortOrder.Desc, 'due_by')
      expect(sorted.map((a) => a.id)).toEqual(['a', 'b', 'c'])
    })

    it('sorts undated (None due_by) actions last without throwing, in both directions', () => {
      const dated = { ...makeAction('dated', '2026-02-01', '2026-02-10'), due_by: Some(DateTime.fromISO('2026-02-05')) }
      const undated = { ...makeAction('undated', '2026-02-01', '2026-02-10'), due_by: None }

      const asc = sortActionArray([undated, dated], SortOrder.Asc, 'due_by')
      expect(asc.map((a) => a.id)).toEqual(['dated', 'undated'])

      const desc = sortActionArray([undated, dated], SortOrder.Desc, 'due_by')
      expect(desc.map((a) => a.id)).toEqual(['dated', 'undated'])
    })

    it('breaks ties between two undated actions by id', () => {
      const a = { ...makeAction('zzz', '2026-02-01', '2026-02-10'), due_by: None }
      const b = { ...makeAction('aaa', '2026-02-01', '2026-02-10'), due_by: None }

      const sorted = sortActionArray([a, b], SortOrder.Desc, 'due_by')
      expect(sorted.map((x) => x.id)).toEqual(['aaa', 'zzz'])
    })

    it('should be idempotent — sorting twice yields the same order', () => {
      const sameDueBy = DateTime.fromISO('2026-02-10')
      const tiedActions = [
        { ...makeAction('c', '2026-02-01', '2026-02-10'), due_by: Some(sameDueBy) },
        { ...makeAction('a', '2026-02-01', '2026-02-10'), due_by: Some(sameDueBy) },
        { ...makeAction('b', '2026-02-01', '2026-02-10'), due_by: Some(sameDueBy) },
      ]

      const first = sortActionArray(tiedActions, SortOrder.Asc, 'due_by')
      const second = sortActionArray(first, SortOrder.Asc, 'due_by')
      expect(first.map((a) => a.id)).toEqual(second.map((a) => a.id))
    })
  })
})

describe('sortByPositionMap', () => {
  const items = [
    { id: 'c', name: 'Charlie' },
    { id: 'a', name: 'Alice' },
    { id: 'b', name: 'Bob' },
  ]
  const getId = (item: { id: string }) => item.id

  it('sorts items according to position map', () => {
    const positions = new Map([['a', 0], ['b', 1], ['c', 2]])
    const sorted = sortByPositionMap(items, getId, positions)
    expect(sorted.map((i) => i.id)).toEqual(['a', 'b', 'c'])
  })

  it('preserves original order when positions match input order', () => {
    const positions = new Map([['c', 0], ['a', 1], ['b', 2]])
    const sorted = sortByPositionMap(items, getId, positions)
    expect(sorted.map((i) => i.id)).toEqual(['c', 'a', 'b'])
  })

  it('places items not in the map at the end', () => {
    const positions = new Map([['a', 0], ['c', 1]])
    const sorted = sortByPositionMap(items, getId, positions)
    expect(sorted.map((i) => i.id)).toEqual(['a', 'c', 'b'])
  })

  it('does not mutate the original array', () => {
    const positions = new Map([['a', 0], ['b', 1], ['c', 2]])
    const original = [...items]
    sortByPositionMap(items, getId, positions)
    expect(items.map((i) => i.id)).toEqual(original.map((i) => i.id))
  })

  it('returns empty array for empty input', () => {
    const positions = new Map([['a', 0]])
    expect(sortByPositionMap([], getId, positions)).toEqual([])
  })

  it('works with an empty position map (all items go to end, order preserved)', () => {
    const sorted = sortByPositionMap(items, getId, new Map())
    expect(sorted.map((i) => i.id)).toEqual(['c', 'a', 'b'])
  })

  it('places an item with a negative position before all zero-indexed items', () => {
    const positions = new Map([['a', 0], ['b', 1], ['c', -1]])
    const sorted = sortByPositionMap(items, getId, positions)
    expect(sorted.map((i) => i.id)).toEqual(['c', 'a', 'b'])
  })
})

describe('sortByDateField', () => {
  const items = [
    { id: 'b', date: DateTime.fromISO('2026-02-10') },
    { id: 'a', date: DateTime.fromISO('2026-02-01') },
    { id: 'c', date: DateTime.fromISO('2026-02-05') },
  ]
  const getDate = (item: { date: DateTime }) => item.date

  it('sorts items by date ascending (earliest first)', () => {
    const sorted = sortByDateField(items, getDate)
    expect(sorted.map((i) => i.id)).toEqual(['a', 'c', 'b'])
  })

  it('does not mutate the original array', () => {
    const original = [...items]
    sortByDateField(items, getDate)
    expect(items.map((i) => i.id)).toEqual(original.map((i) => i.id))
  })

  it('returns empty array for empty input', () => {
    expect(sortByDateField([], getDate)).toEqual([])
  })
})
