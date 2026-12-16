import { createHmac, randomUUID } from 'node:crypto'
import { createServer, type IncomingMessage, type Server } from 'node:http'
import type { MeetingRecordingEndReason } from '@/types/meeting-recording'

/**
 * Stands in for Recall.ai on a local backend whose RECALL_AI_BASE_URL points here, and signs
 * the webhooks Recall would send. Used by the live countdown spec and scripts/recall-sim.ts.
 * Plain TypeScript (no enums) so Node runs it without a build step.
 */

/**
 * A Recall sub_code that the backend maps to each end reason. Not `stopped`: only our own
 * stop, through the app, records that.
 */
export const SUB_CODE_FOR: Record<Exclude<`${MeetingRecordingEndReason}`, 'stopped'>, string> = {
  everyone_left: 'timeout_exceeded_everyone_left',
  host_ended: 'call_ended_by_host',
  removed_by_host: 'bot_kicked_from_call',
  no_one_joined: 'timeout_exceeded_noone_joined',
  inactivity: 'timeout_exceeded_silence_detected',
  time_limit: 'call_ended_by_platform_max_length',
  // Not a Recall code: stands for one the backend doesn't know.
  other: 'recall_sim_unmapped_code',
}

export const isLocalUrl = (url: string) => ['localhost', '127.0.0.1'].includes(new URL(url).hostname)

export interface RecallMock {
  /** The bot the backend created for a coaching session, newest first. */
  botFor(sessionId: string): string | undefined
  has(botId: string): boolean
  close(): Promise<void>
}

const readBody = (req: IncomingMessage) =>
  new Promise<string>((resolve) => {
    let body = ''
    req.on('data', (chunk) => (body += chunk))
    req.on('end', () => resolve(body))
  })

function sessionIdIn(body: string): string | undefined {
  try {
    const sessionId = JSON.parse(body)?.metadata?.coaching_session_id
    return typeof sessionId === 'string' ? sessionId : undefined
  } catch {
    return undefined
  }
}

/**
 * Hands out a bot per create and accepts its leave_call. Reading a bot back says "still in
 * call" with no recordings, so nothing settles behind the test's back. Any other bot gets a
 * 500, which the backend's stall sweep leaves alone (a 404 would fail other dev recordings).
 */
export async function startRecallMock(port: number): Promise<RecallMock> {
  const sessionOf = new Map<string, string>()
  const server: Server = createServer(async (req, res) => {
    const reply = (status: number, body: unknown) => {
      res.writeHead(status, { 'content-type': 'application/json' })
      res.end(JSON.stringify(body))
    }
    const url = req.url ?? ''
    if (req.method === 'POST' && url === '/api/v1/bot/') {
      const sessionId = sessionIdIn(await readBody(req))
      if (sessionId === undefined) return reply(400, {})
      const id = `bot-sim-${randomUUID()}`
      sessionOf.set(id, sessionId)
      return reply(201, { id })
    }
    const botId = url.match(/^\/api\/v1\/bot\/([^/]+)\//)?.[1]
    if (!botId || !sessionOf.has(botId)) return reply(500, {})
    if (req.method === 'POST' && url.endsWith('/leave_call/')) return reply(200, {})
    if (req.method === 'GET') {
      return reply(200, { id: botId, status_changes: [{ code: 'in_call_recording' }], recordings: [] })
    }
    reply(500, {})
  })
  await new Promise<void>((resolve, reject) => {
    server.once('error', (error) => reject(new Error(`Recall mock can't listen on :${port}: ${error.message}`)))
    server.listen(port, '127.0.0.1', resolve)
  })
  return {
    botFor: (sessionId) => [...sessionOf].reverse().find(([, s]) => s === sessionId)?.[0],
    has: (botId) => sessionOf.has(botId),
    close: () => new Promise((resolve) => server.close(() => resolve())),
  }
}

type BotStatus = { code: string; sub_code: string }

/** Posts a Recall webhook to the backend, signed the way Recall's Svix does. */
export async function sendBotEvent(
  backend: string,
  secret: string,
  event: string,
  botId: string,
  status?: BotStatus
): Promise<void> {
  const data = status
    ? { data: { ...status, updated_at: new Date().toISOString() }, bot: { id: botId, metadata: {} } }
    : { bot: { id: botId } }
  const body = JSON.stringify({ event, data })
  const id = `msg_${randomUUID()}`
  const timestamp = Math.floor(Date.now() / 1000).toString()
  const key = Buffer.from(secret.replace(/^whsec_/, ''), 'base64')
  const signature = createHmac('sha256', key).update(`${id}.${timestamp}.${body}`).digest('base64')
  const response = await fetch(`${backend}/webhooks/recall_ai`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'svix-id': id,
      'svix-timestamp': timestamp,
      'svix-signature': `v1,${signature}`,
    },
    body,
  })
  if (!response.ok) throw new Error(`${event} webhook answered ${response.status}`)
}

export const botJoined = (backend: string, secret: string, botId: string) =>
  sendBotEvent(backend, secret, 'bot.in_call_recording', botId)

/** The bot leaves for `reason`, then shuts down, as Recall reports it. */
export async function botLeft(
  backend: string,
  secret: string,
  botId: string,
  reason: keyof typeof SUB_CODE_FOR
): Promise<void> {
  await sendBotEvent(backend, secret, 'bot.call_ended', botId, {
    code: 'call_ended',
    sub_code: SUB_CODE_FOR[reason],
  })
  await sendBotEvent(backend, secret, 'bot.done', botId)
}
