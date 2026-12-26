import assert from 'node:assert/strict'
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'
import test from 'node:test'
import { getBillingConfig } from '../src/lib/server/billing'
import { PAID_PRICE } from '../src/lib/price'
import { SKY_SCRIPT, skyFor } from '../src/lib/sky'

const files = (dir: string): string[] => readdirSync(dir).flatMap((name) => {
  const path = join(dir, name)
  return statSync(path).isDirectory() ? files(path) : /\.tsx?$/.test(name) ? [path] : []
})

test('the look follows the clock unless the person chose one', () => {
  assert.equal(skyFor(null, 12), 'day')
  assert.equal(skyFor(null, 22), 'night')
  assert.equal(skyFor('night', 12), 'night')
  assert.equal(skyFor('day', 22), 'day')
  assert.equal(skyFor('nonsense', 12), 'day')
})

test('the choice is applied before the first paint', () => {
  for (const [choice, expected] of [['night', 'night'], ['day', 'day']]) {
    const page = { documentElement: { dataset: {} as Record<string, string> } }
    new Function('document', 'localStorage', SKY_SCRIPT)(page, { getItem: () => choice })
    assert.equal(page.documentElement.dataset.sky, expected)
  }
})

test('blocked storage does not stop the page from choosing a look', () => {
  const page = { documentElement: { dataset: {} as Record<string, string> } }
  new Function('document', 'localStorage', SKY_SCRIPT)(page, { getItem: () => { throw new Error('blocked') } })
  assert.match(page.documentElement.dataset.sky, /^(day|night)$/)
})

test('one price is used everywhere', () => {
  assert.equal(getBillingConfig().priceLabel, PAID_PRICE)
  const stale = files('src').filter((path) => /\$29|29\/mo/.test(readFileSync(path, 'utf8')))
  assert.deepEqual(stale, [])
})
