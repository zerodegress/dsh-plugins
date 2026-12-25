import assert from 'node:assert/strict'
import { chmodSync, mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { findComputerUseLinux } from '../lib/index.js'

function fakeBinary(directory) {
  mkdirSync(directory, { recursive: true })
  const path = join(directory, 'computer-use-linux')
  writeFileSync(path, '#!/bin/sh\nexit 0\n')
  chmodSync(path, 0o755)
  return path
}

test('findComputerUseLinux prefers configured path and validates it', () => {
  const root = mkdtempSync(join(tmpdir(), 'dsh-cul-find-'))
  const configured = fakeBinary(join(root, 'configured'))
  const fromEnvironment = fakeBinary(join(root, 'environment'))
  const env = { PATH: join(root, 'path'), DSH_COMPUTER_USE_LINUX_BIN: fromEnvironment }
  assert.equal(findComputerUseLinux(configured, env), configured)
  assert.throws(() => findComputerUseLinux('relative/computer-use-linux', env), /helperPath must be an absolute path/)
  assert.throws(() => findComputerUseLinux(join(root, 'missing'), env), /was not found/)
})

test('findComputerUseLinux resolves DSH_COMPUTER_USE_LINUX_BIN', () => {
  const root = mkdtempSync(join(tmpdir(), 'dsh-cul-find-'))
  const binary = fakeBinary(join(root, 'bin'))
  assert.equal(findComputerUseLinux(undefined, { PATH: '', DSH_COMPUTER_USE_LINUX_BIN: binary }), binary)
  assert.equal(findComputerUseLinux(undefined, { PATH: join(root, 'bin'), DSH_COMPUTER_USE_LINUX_BIN: 'computer-use-linux' }), binary)
  assert.throws(() => findComputerUseLinux(undefined, { PATH: '', DSH_COMPUTER_USE_LINUX_BIN: join(root, 'missing') }), /DSH_COMPUTER_USE_LINUX_BIN/)
})

test('findComputerUseLinux searches PATH and ignores hardcoded locations', () => {
  const root = mkdtempSync(join(tmpdir(), 'dsh-cul-find-'))
  const first = fakeBinary(join(root, 'first'))
  fakeBinary(join(root, 'second'))
  assert.equal(findComputerUseLinux(undefined, { PATH: [join(root, 'empty'), join(root, 'first'), join(root, 'second')].join(':') }), first)

  const home = join(root, 'home')
  fakeBinary(join(home, '.local/bin'))
  fakeBinary(join(home, '.local/share/mise/shims'))
  const emptyPath = join(root, 'empty')
  mkdirSync(emptyPath)
  assert.throws(
    () => findComputerUseLinux(undefined, { HOME: home, PATH: emptyPath }),
    error => /computer-use-linux was not found/.test(error.message) && /helperPath/.test(error.message) && /DSH_COMPUTER_USE_LINUX_BIN/.test(error.message),
  )
})
