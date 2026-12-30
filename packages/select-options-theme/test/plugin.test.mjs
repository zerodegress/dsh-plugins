import assert from 'node:assert/strict'
import { readFile, stat } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, it } from 'node:test'

const PACKAGE_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const PACKAGE_NAME = '@zerodegress/dsh-select-options-theme'

async function read(relativePath) {
  return readFile(path.join(PACKAGE_DIR, relativePath), 'utf8')
}

async function readJson(relativePath) {
  return JSON.parse(await read(relativePath))
}

function loadClientBundle(source) {
  let registration
  const moduleLoader = {
    load(value) {
      registration = value
    },
  }
  new Function('window', source)({ __ModuleLoader__: moduleLoader })
  return registration
}

describe('package metadata', () => {
  it('declares the bundle, client entry, market metadata, and exported resources', async () => {
    const pkg = await readJson('package.json')
    assert.equal(pkg.name, PACKAGE_NAME)
    assert.equal(pkg.version, '0.1.1')
    assert.equal(pkg.type, 'module')
    assert.equal(pkg.author, 'zerodegress')
    assert.equal(pkg.license, 'MIT')
    assert.equal(pkg.main, 'lib/index.js')
    assert.equal(pkg.types, 'lib/index.d.ts')
    assert.deepEqual(pkg.exports['.'], {
      types: './lib/index.d.ts',
      default: './lib/index.js',
    })
    assert.equal(pkg.exports['./client'], './lib/client.js')
    assert.equal(pkg.exports['./cordis.patch.yml'], './cordis.patch.yml')
    assert.equal(pkg.exports['./locale/*.json'], './locale/*.json')
    assert.equal(pkg.exports['./icon'], './icon.svg')
    assert.equal(pkg.exports['./package.json'], './package.json')
    assert.ok(pkg.files.includes('lib'))
    assert.ok(pkg.files.includes('cordis.patch.yml'))
    assert.ok(pkg.files.includes('locale/*.json'))
    assert.ok(pkg.files.includes('icon.svg'))
    assert.ok(pkg.files.includes('LICENSE'))
    assert.ok(pkg.files.includes('README.md'))
    assert.ok(pkg.files.includes('README_EN.md'))
    assert.equal(pkg.dsh.bundle.patch, './cordis.patch.yml')
    assert.equal(pkg.dsh.client.platform, 'web')
    assert.equal(pkg.dsh.client.immediately, true)
    assert.equal(pkg.dsh.client.external, undefined)
    assert.equal(pkg.dsh.market.icon, 'icon.svg')
    assert.deepEqual(pkg.dsh.market.categories, ['ui'])
    assert.equal(pkg.dsh.market.title.en, 'Native select option theme')
    assert.equal(pkg.dsh.market.title.zh, '原生下拉选项主题')
    assert.equal(pkg.engines.node, '>=22')
    assert.equal(pkg.engines.dsh, '^0.4.0-rc.1 || ^0.4.1-alpha.1')
    assert.equal(pkg.scripts.test, 'node --test test/*.test.mjs')
  })

  it('inserts one Cordis row for the package', async () => {
    const patch = await read('cordis.patch.yml')
    assert.match(patch, /^- insert:\n/u)
    assert.match(patch, /^    - id: select-options-theme$/mu)
    assert.match(patch, /^      name: '@zerodegress\/dsh-select-options-theme'$/mu)
  })

  it('keeps locale metadata synchronized with the market entry', async () => {
    const pkg = await readJson('package.json')
    for (const locale of ['en', 'zh']) {
      const file = await readJson(`locale/${locale}.json`)
      assert.deepEqual(file.meta, {
        title: pkg.dsh.market.title[locale],
        description: pkg.dsh.market.description[locale],
      })
    }
  })

  it('ships a small valid SVG icon and matching README language links', async () => {
    const icon = await read('icon.svg')
    assert.ok((await stat(path.join(PACKAGE_DIR, 'icon.svg'))).size <= 32 * 1024)
    assert.match(icon, /^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg" width="36" height="36" viewBox="0 0 36 36">/u)
    assert.ok(!/<(?:script|style|image|foreignObject)\b/iu.test(icon))
    const zh = await read('README.md')
    const en = await read('README_EN.md')
    assert.ok(zh.startsWith(`# ${PACKAGE_NAME}\n\n中文 | [English](README_EN.md)\n`))
    assert.ok(en.startsWith(`# ${PACKAGE_NAME}\n\n[中文](README.md) | English\n`))
    const license = await read('LICENSE')
    assert.match(license, /^MIT License\n/u)
    assert.match(license, /Copyright \(c\) 2026 zerodegress/u)
  })
})

describe('host entry', () => {
  it('exports a no-op apply function', async () => {
    const host = await import('../lib/index.js')
    assert.equal(typeof host.apply, 'function')
    assert.equal(host.apply(), undefined)
  })
})

describe('client bundle', () => {
  it('registers the package id and exposes the module contract', async () => {
    const registration = loadClientBundle(await read('lib/client.js'))
    assert.equal(registration.id, PACKAGE_NAME)
    assert.equal(typeof registration.factory, 'function')
    assert.equal(typeof registration.meta, 'function')
    const plugin = registration.factory(() => {
      throw new Error('unexpected client module request')
    })
    assert.equal(typeof plugin.apply, 'function')
    assert.equal(plugin.apply(), undefined)
  })

  it('publishes the source stylesheet as a plugin-owned global stylesheet', async () => {
    const registration = loadClientBundle(await read('lib/client.js'))
    const meta = registration.meta()
    assert.deepEqual(Object.keys(meta.stylesheets), ['src/client.css'])
    const descriptor = meta.stylesheets['src/client.css']
    assert.equal(typeof descriptor.text, 'function')
    const css = descriptor.text({ asset: reference => reference })
    assert.equal(typeof css, 'string')
    assert.equal(css, await read('src/client.css'))
    const normalized = css.replace(/\s+/gu, ' ').trim()
    assert.ok(normalized.includes(
      'select option, select optgroup { background-color: var(--dsw-alias-bg-layer-2, Canvas) !important; color: var(--dsw-alias-label-primary, CanvasText) !important; }',
    ))
    assert.ok(normalized.includes(
      'select option:disabled { color: var(--dsw-alias-label-tertiary, GrayText) !important; }',
    ))
    assert.ok(!/(?:^|\})\s*select\s*\{/u.test(normalized), 'closed select fields must not be targeted')
    assert.ok(!/(?:^|\})\s*select\s*:/u.test(normalized), 'closed select fields must not be targeted with pseudo-classes')
  })
})
