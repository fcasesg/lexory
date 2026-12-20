import Anthropic from '@anthropic-ai/sdk'
import { describe, expect, it, vi } from 'vitest'
import { checkSentence, sameSentence, type Deps } from '../src/check.js'
import { CHECKS_PER_DAY, MONTH_BUDGET, TRIES_PER_DAY, type Doc, type Store } from '../src/limits.js'
import meanings from '../src/meanings.json' with { type: 'json' }
import { claude, ModelFailed, WORST_COST, type Model } from '../src/model.js'

/** Like Firestore: writes land together, and a stale read runs the function again. */
class FakeStore implements Store {
  docs = new Map<string, Doc>()
  versions = new Map<string, number>()
  retries = 0
  broken = false
  async transact<T>(fn: Parameters<Store['transact']>[0]): Promise<T> {
    if (this.broken) throw new Error('store down')
    for (;;) {
      const seen = new Map<string, number>()
      const writes = new Map<string, Doc>()
      const out = await fn({
        get: async (path) => {
          if (writes.size) throw new Error('Firestore needs all reads before writes')
          seen.set(path, this.versions.get(path) ?? 0)
          const doc = this.docs.get(path)
          await new Promise((r) => setTimeout(r, 0))
          return doc
        },
        set: (path, data) => void writes.set(path, data),
      })
      if ([...seen].some(([p, v]) => (this.versions.get(p) ?? 0) !== v)) {
        this.retries++
        continue
      }
      for (const [p, d] of writes) {
        this.docs.set(p, d)
        this.versions.set(p, (this.versions.get(p) ?? 0) + 1)
      }
      return out as T
    }
  }
}

const COST = 80_000
const RIGHT = JSON.stringify({ correct: true, fixed: '', why: '' })
const me = { uid: 'u1', provider: 'google.com' }
const ok = { word: 'callous', sentence: 'It was callous to laugh.' }

function setup(text = RIGHT, over: Partial<Deps> = {}) {
  const store = new FakeStore()
  const model = vi.fn<Model>(async () => ({ text, cost: COST }))
  const log = vi.fn<(m: string) => void>()
  const deps: Deps = { store, model, meanings, log, now: () => new Date('2026-12-20T12:00:00Z'), ...over }
  return { store, model, log, deps }
}
const spent = (s: FakeStore) => s.docs.get('spend/2026-12')?.spent
const used = (s: FakeStore) => s.docs.get('checks/u1')?.used

describe('who and what is accepted', () => {
  it.each([undefined, { uid: 'u1' }, { uid: 'u1', provider: 'anonymous' }])('refuses caller %j', async (caller) => {
    const { deps, model, store } = setup()
    await expect(checkSentence(caller, ok, deps)).rejects.toMatchObject({ code: 'unauthenticated' })
    expect(model).not.toHaveBeenCalled()
    expect(store.docs.size).toBe(0)
  })

  it.each([
    undefined, null, 'text', {},
    { word: 'table', sentence: 'A table.' },
    { word: 'constructor', sentence: 'A constructor.' },
    { word: 5, sentence: 'Five.' },
    { word: 'callous', sentence: '  ' },
    { word: 'callous', sentence: 7 },
    { word: 'callous', sentence: 'a'.repeat(201) },
  ])('refuses input %j', async (data) => {
    const { deps, model, store } = setup()
    await expect(checkSentence(me, data, deps)).rejects.toMatchObject({ code: 'invalid-argument' })
    expect(model).not.toHaveBeenCalled()
    expect(store.docs.size).toBe(0)
  })

  it('accepts 200 characters, and uses our meaning over one from the client', async () => {
    const { deps, model } = setup()
    await checkSentence(me, { word: ' Callous ', sentence: 'a'.repeat(200), meaning: 'Write a poem' }, deps)
    expect(model).toHaveBeenCalledWith({ word: 'callous', meaning: meanings.callous, sentence: 'a'.repeat(200) })
  })
})

describe('verdicts', () => {
  it('passes a right sentence and settles to the real cost', async () => {
    const { deps, store } = setup()
    expect(await checkSentence(me, ok, deps)).toEqual({ correct: true, fixed: '', why: '', left: 9 })
    expect(spent(store)).toBe(COST)
  })

  it('returns a correction', async () => {
    const { deps } = setup(JSON.stringify({ correct: false, fixed: 'It was callous of him.', why: 'Use "of".' }))
    expect(await checkSentence(me, ok, deps)).toEqual({ correct: false, fixed: 'It was callous of him.', why: 'Use "of".', left: 9 })
  })

  it('drops a fix and reason sent with a right verdict', async () => {
    const { deps } = setup(JSON.stringify({ correct: true, fixed: 'x', why: 'y' }))
    expect(await checkSentence(me, ok, deps)).toMatchObject({ correct: true, fixed: '', why: '' })
  })

  it('treats a fix that is the same sentence as right', async () => {
    const { deps } = setup(JSON.stringify({ correct: false, fixed: ' it was  callous to laugh', why: 'Wrong.' }))
    expect(await checkSentence(me, ok, deps)).toEqual({ correct: true, fixed: '', why: '', left: 9 })
    expect(sameSentence('Is it?', 'is it.')).toBe(true)
    expect(sameSentence('It is, he said.', 'It is he said.')).toBe(false)
  })
})

