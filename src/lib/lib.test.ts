import { describe, expect, it } from 'vitest'
import { mergeProgress, sameProgress } from './merge'
import { createSyncer } from './syncer'
import { choiceOptions, deck, definitionOptions, shuffle, splitAround, usesWord } from './deck'
import { buildReview, buildRound, emptyProgress, practisedOn, record, setGoal, setKnown, missingProof, strengthOf, type Progress, type WordProgress } from './schedule'
import { dayKey, streak } from './streak'

const same = <T,>(a: T[]) => a
const day = (n: number) => new Date(2027, 0, n, 12)
const key = (n: number) => dayKey(day(n))
const words = deck.map((c) => c.word)
const gapDays = (p: Progress, w: string, from: Date) => Math.round((+new Date(p.words[w].memory.due) - +from) / 864e5)

describe('streak', () => {
  it('counts days in a row, and today does not break it before it is over', () => {
    expect(streak([key(1), key(2), key(3)], key(3)).count).toBe(3)
    expect(streak([key(1), key(2), key(3)], key(4)).count).toBe(3)
  })
  it('forgives one missed day', () => {
    const s = streak([key(1), key(2), key(4)], key(4))
    expect(s.count).toBe(3)
    expect(s.week.slice(-4)).toEqual(['hit', 'hit', 'free', 'hit'])
  })
  it('resets on two missed days in a row', () => expect(streak([key(1), key(2), key(5)], key(5)).count).toBe(1))
  it('resets on a second miss within a week', () => expect(streak([key(1), key(3), key(5)], key(5)).count).toBe(1))
  it('forgives again once a week has passed', () => {
    expect(streak([1, 3, 4, 5, 6, 7, 8, 10].map(key), key(10)).count).toBe(8)
  })
  it('starts at zero', () => expect(streak([], key(1)).count).toBe(0))
  it('survives the spring clock change', () => {
    const d = [27, 28, 29].map((n) => dayKey(new Date(2027, 2, n, 12)))
    expect(streak(d, d[2]).count).toBe(3)
  })
})

describe('scheduling', () => {
  const start = (w: string, r: 'right' | 'wrong' | 'helped') => record(emptyProgress(), w, 'guess', r, day(1))
  const kinds = (steps: { kind: string }[]) => steps.map((s) => s.kind).filter((k) => k !== 'new')

  it('brings a missed word back sooner than a remembered one, and spaces out success', () => {
    const right = start('teem', 'right')
    const first = gapDays(right, 'teem', day(1))
    expect(gapDays(start('teem', 'wrong'), 'teem', day(1))).toBeLessThan(first)
    expect(gapDays(start('teem', 'helped'), 'teem', day(1))).toBeLessThan(first)
    const again = new Date(right.words.teem.memory.due)
    expect(gapDays(record(right, 'teem', 'gap', 'right', again), 'teem', again)).toBeGreaterThan(first)
  })
  it('gives the same result after being saved and loaded', () => {
    const p = start('teem', 'right')
    const copy = JSON.parse(JSON.stringify(p)) as Progress
    expect(+new Date(record(copy, 'teem', 'gap', 'right', day(5)).words.teem.memory.due))
      .toBe(+new Date(record(p, 'teem', 'gap', 'right', day(5)).words.teem.memory.due))
  })
  it('introduces new words before testing them, each test a different exercise', () => {
    for (let i = 0; i < 200; i++) {
      const r = buildRound(emptyProgress(), words, day(1), shuffle)
      expect(r.slice(0, 3).every((s) => s.kind === 'new')).toBe(true)
      expect(new Set(r.slice(3).map((s) => s.word))).toEqual(new Set(r.slice(0, 3).map((s) => s.word)))
      expect(new Set(kinds(r)).size).toBe(3)
    }
  })
  it('mixes at least three kinds of exercise in a review round, and never repeats a word the same way', () => {
    let p = emptyProgress()
    for (const w of words.slice(0, 6)) p = record(p, w, 'guess', 'wrong', day(1))
    for (let i = 0; i < 200; i++) {
      const r = buildRound(p, words, day(9), shuffle)
      expect(r).toHaveLength(5)
      expect(new Set(kinds(r)).size).toBe(3)
      expect(kinds(r)).not.toContain('guess')
    }
  })
  it('leaves out known words until they are put back', () => {
    let p = start(words[0], 'wrong')
    p = setKnown(p, words[0], true, day(2))
    expect(buildRound(p, words, day(9), same).some((s) => s.word === words[0])).toBe(false)
    p = setKnown(p, words[0], false, day(3))
    expect(buildRound(p, words, day(9), same).some((s) => s.word === words[0])).toBe(true)
  })
  it('always has something to practise, unless everything is known', () => {
    let p = emptyProgress()
    for (const w of words) p = record(p, w, 'guess', 'right', day(1))
    expect(buildRound(p, words, day(1), same)).toHaveLength(5)
    for (const w of words) p = setKnown(p, w, true, day(1))
    expect(buildRound(p, words, day(1), same)).toEqual([])
  })
  it('counts each word once a day and keeps a reached day if the goal goes up', () => {
    let p = record(start('teem', 'right'), 'teem', 'gap', 'right', day(1))
    expect(practisedOn(p, key(1))).toBe(1)
    p = setGoal(p, 1, day(1))
    expect(setGoal(p, 20, day(1)).hits).toEqual([key(1)])
  })
})

