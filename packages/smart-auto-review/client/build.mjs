import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const clientDir = dirname(fileURLToPath(import.meta.url))
const packageDir = dirname(clientDir)
const pkg = JSON.parse(await readFile(join(packageDir, 'package.json'), 'utf8'))
const source = await readFile(join(clientDir, 'index.cjs'), 'utf8')

const wrapped = [
  'window.__ModuleLoader__.load({',
  `  id: ${JSON.stringify(pkg.name)},`,
  '  factory() {',
  '    var module = { exports: {} }',
  '    var exports = module.exports',
  source.replace(/\n$/u, ''),
  '    return module.exports',
  '  },',
  '  meta: () => ({}),',
  '})',
  '',
].join('\n')

const out = join(packageDir, 'lib', 'client.js')
await mkdir(dirname(out), { recursive: true })
await writeFile(out, wrapped)
console.log(`built ${pkg.name} client -> lib/client.js (${wrapped.length} bytes)`)
