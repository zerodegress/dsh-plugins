import assert from 'node:assert/strict'
import { readFileSync, statSync } from 'node:fs'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'

const PACKAGE_NAME = '@zerodegress/dsh-voice-output-custom'
const packageJson = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'))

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
