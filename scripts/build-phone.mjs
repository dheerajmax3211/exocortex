/**
 * Builds the web part of the phone app into `out/`.
 *
 * The phone app has no server, so this copies only the screens it uses into a separate
 * folder, adds the ones in `phone/`, and exports them as plain files. `.env` files are not
 * copied, so no key can end up inside the app.
 */
import { spawnSync } from 'node:child_process'
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import path from 'node:path'

const root = path.resolve(import.meta.dirname, '..')
const stage = path.join(root, '.phone-build')
const SCREENS = ['layout.tsx', 'globals.css', 'favicon.ico', 'welcome', 'memories', 'ask', 'timeline', 'you', 'privacy', 'terms']

rmSync(stage, { recursive: true, force: true })
mkdirSync(path.join(stage, 'src/app'), { recursive: true })
for (const dir of ['components', 'lib']) cpSync(path.join(root, 'src', dir), path.join(stage, 'src', dir), { recursive: true })
for (const screen of SCREENS) cpSync(path.join(root, 'src/app', screen), path.join(stage, 'src/app', screen), { recursive: true })
cpSync(path.join(root, 'phone/app'), path.join(stage, 'src/app'), { recursive: true })
for (const dir of ['valley', 'meaning']) cpSync(path.join(root, 'public', dir), path.join(stage, 'public', dir), { recursive: true })
for (const file of ['tsconfig.json', 'postcss.config.mjs', 'package.json']) cpSync(path.join(root, file), path.join(stage, file))
writeFileSync(path.join(stage, 'next.config.mjs'), `export default {
  output: 'export',
  images: { unoptimized: true },
  outputFileTracingRoot: ${JSON.stringify(root)},
  webpack: (config, { isServer }) => {
    if (!isServer) config.resolve.fallback = { ...config.resolve.fallback, fs: false, path: false, os: false }
    return config
  },
}
`)

const { status } = spawnSync(path.join(root, 'node_modules/.bin/next'), ['build', '--webpack'], {
  cwd: stage, stdio: 'inherit', env: { ...process.env, NEXT_PUBLIC_PHONE_APP: '1', NEXT_TELEMETRY_DISABLED: '1' },
})
if (status !== 0) process.exit(status ?? 1)

const out = path.join(root, 'out')
rmSync(out, { recursive: true, force: true })
cpSync(path.join(stage, 'out'), out, { recursive: true })

// When a phone reopens the app on, say, /ask, its web view always hands back index.html.
// This sends it on to the real page, which then puts the short address back.
const go = `<script>(function(p){if(p!=='/'&&p.indexOf('.')<0)location.replace(p.replace(/\\/$/,'')+'.html'+location.search);else if(/\\.html$/.test(p)&&p!=='/index.html')history.replaceState(null,'',p.slice(0,-5)+location.search)})(location.pathname)</script>`
for (const file of readdirSync(out).filter((f) => f.endsWith('.html'))) {
  const at = path.join(out, file)
  writeFileSync(at, readFileSync(at, 'utf8').replace('<head>', `<head>${go}`))
}

for (const page of ['index', 'welcome', 'memories', 'ask', 'timeline', 'you', 'settings', 'privacy', 'terms']) {
  if (!existsSync(path.join(out, `${page}.html`))) throw new Error(`The phone build has no ${page} screen`)
}
rmSync(stage, { recursive: true, force: true })
console.log('The phone screens are in out/.')
