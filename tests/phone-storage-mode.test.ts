import assert from 'node:assert/strict'
import { test } from 'node:test'

// The phone build sets this while building, before any module loads.
process.env.NEXT_PUBLIC_PHONE_APP = '1'

test('the phone app always keeps memories on the phone, with no setting saved', async () => {
  const saved = new Map<string, string>()
  Object.assign(globalThis, {
    window: globalThis,
    localStorage: { getItem: (k: string) => saved.get(k) ?? null, setItem: (k: string, v: string) => saved.set(k, v) },
  })
  const { getStorageMode, isLocalFirstMode } = await import('../src/lib/local-runtime/local-brain-client')

  assert.equal(getStorageMode(), 'local')
  assert.equal(isLocalFirstMode(), true)
})