describe('strength', () => {
  const now = day(40)
  const word = (stability: number, extra: Partial<WordProgress> = {}): Progress => {
    const p = record(emptyProgress(), 'teem', 'guess', 'right', day(39))
    return { ...p, words: { teem: { ...p.words.teem, memory: { ...p.words.teem.memory, stability }, ...extra } } }
  }
  const level = (p: Progress, at = now) => strengthOf(p.words.teem, at)
  const both = { typed: true, said: true }

  it('stays weak on recognition alone, however well remembered', () => {
    let p = emptyProgress()
    let at = day(1)
    for (let i = 0; i < 6; i++) {
      p = record(p, 'teem', i % 2 ? 'choice' : 'guess', 'right', at)
      at = new Date(p.words.teem.memory.due)
    }
    expect(p.words.teem.memory.stability).toBeGreaterThan(21)
    expect(strengthOf(p.words.teem, new Date(p.words.teem.memory.last_review!))).toBe('weak')
    expect(missingProof(p.words.teem)).toBe('gap')
  })
  it('needs typing for mid, and also a sentence for strong', () => {
    expect(level(record(word(10), 'teem', 'gap', 'helped', now))).toBe('weak')
    const mid = record(word(30), 'teem', 'gap', 'right', now)
    expect(level(mid)).toBe('mid')
    expect(missingProof(mid.words.teem)).toBe('say')
    expect(level(record(mid, 'teem', 'say', 'helped', day(45)), day(45))).toBe('mid')
    expect(level(record(mid, 'teem', 'say', 'right', day(45), false), day(45))).toBe('mid')
    expect(level(record(mid, 'teem', 'say', 'right', day(45)), day(45))).toBe('strong')
  })
  it('needs a lasting memory as well as proof', () => {
    let p = record(emptyProgress(), 'teem', 'gap', 'right', day(1))
    p = record(p, 'teem', 'say', 'right', day(1))
    expect(level(p, day(1))).toBe('weak')
  })
  it('drops one level on a miss and wins it back only on a later day', () => {
    const strong = word(40, { ...both, level: 'strong' })
    const missed = record(strong, 'teem', 'guess', 'wrong', now)
    expect(level(missed)).toBe('mid')
    const same = record(missed, 'teem', 'gap', 'right', now)
    expect(level(same)).toBe('mid')
    expect(level(record(same, 'teem', 'choice', 'right', day(41)), day(41))).toBe('strong')
  })
  it('two misses drop two levels', () => {
    const once = record(word(40, { ...both, level: 'strong' }), 'teem', 'guess', 'wrong', now)
    expect(level(record(once, 'teem', 'gap', 'wrong', day(41)), day(41))).toBe('weak')
  })
  it('fades one level when left too long, and one good review restores it', () => {
    const strong = word(21, { ...both, level: 'strong' })
    const late = day(400)
    expect(level(strong)).toBe('strong')
    expect(level(strong, late)).toBe('mid')
    expect(level(record(strong, 'teem', 'guess', 'right', late), late)).toBe('strong')
  })
  it('reviews ask for the missing proof', () => {
    expect(buildReview(word(10), ['teem'], shuffle)[0].kind).toBe('gap')
    expect(buildReview(word(30, { typed: true, level: 'mid' }), ['teem'], shuffle)[0].kind).toBe('say')
  })
  it('keeps rounds varied even when every word needs the same proof', () => {
    const one = word(10).words.teem
    const p = { ...emptyProgress(), words: Object.fromEntries(words.slice(0, 5).map((w) => [w, one])) }
    for (let i = 0; i < 100; i++) {
      expect(new Set(buildReview(p, words.slice(0, 5), shuffle).map((x) => x.kind)).size).toBeGreaterThanOrEqual(3)
    }
  })
  it('reads words saved before levels existed', () => {
    const { level: _, typed: __, said: ___, ...old } = word(40).words.teem
    expect(strengthOf(JSON.parse(JSON.stringify(old)), now)).toBe('weak')
  })
  it('keeps proofs from both devices', () => {
    const a = record(emptyProgress(), 'teem', 'gap', 'right', day(1))
    const b = record(emptyProgress(), 'teem', 'say', 'right', day(2))
    for (const m of [mergeProgress(a, b), mergeProgress(b, a)]) expect(m.words.teem).toMatchObject(both)
  })
  it('cannot be rushed by repeating a word all day', () => {
    let p = emptyProgress()
    for (let i = 0; i < 10; i++) p = record(p, 'teem', 'guess', 'right', day(1))
    expect(strengthOf(p.words.teem, day(1))).toBe('weak')
  })
  it('review rounds take the weakest words', () => {
    let p = emptyProgress()
    for (const w of words.slice(0, 8)) p = record(p, w, 'guess', words.indexOf(w) < 5 ? 'wrong' : 'right', day(1))
    expect(new Set(buildReview(p, words.slice(0, 8), shuffle).map((s) => s.word))).toEqual(new Set(words.slice(0, 5)))
  })
})

