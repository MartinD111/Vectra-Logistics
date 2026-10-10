import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import test from 'node:test'
import { CONTRAST_ROWS } from '@vectra/ui/src/vx/contrast.generated'
import { KEYFRAMES, SWATCH_GROUPS, TYPE_SCALE, WORKSPACES, deliveryVsWhite, groupContrast } from './galleryData'

// eslint-disable-next-line @typescript-eslint/no-var-requires
const preset = require('@vectra/config/tailwind.preset.js') as {
  theme: { extend: { colors: { vx: Record<string, string> }; animation: Record<string, string>; keyframes: Record<string, unknown> } }
}

const PAGE_PATH = path.join(__dirname, 'page.tsx')

test('swatch groups cover exactly the vx colour tokens of the preset', () => {
  const gallery = SWATCH_GROUPS.flatMap((group) => group.tokens)
  const presetTokens = Object.keys(preset.theme.extend.colors.vx)
  assert.equal(new Set(gallery).size, gallery.length, 'a token is listed twice')
  assert.deepEqual([...gallery].sort(), [...presetTokens].sort())
})

test('keyframes match the preset vx keyframes and animation map', () => {
  const presetNames = Object.keys(preset.theme.extend.keyframes).filter((name) => name.startsWith('vx'))
  assert.deepEqual(KEYFRAMES.map((item) => item.name).sort(), presetNames.sort())
  for (const item of KEYFRAMES) {
    assert.ok(item.className.startsWith('animate-'), item.className)
    const key = item.className.slice('animate-'.length)
    assert.ok(key in preset.theme.extend.animation, key + ' missing in preset animation map')
  }
})

test('type scale has four entries with weights 400 and 600 only', () => {
  assert.equal(TYPE_SCALE.length, 4)
  for (const entry of TYPE_SCALE) assert.ok(entry.weight === 400 || entry.weight === 600, entry.key)
  assert.deepEqual(TYPE_SCALE.map((entry) => entry.key).sort(), ['vx-body', 'vx-display', 'vx-heading', 'vx-label'])
})

test('contrast grouping yields 2 themes x (1 theme-scoped + 3 workspace groups) and keeps every row', () => {
  const groups = groupContrast(CONTRAST_ROWS)
  assert.equal(groups.length, 8)
  for (const theme of ['light', 'dark'] as const) {
    const forTheme = groups.filter((group) => group.theme === theme)
    assert.equal(forTheme.length, 4)
    assert.deepEqual(forTheme.map((group) => group.ws).sort(), ['-', 'delivery', 'dispatcher', 'spedition'])
  }
  assert.equal(groups.reduce((sum, group) => sum + group.rows.length, 0), CONTRAST_ROWS.length)
})

test('delivery accent vs white ratios are finite numbers above 1', () => {
  const { light, dark } = deliveryVsWhite()
  assert.ok(Number.isFinite(light) && light > 1)
  assert.ok(Number.isFinite(dark) && dark > 1)
})

test('page.tsx is a server component gated by notFound() in production', () => {
  const source = readFileSync(PAGE_PATH, 'utf8')
  assert.match(source, /from 'next\/navigation'/)
  assert.ok(source.includes("process.env.NODE_ENV === 'production'"))
  const firstCode = source.split('\n').map((line) => line.trim()).find((line) => line !== '' && !line.startsWith('//') && !line.startsWith('/*') && !line.startsWith('*'))
  assert.ok(firstCode && !/use client/.test(firstCode), 'first code line must not be use client')
  assert.ok(!/['"]use client['"]/.test(source), 'page must not be a client component')
  assert.match(source, /import \{ Gallery \} from '\.\/Gallery'/)
  const gate = source.indexOf('notFound()')
  const element = source.indexOf('<Gallery')
  assert.ok(gate !== -1 && element !== -1 && gate < element, 'notFound() must run before the Gallery element')
})

test('page.tsx never links anywhere', () => {
  const source = readFileSync(PAGE_PATH, 'utf8')
  assert.ok(!/href=|Link/.test(source))
})

test('delivery accent-vs-white rows are present for both themes and workspaces list the three accents', () => {
  const rows = groupContrast(CONTRAST_ROWS).flatMap((group) => group.rows).filter((row) => row.id === 'accent-vs-white' && row.ws === 'delivery')
  assert.deepEqual(rows.map((row) => row.theme).sort(), ['dark', 'light'])
  assert.deepEqual([...WORKSPACES], ['dispatcher', 'spedition', 'delivery'])
})
