import { existsSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { marketInstallTarget, parseMarketIndex } from '@deepseek-ai/dsh-plugin-market-index'

const ROOT_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const INDEX_PATH = path.join(ROOT_DIR, 'index.json')
const GIT_INDEX_URL = 'git+https://github.com/zerodegress/dsh-plugins.git'
const HTTPS_INDEX_URL = 'https://raw.githubusercontent.com/zerodegress/dsh-plugins/master/index.json'

if (!existsSync(INDEX_PATH)) {
  console.error(`Missing ${INDEX_PATH}. Run "pnpm index:gen" after committing packages.`)
  process.exit(1)
}

const raw = JSON.parse(readFileSync(INDEX_PATH, 'utf8'))
const gitValidated = parseMarketIndex(raw, GIT_INDEX_URL)
parseMarketIndex(raw, HTTPS_INDEX_URL)

for (const plugin of gitValidated.plugins) {
  const latest = plugin.versions[0]
  if (latest === undefined) continue
  const target = marketInstallTarget(plugin.name, latest)
  if (latest.source.type === 'git' && latest.source.path !== undefined) {
    const pkgDir = path.join(ROOT_DIR, latest.source.path)
    const pkgJsonPath = path.join(pkgDir, 'package.json')
    if (!existsSync(pkgJsonPath)) {
      throw new Error(`Plugin ${plugin.name} references missing directory: ${latest.source.path}`)
    }
    const pkg = JSON.parse(readFileSync(pkgJsonPath, 'utf8'))
    if (pkg.name !== plugin.name) {
      throw new Error(`Package name mismatch at ${latest.source.path}: ${pkg.name} !== ${plugin.name}`)
    }
    if (!pkg.dsh?.bundle?.patch) {
      throw new Error(`Plugin ${plugin.name} is missing dsh.bundle.patch in package.json`)
    }
    if (pkg.main !== undefined) {
      const mainEntry = path.join(pkgDir, pkg.main)
      if (!existsSync(mainEntry)) {
        throw new Error(`Plugin ${plugin.name} is missing built entry ${mainEntry}; run "pnpm build" and commit lib/.`)
      }
    }
  }
  console.log(`OK ${plugin.name}@${latest.version} -> ${target.spec}`)
}
console.log(`Validated index.json (${gitValidated.plugins.length} plugin(s)) for both Git and HTTPS index URLs.`)
