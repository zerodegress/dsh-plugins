import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { parse } from 'yaml'

const JS_TAG = { tag: 'tag:yaml.org,2002:js', resolve: source => source }
const patch = parse(
  readFileSync(new URL('../cordis.patch.yml', import.meta.url), 'utf8'),
  { customTags: [JS_TAG] },
)
const declaration = patch[0].insert[0]
const plugins = declaration.config.plugins
const ids = plugins.map(plugin => plugin.id)
const byId = new Map(plugins.map(plugin => [plugin.id, plugin]))

test('declares the PTC Creator preset', () => {
  assert.equal(declaration.id, 'preset-ptc-cordis')
  assert.equal(declaration.name, '@deepseek-ai/dsh-agent-preset')
  assert.equal(declaration.config.id, 'ptc-cordis')
  assert.equal(declaration.config.name, 'PTC 创造模式')
  assert.equal(declaration.config.order, 6)
  assert.match(declaration.config.description, /创造模式/u)
})

test('keeps the PTC tool set and adds Creator capabilities', () => {
  assert.equal(new Set(ids).size, ids.length, 'plugin ids must be unique')
  for (const id of ['tool-registry-ptc', 'tool-document', 'tool-cordis', 'tool-cua', 'skill-filesystem', 'tool-skill']) {
    assert.ok(byId.has(id), `missing plugin row ${id}`)
  }
  assert.equal(byId.get('tool-cua').name, '@deepseek-ai/dsh-tool-cua')
  assert.equal(byId.get('tool-cua').config.exposedTool, 'cua')
  assert.match(byId.get('persona').config.prefix, /customize DeepSeek Harness itself/u)
  assert.deepEqual(byId.get('tool-skill').config.excludedSkills, ['official-plugins', 'personalized-pages'])
  assert.equal(byId.get('tool-plugin-market').disabled, "!ctx.get('profileContext')")
  assert.match(byId.get('skill-filesystem').config.customSkillDirs[0], /createRequire\(baseUrl\)\.resolve\('@deepseek-ai\/dsh-agent-preset\/package\.json'\)/u)
})