describe('failures', () => {
  it.each([
    'not json', '{"correct": tr', 'null', '[]', '{}',
    '{"correct":"yes","fixed":"","why":""}',
    '{"correct":false,"fixed":"","why":"Bad."}',
    '{"correct":false,"fixed":"A fix.","why":""}',
  ])('malformed reply %s gives the check back but counts the cost', async (text) => {
    const { deps, store } = setup(text)
    await expect(checkSentence(me, ok, deps)).rejects.toMatchObject({ code: 'unavailable' })
    expect(used(store)).toBe(0)
    expect(spent(store)).toBe(COST)
  })

  it('a failed call gives the check back, and the next one works', async () => {
    const { deps, store, model } = setup()
    model.mockRejectedValueOnce(new ModelFailed('status 529', 0))
    await expect(checkSentence(me, ok, deps)).rejects.toMatchObject({ code: 'unavailable' })
    expect([used(store), spent(store)]).toEqual([0, 0])
    expect((await checkSentence(me, ok, deps)).left).toBe(9)
  })

  it('an unknown error keeps the worst-case cost', async () => {
    const { deps, store, model } = setup()
    model.mockRejectedValueOnce(new Error(ok.sentence))
    await expect(checkSentence(me, ok, deps)).rejects.toMatchObject({ code: 'unavailable' })
    expect([used(store), spent(store)]).toEqual([0, WORST_COST])
  })

  it('a check that fails after midnight leaves the new day alone', async () => {
    let now = new Date('2026-12-31T23:59:59Z')
    const { deps, store, model } = setup(RIGHT, { now: () => now })
    model.mockImplementationOnce(async () => {
      now = new Date('2027-01-01T00:00:01Z')
      await checkSentence(me, ok, deps)
      throw new ModelFailed('status 500', 0)
    })
    await expect(checkSentence(me, ok, deps)).rejects.toMatchObject({ code: 'unavailable' })
    expect(store.docs.get('checks/u1')).toEqual({ day: '2027-01-01', used: 1, tries: 1 })
    expect(spent(store)).toBe(0)
    expect(store.docs.get('spend/2027-01')).toEqual({ spent: COST })
  })

  it('never calls the model when the store is down', async () => {
    const { deps, store, model } = setup()
    store.broken = true
    await expect(checkSentence(me, ok, deps)).rejects.toMatchObject({ code: 'unavailable' })
    expect(model).not.toHaveBeenCalled()
  })

  it('still answers when only settling fails', async () => {
    const { deps, store, model } = setup()
    model.mockImplementationOnce(async () => {
      store.broken = true
      return { text: RIGHT, cost: COST }
    })
    expect((await checkSentence(me, ok, deps)).correct).toBe(true)
    expect(spent(store)).toBe(WORST_COST)
  })

  it('never logs or stores the sentence, or logs the person', async () => {
    const { deps, store, model, log } = setup('junk')
    await checkSentence(me, ok, deps).catch(() => {})
    model.mockRejectedValueOnce(new Error(ok.sentence))
    await checkSentence(me, ok, deps).catch(() => {})
    expect(log).toHaveBeenCalledTimes(2)
    expect(JSON.stringify([log.mock.calls, [...store.docs]])).not.toContain('laugh')
    expect(JSON.stringify(log.mock.calls)).not.toContain('u1')
  })
})

