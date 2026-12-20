// Turns the decks into src/meanings.json: { word: "part of speech: meaning" }.
import { readFileSync, readdirSync, writeFileSync } from 'node:fs'

const decks = new URL('../../decks/', import.meta.url)

function parse(text) {
  const rows = [[]]
  let cell = ''
  let quoted = false
  for (let i = 0; i < text.length; i++) {
    const c = text[i]
    if (quoted) {
      if (c !== '"') cell += c
      else if (text[i + 1] === '"') { cell += '"'; i++ }
      else quoted = false
    } else if (c === '"') quoted = true
    else if (c === ',') { rows.at(-1).push(cell); cell = '' }
    else if (c === '\n') { rows.at(-1).push(cell); cell = ''; rows.push([]) }
    else if (c !== '\r') cell += c
  }
  rows.at(-1).push(cell)
  return rows.filter((r) => r.some(Boolean))
}

const meanings = {}
for (const file of readdirSync(decks).filter((f) => f.endsWith('.csv')).sort()) {
  const [head, ...rows] = parse(readFileSync(new URL(file, decks), 'utf8').replace(/^\uFEFF/, ''))
  const [w, p, d] = ['word', 'pos', 'definition'].map((name) => head.indexOf(name))
  if (Math.min(w, p, d) < 0) throw new Error(`${file}: needs word, pos and definition columns`)
  for (const row of rows) {
    const word = row[w].trim().toLowerCase()
    if (!word || !row[d]) throw new Error(`${file}: a row has no word or definition`)
    const meaning = `${row[p]}: ${row[d]}`
    meanings[word] = meanings[word] ? `${meanings[word]}; or ${meaning}` : meaning
  }
}
writeFileSync(new URL('../src/meanings.json', import.meta.url), JSON.stringify(meanings, null, 1) + '\n')
console.log(`${Object.keys(meanings).length} words`)
