import { execFileSync } from 'node:child_process'
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseMarketIndex } from '@deepseek-ai/dsh-plugin-market-index'

const ROOT_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const PACKAGES_DIR = path.join(ROOT_DIR, 'packages')
const INDEX_PATH = path.join(ROOT_DIR, 'index.json')
const REPO_URL = 'https://github.com/zerodegress/dsh-plugins'
const GIT_INDEX_URL = `git+${REPO_URL}.git`

const CATEGORIES = {
  'voice-input': {
    title: {
      en: 'Voice Input',
      zh: '语音输入',
    },
  },
  'voice-output': {
    title: {
      en: 'Voice Output',
      zh: '语音输出',
    },
  },
  tools: {
    title: {
      en: 'Tools',
      zh: '工具',
    },
  },
  ui: {
    title: {
      en: 'UI',
      zh: '界面',
    },
  },
  presets: {
    title: {
      en: 'Presets',
      zh: '预设',
    },
  },
  workflow: {
    title: {
      en: 'Workflow',
      zh: '工作流',
    },
  },
}

const MIME_BY_EXT = {
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
}

function parseArgs(argv) {
  let overrideCommit
  let overrideTimestamp
  const sourceOverrides = new Map()
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--commit') overrideCommit = argv[++i]
    else if (argv[i] === '--timestamp') overrideTimestamp = Number(argv[++i])
    else if (argv[i] === '--source-commit') {
      const assignment = argv[++i] ?? ''
      const separator = assignment.indexOf('=')
      const relDir = assignment.slice(0, separator)
      const commit = assignment.slice(separator + 1)
      if (separator <= 0 || !/^packages\/[^/]+$/u.test(relDir) || !/^[0-9a-f]{40}$/u.test(commit)) {
        throw new Error('--source-commit expects packages/<name>=<40-hex-commit>')
      }
      sourceOverrides.set(relDir, commit)
    }
  }
  return { overrideCommit, overrideTimestamp, sourceOverrides }
}

function gitLatestCommitForPath(relPath) {
  try {
    const out = execFileSync('git', ['log', '-1', '--format=%H %ct', 'HEAD', '--', `:(top)${relPath}`], {
      cwd: ROOT_DIR,
      encoding: 'utf8',
    }).trim()
    if (out === '') return undefined
    const [commit, ts] = out.split(' ')
    if (!/^[0-9a-f]{40}$/u.test(commit ?? '')) return undefined
    const timestamp = Number(ts)
    if (!Number.isInteger(timestamp) || timestamp < 0) return undefined
    return { commit, timestamp }
  } catch {
    return undefined
  }
}

function inlineIconDataUrl(pkgDir, iconPath) {
  if (iconPath === undefined) return undefined
  if (iconPath.startsWith('data:') || iconPath.startsWith('https://')) return iconPath
  const resolved = path.join(pkgDir, iconPath)
  if (!existsSync(resolved)) {
    throw new Error(`Icon file not found: ${resolved}`)
  }
  const mime = MIME_BY_EXT[path.extname(resolved).toLowerCase()]
  if (mime === undefined) {
    throw new Error(`Unsupported icon extension for ${resolved}`)
  }
  const base64 = readFileSync(resolved).toString('base64')
  return `data:${mime};base64,${base64}`
}

function readPreviousIndex() {
  if (!existsSync(INDEX_PATH)) return new Map()
  try {
    const doc = JSON.parse(readFileSync(INDEX_PATH, 'utf8'))
    const map = new Map()
    for (const plugin of doc.plugins ?? []) {
      map.set(plugin.name, plugin.versions ?? [])
    }
    return map
  } catch {
    return new Map()
  }
}

function main() {
  const { overrideCommit, overrideTimestamp, sourceOverrides } = parseArgs(process.argv.slice(2))
  const previousVersions = readPreviousIndex()

  const dirs = readdirSync(PACKAGES_DIR, { withFileTypes: true })
    .filter(entry => entry.isDirectory())
    .map(entry => entry.name)
    .sort()

  const plugins = []
  for (const dirName of dirs) {
    const pkgDir = path.join(PACKAGES_DIR, dirName)
    const pkgJsonPath = path.join(pkgDir, 'package.json')
    if (!existsSync(pkgJsonPath)) continue
    const pkg = JSON.parse(readFileSync(pkgJsonPath, 'utf8'))
    if (!pkg.dsh?.bundle) continue

    const relDir = `packages/${dirName}`
    const sourceOverride = sourceOverrides.get(relDir)
    const gitInfo = overrideCommit !== undefined
      ? {
          commit: overrideCommit,
          timestamp: Number.isInteger(overrideTimestamp) ? overrideTimestamp : Math.floor(Date.now() / 1000),
        }
      : sourceOverride !== undefined
        ? {
            commit: sourceOverride,
            timestamp: Number.isInteger(overrideTimestamp) ? overrideTimestamp : Math.floor(Date.now() / 1000),
          }
      : gitLatestCommitForPath(relDir)

    if (gitInfo === undefined) {
      throw new Error(
        `Cannot determine commit SHA for ${relDir}. Commit the package first, or pass --commit <40-hex-sha>.`,
      )
    }

    const market = pkg.dsh.market ?? {}
    const icon = inlineIconDataUrl(pkgDir, market.icon)
    const category = Array.isArray(market.categories) ? market.categories[0] : market.category
    const existing = previousVersions.get(pkg.name) ?? []
    const nextVersionEntry = {
      version: pkg.version,
      publishTimestamp: gitInfo.timestamp,
      source: {
        type: 'git',
        url: REPO_URL,
        commit: gitInfo.commit,
        path: relDir,
      },
      ...(pkg.engines?.dsh ? { engines: { dsh: pkg.engines.dsh } } : {}),
    }

    const mergedVersions = [
      nextVersionEntry,
      ...existing.filter(item => item.version !== pkg.version),
    ]

    plugins.push({
      name: pkg.name,
      ...(market.title ? { title: market.title } : {}),
      ...(market.description ? { description: market.description } : pkg.description ? { description: pkg.description } : {}),
      ...(icon ? { icon } : {}),
      ...(typeof pkg.author === 'string' ? { author: pkg.author } : {}),
      ...(typeof pkg.homepage === 'string' ? { homepage: pkg.homepage } : {}),
      repository: {
        url: REPO_URL,
        directory: relDir,
      },
      metadata: {
        ...(category ? { category } : {}),
        keywords: Array.isArray(pkg.keywords) ? pkg.keywords : [],
      },
      versions: mergedVersions,
    })
  }

  const index = {
    format: 1,
    title: {
      en: 'zerodegress DSH Plugins',
      zh: 'zerodegress DSH 插件仓库',
    },
    description: {
      en: 'Personal plugin collection for DeepSeek Harness (Git-installed, format 1 index).',
      zh: 'DeepSeek Harness 个人插件仓库（纯 Git 安装，Format 1 索引）。',
    },
    metadata: {
      categories: CATEGORIES,
    },
    plugins,
  }

  // Validate against official DSH Format 1 rules before writing.
  parseMarketIndex(index, GIT_INDEX_URL)
  parseMarketIndex(index, `https://raw.githubusercontent.com/zerodegress/dsh-plugins/master/index.json`)

  writeFileSync(INDEX_PATH, `${JSON.stringify(index, null, 2)}\n`, 'utf8')
  console.log(`Generated index.json with ${plugins.length} plugin(s).`)
}

main()
