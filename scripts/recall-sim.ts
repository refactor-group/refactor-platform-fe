// Simulates Recall.ai for manual testing against a local backend: serves the fake Recall API
// the backend's RECALL_AI_BASE_URL points at, and sends the signed webhooks for a session's
// bot on command. See docs/test-plans/session_countdown_manual_testing.md, Part 7.
//
// Usage (Node 24 runs TypeScript directly):
//   RECALL_AI_WEBHOOK_SECRET=whsec_... npm run recall-sim
// Env: LIVE_BACKEND_URL (default http://localhost:4000), RECALL_MOCK_PORT (default 4900).

import { createInterface } from 'node:readline'
import { botJoined, botLeft, isLocalUrl, startRecallMock, SUB_CODE_FOR } from '../__tests__/e2e/recall-sim.ts'

const BACKEND = process.env.LIVE_BACKEND_URL ?? 'http://localhost:4000'
const PORT = Number(process.env.RECALL_MOCK_PORT ?? 4900)
const SECRET = process.env.RECALL_AI_WEBHOOK_SECRET ?? ''

type Reason = keyof typeof SUB_CODE_FOR
const REASONS = Object.keys(SUB_CODE_FOR) as Reason[]
const isReason = (value: string): value is Reason => (REASONS as string[]).includes(value)

const HELP = `Commands (a session is its id or its page URL):
  join <session>            the session's bot is in the call and recording
  end <session> <reason>    the bot leaves; reason is one of:
                            ${REASONS.join(', ')}
  help, quit`

if (!SECRET) throw new Error('Set RECALL_AI_WEBHOOK_SECRET to the backend’s webhook secret.')
if (!isLocalUrl(BACKEND)) throw new Error(`Refusing a non-local backend: ${BACKEND}`)

const recall = await startRecallMock(PORT)
console.log(`Fake Recall on http://127.0.0.1:${PORT}; webhooks go to ${BACKEND}.\n${HELP}`)

const sessionIdOf = (arg: string) => arg.split(/[/?#]/).filter(Boolean).find((part) => /^[0-9a-f-]{36}$/i.test(part)) ?? arg

async function run(line: string): Promise<boolean> {
  const [command, session, reason] = line.trim().split(/\s+/)
  if (!command) return true
  if (command === 'quit') return false
  if (command === 'help') return console.log(HELP), true
  const botId = session ? recall.botFor(sessionIdOf(session)) : undefined
  if ((command !== 'join' && command !== 'end') || !session) return console.log(HELP), true
  if (!botId) {
    console.log('No bot for that session yet: join it with transcription in the browser first.')
    return true
  }
  if (command === 'join') {
    await botJoined(BACKEND, SECRET, botId)
    console.log(`Bot ${botId} is in the call.`)
  } else if (reason && isReason(reason)) {
    await botLeft(BACKEND, SECRET, botId, reason)
    console.log(`Bot ${botId} left: ${reason} (${SUB_CODE_FOR[reason]}).`)
  } else {
    console.log(`Reason must be one of: ${REASONS.join(', ')}`)
  }
  return true
}

const lines = createInterface({ input: process.stdin, output: process.stdout, prompt: 'recall-sim> ' })
lines.prompt()
for await (const line of lines) {
  const keepGoing = await run(line).catch((error: unknown) => (console.log(String(error)), true))
  if (!keepGoing) break
  lines.prompt()
}
lines.close()
await recall.close()
