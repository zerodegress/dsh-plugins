import assert from 'node:assert/strict'
import { existsSync, readFileSync, statSync } from 'node:fs'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { parse } from 'yaml'
import * as plugin from '../lib/index.js'

const PACKAGE_NAME = '@zerodegress/dsh-smart-auto-review'
const packageJson = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'))
const patch = parse(readFileSync(new URL('../cordis.patch.yml', import.meta.url), 'utf8'))

test('exports required package entries and valid icon', () => {
  for (const key of ['.', './client', './cordis.patch.yml', './locale/*.json', './icon', './package.json']) {
    assert.ok(key in packageJson.exports, `missing export ${key}`)
  }
  assert.equal(packageJson.exports['./client'], './lib/client.js')
  assert.equal(packageJson.dsh.bundle.patch, './cordis.patch.yml')
  assert.equal(packageJson.dsh.client.platform, 'web')
  assert.deepEqual(packageJson.dsh.client.inject, [
    '@deepseek-ai/dsh-client-locale',
    '@deepseek-ai/dsh-client-ui-permission-presets',
  ])
  const iconPath = fileURLToPath(import.meta.resolve(`${PACKAGE_NAME}/icon`))
  assert.match(iconPath, /\/icon\.svg$/u)
  const size = statSync(iconPath).size
  assert.ok(size > 0 && size <= 32 * 1024)
  const svg = readFileSync(iconPath, 'utf8')
  assert.match(svg, /^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg"/u)
  assert.ok(!/<(?:script|style|image|foreignObject)\b/iu.test(svg))
})

test('keeps locale files synchronized with dsh.market metadata', () => {
  for (const locale of ['en', 'zh']) {
    const file = JSON.parse(readFileSync(new URL(`../locale/${locale}.json`, import.meta.url), 'utf8'))
    assert.equal(file.meta.title, packageJson.dsh.market.title[locale])
    assert.equal(file.meta.description, packageJson.dsh.market.description[locale])
  }
})

test('cordis.patch.yml disables official auto-review and mounts smart-auto-review', () => {
  assert.ok(Array.isArray(patch) && patch.length === 2)
  assert.deepEqual(patch[0], { id: 'auto-review', disabled: true })
  const entry = patch[1].insert[0]
  assert.equal(entry.id, 'smart-auto-review')
  assert.equal(entry.name, PACKAGE_NAME)
  assert.deepEqual(entry.inject, [
    'approval',
    'llm',
    'permissionPresets',
    'tools',
    'systemPrompt',
    'workingDirectory',
  ])
})

test('README files exist and cross-link at the top', () => {
  const zh = readFileSync(new URL('../README.md', import.meta.url), 'utf8')
  const en = readFileSync(new URL('../README_EN.md', import.meta.url), 'utf8')
  assert.match(zh, /^# @zerodegress\/dsh-smart-auto-review\n\n中文 \| \[English\]\(README_EN\.md\)/u)
  assert.match(en, /^# @zerodegress\/dsh-smart-auto-review\n\n\[中文\]\(README\.md\) \| English/u)
})

test('built lib entries exist and export the plugin contract', () => {
  assert.ok(existsSync(new URL('../lib/index.js', import.meta.url)))
  assert.ok(existsSync(new URL('../lib/index.d.ts', import.meta.url)))
  assert.ok(existsSync(new URL('../lib/client.js', import.meta.url)))
  assert.equal(plugin.name, 'smart-auto-review')
  assert.deepEqual(plugin.inject, [
    'approval',
    'llm',
    'permissionPresets',
    'tools',
    'systemPrompt',
    'workingDirectory',
  ])
  assert.equal(typeof plugin.apply, 'function')
  assert.equal(typeof plugin.Config, 'function')
})