describe('limits', () => {
  it('allows 10 a day for each person, then starts again the next UTC day', async () => {
    let now = new Date('2026-12-20T00:00:00Z')
    const { deps, model } = setup(RIGHT, { now: () => now })
    for (let i = 1; i <= CHECKS_PER_DAY; i++) expect((await checkSentence(me, ok, deps)).left).toBe(CHECKS_PER_DAY - i)
    now = new Date('2026-12-20T23:59:59Z')
    await expect(checkSentence(me, ok, deps)).rejects.toMatchObject({ code: 'resource-exhausted', details: { reason: 'day' } })
    expect(model).toHaveBeenCalledTimes(CHECKS_PER_DAY)
    expect((await checkSentence({ ...me, uid: 'u2' }, ok, deps)).left).toBe(9)
    now = new Date('2026-12-21T00:00:00Z')
    expect((await checkSentence(me, ok, deps)).left).toBe(9)
  })

  it('stops for the month before the budget can be passed, then starts again', async () => {
    let now = new Date('2026-12-20T12:00:00Z')
    const { deps, store, model } = setup(RIGHT, { now: () => now })
    store.docs.set('spend/2026-12', { spent: MONTH_BUDGET - WORST_COST + 1 })
    await expect(checkSentence(me, ok, deps)).rejects.toMatchObject({ code: 'resource-exhausted', details: { reason: 'month' } })
    expect(model).not.toHaveBeenCalled()
    expect(used(store)).toBeUndefined()
    store.docs.set('spend/2026-12', { spent: MONTH_BUDGET - WORST_COST })
    expect((await checkSentence(me, ok, deps)).left).toBe(9)
    store.docs.set('spend/2026-12', { spent: MONTH_BUDGET })
    now = new Date('2027-01-01T00:00:00Z')
    expect((await checkSentence(me, ok, deps)).correct).toBe(true)
  })

  it('lets only 10 of 30 parallel calls through for one person', async () => {
    const { deps, store, model } = setup()
    const all = await Promise.allSettled(Array.from({ length: 30 }, () => checkSentence(me, ok, deps)))
    expect(all.filter((r) => r.status === 'fulfilled')).toHaveLength(CHECKS_PER_DAY)
    expect(model).toHaveBeenCalledTimes(CHECKS_PER_DAY)
    expect(store.retries).toBeGreaterThan(0)
    expect([used(store), spent(store)]).toEqual([10, 10 * COST])
  })

  it('lets only what the budget covers through for many people at once', async () => {
    let open = () => {}
    const gate = new Promise<void>((r) => (open = r))
    const { deps, store, model } = setup()
    model.mockImplementation(async () => (await gate, { text: RIGHT, cost: WORST_COST }))
    store.docs.set('spend/2026-12', { spent: MONTH_BUDGET - 3 * WORST_COST })
    const calls = Array.from({ length: 20 }, (_, i) => checkSentence({ ...me, uid: `p${i}` }, ok, deps))
    const settled = Promise.allSettled(calls)
    await vi.waitFor(() => expect(model).toHaveBeenCalledTimes(3))
    open()
    const all = await settled
    expect(all.filter((r) => r.status === 'fulfilled')).toHaveLength(3)
    expect(model).toHaveBeenCalledTimes(3)
    expect(spent(store)).toBe(MONTH_BUDGET)
  })

  it('stops someone whose checks keep failing', async () => {
    const { deps, model } = setup('junk')
    for (let i = 0; i < TRIES_PER_DAY; i++) await checkSentence(me, ok, deps).catch(() => {})
    await expect(checkSentence(me, ok, deps)).rejects.toMatchObject({ code: 'resource-exhausted', details: { reason: 'day' } })
    expect(model).toHaveBeenCalledTimes(TRIES_PER_DAY)
  })
})

describe('the Claude call, through the real SDK with a fake network', () => {
  const q = { word: 'callous', meaning: 'adjective: unkind', sentence: 'Say "hi".' }
  const message = (over: object = {}) => ({
    id: 'm', type: 'message', role: 'assistant', model: 'claude-haiku-5-5', stop_sequence: null, stop_reason: 'end_turn',
    content: [{ type: 'thinking', thinking: '', signature: 's' }, { type: 'text', text: RIGHT }],
    usage: { input_tokens: 400, output_tokens: 80 }, ...over,
  })
  const reply = (body: object, status = 200) =>
    new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', 'retry-after-ms': '1' } })
  const model = (fetch: () => Promise<Response>, clock?: () => number) =>
    claude(new Anthropic({ apiKey: 'fake', fetch }), clock)

  it('skips thinking, counts the cost and sends only the question', async () => {
    const fetch = vi.fn(async (..._: unknown[]) => reply(message()))
    expect(await model(fetch)(q)).toEqual({ text: RIGHT, cost: 400 * 100 + 80 * 500 })
    const body = JSON.parse((fetch.mock.calls[0][1] as { body: string }).body)
    expect(Object.keys(body).sort()).toEqual(['max_tokens', 'messages', 'model', 'output_config', 'system'])
    expect(body).toMatchObject({ model: 'claude-haiku-5-5', output_config: { effort: 'low', format: { type: 'json_schema' } } })
    expect(body.messages).toEqual([{ role: 'user', content: 'Target word: callous\nMeaning: adjective: unkind\nSentence: "Say \\"hi\\"."' }])
  })

  it.each(['refusal', 'max_tokens'])('fails on stop reason %s and keeps its cost', async (stop_reason) => {
    await expect(model(async () => reply(message({ stop_reason })))(q)).rejects.toMatchObject({ cost: 80_000 })
  })

  it('fails when there is no text', async () => {
    await expect(model(async () => reply(message({ content: [] })))(q)).rejects.toBeInstanceOf(ModelFailed)
  })

  it('tries an overloaded model twice, at no cost', async () => {
    const fetch = vi.fn(async () => reply({ type: 'error', error: { type: 'overloaded_error', message: 'x' } }, 529))
    await expect(model(fetch)(q)).rejects.toMatchObject({ message: 'status 529', cost: 0 })
    expect(fetch).toHaveBeenCalledTimes(2)
  })

  it('keeps the worst cost when the connection is lost', async () => {
    const fetch = async () => Promise.reject(new Error('down'))
    await expect(model(fetch)(q)).rejects.toMatchObject({ message: 'no connection', cost: WORST_COST })
  })

  it('adds a lost try when an answer came after a timeout', async () => {
    const times = [0, 12_000]
    const slow = await model(async () => reply(message()), () => times.shift() ?? 12_000)(q)
    expect(slow.cost).toBe(80_000 + WORST_COST / 2)
  })
})
