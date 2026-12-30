import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'

const PACKAGE_NAME = '@zerodegress/dsh-smart-auto-review'

function loadBundle(source) {
  let registration
  const loader = { load(value) { registration = value } }
  new Function('window', source)({ __ModuleLoader__: loader })
  return registration
}

test('registers the Auto permission mode presentation for the Web client', () => {
  const registration = loadBundle(readFileSync(new URL('../lib/client.js', import.meta.url), 'utf8'))
  assert.equal(registration.id, PACKAGE_NAME)
  assert.deepEqual(registration.meta(), {})
  const plugin = registration.factory(() => { throw new Error('client bundle must not require modules') })
  assert.deepEqual(plugin.inject, [])
  assert.equal(typeof plugin.apply, 'function')

  let language = 'en'
  const injected = []
  const locales = new Map()
  const modes = new Map()
  const disposed = []
  const scope = {
    effect(fn, label) {
      const cleanup = fn()
      assert.equal(typeof cleanup, 'function', `${label} must return a disposer`)
      disposed.push(cleanup)
      return cleanup
    },
    locale: {
      register(ns, dictionaries) {
        locales.set(ns, dictionaries)
        return () => {}
      },
      bind(ns) {
        return key => locales.get(ns)[language][key] ?? key
      },
    },
    permissionModes: {
      register(id, resolver) {
        modes.set(id, resolver)
        return () => {}
      },
    },
  }
  plugin.apply({
    inject(services, callback) {
      injected.push(services)
      callback(scope)
    },
  })

  assert.deepEqual(injected, [['locale', 'permissionModes']])
  assert.deepEqual([...locales.keys()], ['smartAutoReview'])
  assert.deepEqual(Object.keys(locales.get('smartAutoReview')).sort(), ['en', 'zh'])
  assert.deepEqual([...modes.keys()], ['auto'])
  const resolver = modes.get('auto')
  const english = resolver({ value: 'auto', name: 'auto' })
  assert.equal(english.label, 'Auto')
  assert.equal(english.badge, 'SMART')
  assert.match(english.description, /tool call/u)
  assert.match(english.confirmation.title, /Auto permission/u)
  assert.match(english.confirmation.description, /not foolproof/u)
  assert.match(english.confirmation.acknowledgeLabel, /understand these risks/u)
  assert.equal(english.confirmation.confirmLabel, 'Enable Auto')

  language = 'zh'
  const chinese = resolver({ value: 'auto', name: 'auto' })
  assert.equal(chinese.label, '自动')
  assert.equal(chinese.badge, '智能')
  assert.match(chinese.description, /工具调用/u)
  assert.match(chinese.confirmation.title, /自动权限/u)
  assert.match(chinese.confirmation.acknowledgeLabel, /风险/u)
  assert.equal(chinese.confirmation.confirmLabel, '启用自动模式')
  assert.equal(disposed.length, 2)
})
