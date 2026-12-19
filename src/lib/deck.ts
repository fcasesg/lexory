import c2 from '../../decks/c2.csv?raw'
import harder from '../../decks/harder.csv?raw'

export interface Card {
  word: string
  pos: string
  definition: string
  sentence: string
  gap_sentence: string
  gap_answer: string
  choice_sentence: string
  choice_answer: string
  close_words: string
  situation: string
  example: string
}

/** Minimal CSV reader: handles quoted fields, doubled quotes and CRLF. */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = []
  let row: string[] = []
  let field = ''
  let quoted = false
  for (let i = 0; i < text.length; i++) {
    const c = text[i]
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') { field += '"'; i++ }
      else if (c === '"') quoted = false
      else field += c
    } else if (c === '"') quoted = true
    else if (c === ',') { row.push(field); field = '' }
    else if (c === '\n') { row.push(field); rows.push(row); row = []; field = '' }
    else if (c !== '\r') field += c
  }
  if (field || row.length) { row.push(field); rows.push(row) }
  return rows
}

function readDeck(raw: string): Card[] {
  const [header, ...body] = parseCsv(raw)
  return body.map((r) => Object.fromEntries(header.map((h, i) => [h, r[i]])) as unknown as Card)
}

const harderDeck = readDeck(harder)
export const deck = [...harderDeck, ...readDeck(c2)]
/** New words come from here until it runs out. */
export const startWith: ReadonlySet<string> = new Set(harderDeck.map((c) => c.word))

/** Words too close in meaning to be offered as wrong answers for each other. */
export const ALIKE = [
  ['canny', 'shrewd', 'wily'], ['chide', 'berate'], ['scowl', 'sneer', 'sulk'], ['gloat', 'jeer', 'sneer'],
  ['abode', 'hovel'], ['tarry', 'dither'], ['mirth', 'rapture'], ['dour', 'crotchety'], ['throb', 'pang'],
  ['wraith', 'fiend'], ['stoop', 'droop', 'wilt', 'cower'], ['sidle', 'scuttle'], ['nettle', 'galling', 'irksome'],
  ['chicanery', 'probity'], ['waft', 'billow'], ['plight', 'pandemonium'],
]
const alike = (a: string, b: string) => ALIKE.some((g) => g.includes(a) && g.includes(b))

export function shuffle<T>(items: T[]): T[] {
  const a = [...items]
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[a[i], a[j]] = [a[j], a[i]]
  }
  return a
}

const IRREGULAR: Record<string, string> = { beseech: 'besought' }

/** The word and its ordinary endings, so coax finds "coaxed" but not "coat". */
function formsOf(word: string): RegExp {
  const base = word.slice(0, -1)
  const forms = word.endsWith('e') ? `${base}(?:e|es|ed|ing|er|est|ely|eness)`
    : word.endsWith('y') ? `${base}(?:y|ies|ied|ying|ier|iest|ily|iness)`
    : `${word}(?:s|es|ly|ness|${word.endsWith('c') ? 'k' : word.slice(-1)}?(?:ed|ing|er|est))?`
  return new RegExp(`\\b(?:${forms}${IRREGULAR[word] ? `|${IRREGULAR[word]}` : ''})\\b`, 'i')
}

/** Splits a sentence around the form of the word it contains (teem finds "teeming"). */
export function splitAround(sentence: string, word: string): [string, string, string] {
  const m = formsOf(word).exec(sentence)
  if (!m) return [sentence, '', '']
  return [sentence.slice(0, m.index), m[0], sentence.slice(m.index + m[0].length)]
}

/** The right definition plus two from other words of the same kind. */
export function definitionOptions(card: Card): string[] {
  const others = shuffle(deck.filter((c) => c.word !== card.word && c.pos === card.pos && !alike(c.word, card.word)))
  return shuffle([card, ...others.slice(0, 2)]).map((c) => c.definition)
}

export const choiceOptions = (card: Card): string[] => shuffle([card.choice_answer, ...card.close_words.split(';')])

/** True if the text contains the word in any form (feign, feigned, feigning). */
export const usesWord = (text: string, word: string) => splitAround(text, word)[1] !== ''

export const cardFor = (word: string) => deck.find((c) => c.word === word)!

export function speak(text: string) {
  if (!('speechSynthesis' in window)) return
  speechSynthesis.cancel()
  const u = new SpeechSynthesisUtterance(text)
  u.lang = 'en-GB'
  u.rate = 0.9
  speechSynthesis.speak(u)
}