describe('two devices', () => {
  const phone = record(record(emptyProgress(), 'teem', 'guess', 'right', day(1)), 'coax', 'guess', 'right', day(3))
  const laptop = setKnown(record(setGoal(emptyProgress(), 10, day(2)), 'teem', 'gap', 'wrong', day(2)), 'feign', true, day(2))

  it('keeps the latest practice of each word, whichever way round they merge', () => {
    const m = mergeProgress(phone, laptop)
    expect(sameProgress(m, mergeProgress(laptop, phone))).toBe(true)
    expect(sameProgress(m, mergeProgress(m, phone))).toBe(true)
    expect(m.words.teem).toEqual(laptop.words.teem)
    expect(m.words.coax).toEqual(phone.words.coax)
    expect(m.known.feign.on).toBe(true)
    expect(m.goal).toBe(10)
  })
  it('never loses a goal day', () => {
    const a = { ...emptyProgress(), hits: [key(1), key(3)] }
    const b = { ...emptyProgress(), hits: [key(2), key(3)] }
    expect(mergeProgress(a, b).hits).toEqual([key(1), key(2), key(3)])
  })
  it('compares saved and fresh copies as equal', () => {
    expect(sameProgress(phone, JSON.parse(JSON.stringify(phone)))).toBe(true)
  })

  const device = (p: Progress, server: { data: string; down?: boolean; during?: () => void }) => {
    const d = { p, status: '', s: null as unknown as ReturnType<typeof createSyncer> }
    d.s = createSyncer({
      read: () => d.p,
      apply: (m) => { d.p = mergeProgress(d.p, m) },
      push: async (local) => {
        await Promise.resolve()
        if (server.down) throw new Error('offline')
        server.during?.()
        const merged = mergeProgress(local, JSON.parse(server.data))
        server.data = JSON.stringify(merged)
        return merged
      },
      onStatus: (x) => { d.status = x },
    })
    return d
  }
  it('both end up with the same progress', async () => {
    const server = { data: JSON.stringify(emptyProgress()) }
    const a = device(phone, server)
    const b = device(laptop, server)
    await a.s.flush(); await b.s.flush(); await a.s.flush()
    expect(sameProgress(a.p, b.p)).toBe(true)
    expect(Object.keys(a.p.words)).toEqual(['coax', 'teem'])
  })
  it('saves an answer given while a save was under way', async () => {
    const server: { data: string; during?: () => void } = { data: JSON.stringify(emptyProgress()) }
    const a = device(phone, server)
    server.during = () => { server.during = undefined; a.p = record(a.p, 'gauche', 'guess', 'right', day(4)) }
    await a.s.flush()
    expect(JSON.parse(server.data).words.gauche).toBeTruthy()
  })
  it('keeps everything while offline and saves later', async () => {
    const server = { data: JSON.stringify(emptyProgress()), down: true }
    const a = device(phone, server)
    expect(await a.s.flush()).toBe(false)
    expect(a.status).toBe('waiting')
    expect(sameProgress(a.p, phone)).toBe(true)
    server.down = false
    expect(await a.s.flush()).toBe(true)
    expect(JSON.parse(server.data).words.coax).toBeTruthy()
  })
})

describe('answer position', () => {
  it('is equally likely to be first, second or third', () => {
    const n = 30_000
    const guess = [0, 0, 0]
    const choice = [0, 0, 0]
    for (let i = 0; i < n; i++) {
      const c = deck[i % deck.length]
      guess[definitionOptions(c).indexOf(c.definition)]++
      choice[choiceOptions(c).indexOf(c.choice_answer)]++
    }
    for (const count of [...guess, ...choice]) expect(Math.abs(count / n - 1 / 3)).toBeLessThan(0.02)
  })
})

describe('finding a word', () => {
  it('accepts its forms and nothing else', () => {
    for (const [t, w] of [['I coaxed him', 'coax'], ['it teems', 'teem'], ['two fallacies', 'fallacy'], ['she brooded', 'brood'], ['contriving', 'contrive']]) expect(usesWord(t, w)).toBe(true)
    for (const [t, w] of [['my coat', 'coax'], ['my teeth', 'teem'], ['a rifle', 'rife'], ['', 'ebb']]) expect(usesWord(t, w)).toBe(false)
  })
})

describe('deck', () => {
  it.each(deck.map((c) => [c.word, c] as const))('%s is complete', (_, c) => {
    expect(Object.values(c).every((v) => v?.trim())).toBe(true)
    expect(splitAround(c.sentence, c.word)[1]).not.toBe('')
    expect(c.gap_sentence.split('{}')).toHaveLength(2)
    expect(c.choice_sentence.split('{}')).toHaveLength(2)
    expect(new Set([c.choice_answer, ...c.close_words.split(';')]).size).toBe(3)
    expect(usesWord(c.example, c.word)).toBe(true)
  })
})
