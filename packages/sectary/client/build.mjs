import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { build } from 'esbuild'

const clientDir = dirname(fileURLToPath(import.meta.url))
const packageDir = dirname(clientDir)
const pkg = JSON.parse(await readFile(join(packageDir, 'package.json'), 'utf8'))
const css = await readFile(join(clientDir, 'styles.css'), 'utf8')

const result = await build({
  entryPoints: [join(clientDir, 'index.tsx')],
  bundle: true,
  format: 'cjs',
  platform: 'browser',
  target: ['es2022'],
  jsx: 'automatic',
  charset: 'utf8',
  legalComments: 'none',
  minify: false,
  write: false,
  outfile: join(packageDir, 'lib', 'client.js'),
  external: ['react', 'react-dom', 'react-dom/client', 'react/jsx-runtime', 'react/jsx-dev-runtime'],
  logLevel: 'warning',
})

const code = result.outputFiles[0].text
const wrapped = [
  'window.__ModuleLoader__.load({',
  `  id: ${JSON.stringify(pkg.name)},`,
  '  factory(require) {',
  '    var module = { exports: {} }',
  '    var exports = module.exports',
  code,
  '    return module.exports',
  '  },',
  '  meta: () => ({',
  '    stylesheets: {',
  `      'client/styles.css': { text: () => ${JSON.stringify(css)} },`,
  '    },',
  '  }),',
  '})',
  '',
].join('\n')

const out = join(packageDir, 'lib', 'client.js')
await mkdir(dirname(out), { recursive: true })
await writeFile(out, wrapped)
console.log(`built ${pkg.name} client -> lib/client.js (${wrapped.length} bytes)`)
