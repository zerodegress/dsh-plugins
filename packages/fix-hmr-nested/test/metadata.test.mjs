import assert from 'node:assert/strict'
import { readFileSync, statSync } from 'node:fs'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { parse } from 'yaml'

const PACKAGE_NAME = '@zerodegress/dsh-fix-hmr-nested'
const packageJson = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'))
const patch = parse(readFileSync(new URL('../cordis.patch.yml', import.meta.url), 'utf8'))
const declaration = patch[0].insert[0]

test('exports its icon for plugin manager metadata', () => {
  assert.equal(packageJson.exports['./icon'], './icon.svg')
  const iconPath = fileURLToPath(import.meta.resolve(`${PACKAGE_NAME}/icon`))
  assert.match(iconPath, /\/icon\.svg$/u)
  const size = statSync(iconPath).size
  assert.ok(size > 0 && size <= 32 * 1024)
  const svg = readFileSync(iconPath, 'utf8')
  assert.match(svg, /^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg"/u)
  assert.ok(!/<(?:script|style|image|foreignObject)\b/iu.test(svg))
})

test('mounts the host plugin with inject hmr', () => {
  assert.equal(declaration.id, 'fix-hmr-nested')
  assert.equal(declaration.name, PACKAGE_NAME)
  assert.deepEqual(declaration.inject, ['hmr'])
  assert.equal(packageJson.dsh.bundle.patch, './cordis.patch.yml')
})

test('keeps locales synchronized with market metadata', () => {
  for (const locale of ['en', 'zh']) {
    const data = JSON.parse(readFileSync(new URL(`../locale/${locale}.json`, import.meta.url), 'utf8'))
    assert.equal(data.meta.title, packageJson.dsh.market.title[locale])
    assert.equal(data.meta.description, packageJson.dsh.market.description[locale])
  }
})

test('exports the plugin contract and lib entry', () => {
  const built = readFileSync(new URL('../lib/index.js', import.meta.url), 'utf8')
  assert.match(built, /export const inject|inject = \["hmr"\]|inject = \['hmr'\]/u)
  const types = readFileSync(new URL('../lib/index.d.ts', import.meta.url), 'utf8')
  assert.match(types, /export declare const inject: string\[\];/u)
})
