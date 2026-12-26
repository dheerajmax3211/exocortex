import test from 'node:test'
import assert from 'node:assert/strict'
import {
  CHAPTERS, MEMORIES, LINKS, QUESTIONS, SENTENCE, chapterAt, chapterOpacity, sampleStory, spline,
} from '../src/components/welcome/valley/story'

const GROUPS = ['land', 'trees', 'house', 'people', 'water'] as const

test('the spline passes through its keys and holds at the ends', () => {
  const keys: Array<[number, number]> = [[0, 1], [0.4, 5], [1, 2]]
  assert.equal(spline(keys, -1), 1)
  assert.equal(spline(keys, 2), 2)
  assert.ok(Math.abs(spline(keys, 0.4) - 5) < 1e-9)
})

test('chapters cover the whole walk without gaps', () => {
  assert.equal(CHAPTERS[0].from, 0)
  assert.equal(CHAPTERS.at(-1)!.to, 1)
  for (let i = 1; i < CHAPTERS.length; i++) assert.equal(CHAPTERS[i].from, CHAPTERS[i - 1].to)
  for (const c of CHAPTERS) assert.equal(CHAPTERS[chapterAt(c.rest)].id, c.id)
})

test('every chapter is fully readable at its resting point, and alone', () => {
  for (const c of CHAPTERS) {
    CHAPTERS.forEach((other, i) => {
      assert.equal(chapterOpacity(i, c.rest), other.id === c.id ? 1 : 0, `${other.id} at ${c.id}`)
    })
  }
})

test('the valley is whole, is forgotten, and is whole again once the sentence is said', () => {
  const at = (id: string) => sampleStory(CHAPTERS.find((c) => c.id === id)!.rest)
  for (const g of GROUPS) {
    assert.equal(at('open')[g], 1, `${g} at open`)
    assert.ok(at('forget')[g] < 1, `${g} is fading`)
    assert.equal(sampleStory(0.235)[g], 0, `${g} is gone`)
    assert.equal(at('say')[g], 1, `${g} is back`)
    assert.equal(at('years')[g], 1, `${g} survives the years`)
  }
  assert.ok(at('forget').land < 0.6, 'the land goes early')
  assert.ok(at('forget').house > at('forget').land, 'the house is the last to go')
  assert.equal(at('years').morph, 0)
  assert.equal(at('brain').morph, 1)
})

test('all of the sentence is lit by the resting point of its chapter', () => {
  const say = CHAPTERS.find((c) => c.id === 'say')!
  for (const s of SENTENCE) assert.ok(s.at > say.from && s.at < say.rest)
})

test('answers and links only point at memories that exist', () => {
  for (const q of QUESTIONS) assert.ok(MEMORIES[q.memory])
  for (const [a, b] of LINKS) assert.ok(MEMORIES[a] && MEMORIES[b] && a !== b)
})

test('no state is ever NaN anywhere on the walk', () => {
  for (let p = 0; p <= 1.0001; p += 0.002) {
    const s = sampleStory(p)
    for (const v of [...s.cam, ...s.look, ...s.shiftWide, ...s.shiftTall, s.fov, s.rain, s.steam, s.lights, s.links, s.year]) {
      assert.ok(Number.isFinite(v), `p=${p}`)
    }
  }
})
