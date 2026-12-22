import type { CoachingSession } from '@/types/coaching-session'
import { None } from '@/types/option'

/**
 * Creates a mock CoachingSession for testing purposes.
 *
 * @param overrides - Partial CoachingSession to override default values
 * @returns A complete CoachingSession object with sensible defaults
 *
 * @example
 * const session = createMockCoachingSession({
 *   id: 'session-456',
 *   coaching_relationship_id: 'rel-456'
 * })
 */
export function createMockCoachingSession(
  overrides?: Partial<CoachingSession>
): CoachingSession {
  const now = new Date().toISOString()

  return {
    id: 'session-123',
    coaching_relationship_id: 'rel-123',
    date: now,
    duration_minutes: 60,
    organization_id: None,
    move_request: None,
    created_at: now,
    updated_at: now,
    ...overrides,
  }
}
