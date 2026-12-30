import assert from 'node:assert/strict'
import { readFileSync, statSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, it } from 'node:test'

const PACKAGE_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const PACKAGE_NAME = '@zerodegress/dsh-fix-linux-open-in-app'

function read(relative) {
  return readFileSync(path.join(PACKAGE_DIR, relative), 'utf8')
}

function readJson(relative) {
  return JSON.parse(read(relative))
}

describe('package metadata', () => {
  it('declares the bundle, market metadata, and exported runtime resources', () => {
    const pkg = readJson('package.json')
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
    assert.equal(pkg.exports['./cordis.patch.yml'], './cordis.patch.yml')
    assert.equal(pkg.exports['./locale/*.json'], './locale/*.json')
    assert.equal(pkg.exports['./icon'], './icon.svg')
    assert.equal(pkg.exports['./package.json'], './package.json')
    for (const entry of ['lib', 'cordis.patch.yml', 'locale/*.json', 'icon.svg', 'LICENSE', 'README.md', 'README_EN.md', 'CHANGELOG.md']) {
      assert.ok(pkg.files.includes(entry), `files must include ${entry}`)
    }
    assert.equal(pkg.dsh.bundle.patch, './cordis.patch.yml')
    assert.equal(pkg.dsh.market.icon, 'icon.svg')
    assert.deepEqual(pkg.dsh.market.categories, ['tools'])
    assert.equal(pkg.engines.node, '>=22')
    assert.equal(pkg.engines.dsh, '^0.4.0-rc.1 || ^0.4.1-alpha.1')
    assert.equal(pkg.peerDependencies['@deepseek-ai/cordis'], '~4.3.0 || ~4.3.1-alpha.1')
    assert.equal(pkg.scripts.build, 'tsc -p tsconfig.json')
    assert.equal(pkg.scripts.test, 'node --test test/*.test.mjs')
  })

  it('inserts one Host Cordis row for the package', () => {
    const patch = read('cordis.patch.yml')
    assert.match(patch, /^- insert:\n/u)
    assert.match(patch, /^    - id: fix-linux-open-in-app$/mu)
    assert.match(patch, /^      name: '@zerodegress\/dsh-fix-linux-open-in-app'$/mu)
    assert.match(patch, /^      inject: \[desktopFiles\]$/mu)
  })

  it('keeps locale metadata synchronized with the market entry', () => {
    const pkg = readJson('package.json')
    for (const locale of ['en', 'zh']) {
      const file = readJson(`locale/${locale}.json`)
      assert.deepEqual(file.meta, {
        title: pkg.dsh.market.title[locale],
        description: pkg.dsh.market.description[locale],
      })
    }
  })

  it('ships a small valid SVG icon, matching READMEs, license, and changelog', () => {
    const icon = read('icon.svg')
    assert.ok(statSync(path.join(PACKAGE_DIR, 'icon.svg')).size <= 32 * 1024)
    assert.match(icon, /^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg" /u)
    assert.ok(!/<(?:script|style|image|foreignObject)\b/iu.test(icon))
    const zh = read('README.md')
    const en = read('README_EN.md')
    assert.ok(zh.startsWith(`# ${PACKAGE_NAME}\n\n中文 | [English](README_EN.md)\n`))
    assert.ok(en.startsWith(`# ${PACKAGE_NAME}\n\n[中文](README.md) | English\n`))
    const license = read('LICENSE')
    assert.match(license, /^MIT License\n/u)
    assert.match(license, /Copyright \(c\) 2026 zerodegress/u)
    const changelog = read('CHANGELOG.md')
    assert.match(changelog, /^# Changelog\n/u)
    assert.match(changelog, /^### Added$/mu)
    assert.doesNotMatch(changelog, /^### (?:Fixed|Removed)$/mu)
  })
})
