import { describe, expect, it } from 'vitest'
import { mergeProgress, sameProgress } from './merge'
import { createSyncer } from './syncer'
import { ALIKE, cardFor, choiceOptions, deck, definitionOptions, shuffle, sortOf, splitAround, startWith, usesWord } from './deck'
import { problemText } from './check'
import { buildReview, buildRound, emptyProgress, practisedOn, record, setGoal, setKnown, strengthOf, type Exercise, type Progress, type Result, type WordProgress } from './schedule'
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
  it('mixes the exercises in a review round, and never repeats a word the same way', () => {
    for (const [result, least] of [['right', 3], ['wrong', 2]] as const) {
      let p = emptyProgress()
      for (const w of words.slice(0, 6)) p = record(p, w, 'guess', result, day(1))
      for (let i = 0; i < 200; i++) {
        const r = buildRound(p, words, day(9), shuffle)
        expect(r).toHaveLength(5)
        expect(new Set(kinds(r)).size).toBeGreaterThanOrEqual(least)
        expect(kinds(r)).not.toContain('guess')
      }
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
  type Do = [Exercise, Result, number, boolean?]
  const play = (...steps: Do[]) =>
    steps.reduce((p, [kind, result, d, proved]) => record(p, 'teem', kind, result, day(d), proved), emptyProgress())
  const level = (d: number, ...steps: Do[]) => strengthOf(play(...steps).words.teem, day(d))
  const strong: Do[] = [['gap', 'right', 1], ['say', 'right', 3]]

  it('moves to mid on the first right answer, in any exercise', () => {
    for (const e of ['guess', 'gap', 'choice', 'say'] as const) expect(level(1, [e, 'right', 1])).toBe('mid')
  })
  it('stays weak after a miss, a hint, or a sentence without the word', () => {
    expect(level(1, ['guess', 'wrong', 1])).toBe('weak')
    expect(level(1, ['guess', 'helped', 1])).toBe('weak')
    expect(level(2, ['guess', 'wrong', 1], ['gap', 'wrong', 2], ['guess', 'right', 2])).toBe('mid')
    expect(level(1, ['say', 'right', 1, false])).toBe('weak')
  })
  it('needs typing, speaking and two different days for strong', () => {
    expect(level(3, ...strong)).toBe('strong')
    expect(level(1, ['gap', 'right', 1], ['say', 'right', 1])).toBe('mid')
    expect(level(2, ['gap', 'right', 1], ['say', 'right', 1], ['guess', 'right', 2])).toBe('strong')
    expect(level(5, ['guess', 'right', 1], ['choice', 'right', 3], ['guess', 'right', 5])).toBe('mid')
    expect(level(3, ['gap', 'helped', 1], ['say', 'right', 3])).toBe('mid')
  })
  it('drops one level per miss, and each right answer wins one back, even the same day', () => {
    expect(level(4, ...strong, ['guess', 'wrong', 4])).toBe('mid')
    expect(level(4, ...strong, ['guess', 'wrong', 4], ['choice', 'right', 4])).toBe('strong')
    expect(level(4, ...strong, ['guess', 'wrong', 4], ['choice', 'helped', 4])).toBe('mid')
    expect(level(5, ...strong, ['guess', 'wrong', 4], ['choice', 'wrong', 5])).toBe('weak')
    expect(level(6, ...strong, ['guess', 'wrong', 4], ['choice', 'wrong', 5], ['guess', 'right', 6])).toBe('mid')
  })
  it('fades one level when left too long, and one good review restores it', () => {
    expect(level(900, ...strong)).toBe('mid')
    expect(level(900, ...strong, ['guess', 'right', 900])).toBe('strong')
    expect(level(900, ...strong, ['guess', 'wrong', 900])).toBe('weak')
  })
  it('practice brings typing and speaking first', () => {
    const next = (...s: Do[]) => buildReview(play(...s), ['teem'], shuffle)[0].kind
    expect(next(['guess', 'right', 1])).toBe('gap')
    expect(next(['gap', 'right', 1])).toBe('say')
    expect(next(['guess', 'right', 1], ['gap', 'helped', 3])).toBe('say')
  })
  it('keeps rounds varied even when every word needs the same proof', () => {
    const one = play(['guess', 'right', 1]).words.teem
    const p = { ...emptyProgress(), words: Object.fromEntries(words.slice(0, 5).map((w) => [w, one])) }
    for (let i = 0; i < 100; i++) {
      expect(new Set(buildReview(p, words.slice(0, 5), shuffle).map((x) => x.kind)).size).toBeGreaterThanOrEqual(3)
    }
  })
  it('gives credit for words practised in earlier versions', () => {
    const old = (r: Result) => {
      const { memory, last } = play(['guess', r, 1]).words.teem
      return JSON.parse(JSON.stringify({ memory, last, level: 'weak' })) as WordProgress
    }
    expect(strengthOf(old('right'), day(1))).toBe('mid')
    expect(strengthOf(old('wrong'), day(1))).toBe('weak')
  })
  it('speaking counts only once the word has to be recalled', () => {
    expect(play(['say', 'right', 1]).words.teem).toMatchObject({ said: false, rightDays: [key(1)] })
    expect(play(['say', 'right', 1], ['say', 'right', 3]).words.teem.said).toBe(true)
    expect(play(['gap', 'right', 1], ['say', 'helped', 3, false]).words.teem.said).toBe(false)
  })
  it('asks for speaking only once a word has been right before', () => {
    const kinds = (p: Progress) => new Set(Array.from({ length: 200 }, () => buildReview(p, ['teem'], shuffle)[0].kind))
    expect(kinds(play(['gap', 'right', 1])).has('say')).toBe(true)
    expect(kinds(play(['guess', 'wrong', 1])).has('say')).toBe(false)
    for (let i = 0; i < 200; i++) expect(buildRound(emptyProgress(), words, day(1), shuffle).some((s) => s.kind === 'say')).toBe(false)
  })
  it('adds up what was proved on two devices', () => {
    const a = play(['gap', 'right', 1])
    const b = play(['guess', 'right', 1], ['say', 'right', 2])
    for (const m of [mergeProgress(a, b), mergeProgress(b, a)]) expect(strengthOf(m.words.teem, day(2))).toBe('strong')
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
    expect(m.words.teem).toMatchObject({ memory: laptop.words.teem.memory, last: 'gap', rightDays: [key(1)] })
    expect(strengthOf(m.words.teem, day(2))).toBe('weak')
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
  it('has no word twice, and no unknown word in the look-alike list', () => {
    expect(new Set(words).size).toBe(words.length)
    expect(ALIKE.flat().filter((w) => !words.includes(w))).toEqual([])
  })
  it('always offers three definitions, never of a near-synonym', () => {
    for (const c of deck) for (let i = 0; i < 20; i++) expect(new Set(definitionOptions(c)).size).toBe(3)
    for (let i = 0; i < 200; i++) expect(definitionOptions(cardFor('canny'))).not.toContain(cardFor('shrewd').definition)
  })
  it('takes wrong definitions from the same sort of word, with plenty to choose from', () => {
    for (const c of deck) {
      const seen = new Set(Array.from({ length: 60 }, () => definitionOptions(c)).flat())
      const from = deck.filter((d) => seen.has(d.definition))
      expect(from.every((d) => sortOf(d) === sortOf(c))).toBe(true)
      expect(seen.size, c.word).toBeGreaterThanOrEqual(c.pos === 'adverb' ? 5 : 8)
    }
  })
  it('starts with the harder words, then moves on to the rest', () => {
    const fresh = (p: Progress) => buildRound(p, words, day(1), shuffle, startWith).filter((s) => s.kind === 'new').map((s) => s.word)
    for (let i = 0; i < 50; i++) expect(fresh(emptyProgress()).every((w) => startWith.has(w))).toBe(true)
    const all = Object.fromEntries([...startWith].map((w) => [w, { on: true, at: 0 }]))
    const rest = fresh({ ...emptyProgress(), known: all })
    expect(rest.length).toBe(3)
    expect(rest.some((w) => startWith.has(w))).toBe(false)
  })
  it('recognises doubled and irregular forms', () => {
    expect(usesWord('The rock jutted out', 'jut')).toBe(true)
    expect(usesWord('Otters frolicking', 'frolic')).toBe(true)
    expect(usesWord('She besought him', 'beseech')).toBe(true)
    expect(usesWord('A new coat', 'coax')).toBe(false)
  })
  it.each(deck.map((c) => [c.word, c] as const))('%s is complete', (_, c) => {
    expect(Object.values(c).every((v) => v?.trim())).toBe(true)
    expect(splitAround(c.sentence, c.word)[1]).not.toBe('')
    expect(c.gap_sentence.split('{}')).toHaveLength(2)
    expect(c.choice_sentence.split('{}')).toHaveLength(2)
    expect(new Set([c.choice_answer, ...c.close_words.split(';')]).size).toBe(3)
    expect(usesWord(c.example, c.word)).toBe(true)
  })
})

describe('sentence checks', () => {
  it('explains each problem in plain words', () => {
    expect(problemText({ code: 'functions/resource-exhausted', details: { reason: 'day' } })).toMatch(/today/)
    expect(problemText({ code: 'functions/resource-exhausted', details: { reason: 'month' } })).toMatch(/month/)
    expect(problemText({ code: 'functions/unauthenticated' })).toMatch(/Sign in/)
    for (const e of [new Error('x'), null, { code: 'functions/unavailable' }]) expect(problemText(e)).toBe('Could not check it just now.')
  })
})
