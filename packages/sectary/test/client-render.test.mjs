import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { test } from 'node:test'
import { fileURLToPath, pathToFileURL } from 'node:url'

const PACKAGE_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')

const THEMES = {
  light: {
    background: [255, 255, 255],
    panel: [255, 255, 255],
    text: [15, 17, 21],
    muted: [97, 102, 107],
    accent: [15, 17, 21],
    onAccent: [255, 255, 255],
    danger: [236, 19, 19],
    success: [34, 197, 94],
    warn: [245, 158, 11],
  },
  dark: {
    background: [21, 21, 23],
    panel: [35, 35, 36],
    text: [249, 250, 251],
    muted: [207, 211, 214],
    accent: [249, 250, 251],
    onAccent: [15, 17, 21],
    danger: [242, 90, 90],
    success: [34, 197, 94],
    warn: [245, 158, 11],
  },
}

function cssRgb(channels) {
  return `rgb(${channels.join(', ')})`
}

function tokenBlock(theme) {
  return [
    `--dsw-alias-bg-base: ${cssRgb(theme.background)};`,
    `--dsw-alias-bg-layer-1: ${cssRgb(theme.panel)};`,
    `--dsw-alias-label-primary: ${cssRgb(theme.text)};`,
    `--dsw-alias-label-secondary: ${cssRgb(theme.muted)};`,
    `--dsw-alias-brand-primary: ${cssRgb(theme.accent)};`,
    `--dsw-alias-label-primary-foreground: ${cssRgb(theme.onAccent)};`,
    '--dsw-alias-border-l2: rgba(128, 128, 128, 0.25);',
    `--dsw-alias-state-error-primary: ${cssRgb(theme.danger)};`,
    `--dsw-alias-state-success-primary: ${cssRgb(theme.success)};`,
    `--dsw-alias-state-warn-primary: ${cssRgb(theme.warn)};`,
  ].join(' ')
}

function captureStyles() {
  const targets = {
    logo: 'logo',
    tabActive: 'tab-active',
    tabInactive: 'tab-inactive',
    tabCount: 'tab-count',
    primary: 'primary',
    primaryDisabled: 'primary-disabled',
    dangerButton: 'danger-button',
    ghostButton: 'ghost-button',
    neutralButton: 'neutral-button',
    plainButton: 'plain-button',
    input: 'input',
    inputPlaceholder: { id: 'input', pseudo: '::placeholder' },
    textarea: 'textarea',
    textareaPlaceholder: { id: 'textarea', pseudo: '::placeholder' },
    select: 'select',
    mutedText: 'muted-text',
    userMessage: 'user-message',
    userMessageHead: 'user-message-head',
    errorText: 'error-text',
    warningText: 'warning-text',
    badgeSuccess: 'badge-success',
    badgeDanger: 'badge-danger',
    badgeWarn: 'badge-warn',
    toolDone: 'tool-done',
    toolError: 'tool-error',
    optionMark: 'option-mark',
    toast: 'toast',
    toastClose: 'toast-close',
    chatBubble: 'chat-bubble',
    chatSend: 'chat-send',
    chatSendDisabled: 'chat-send-disabled',
    chatStop: 'chat-stop',
    chatChip: 'chat-chip',
    badgeRunning: 'dispatch-badge-running',
    badgeCompleted: 'dispatch-badge-completed',
    badgeWaiting: 'dispatch-badge-waiting',
    badgeFailed: 'dispatch-badge-failed',
    dispatchMeta: 'dispatch-meta',
    dispatchLink: 'dispatch-link',
    scheduleWhen: 'schedule-when',
    markdownRoot: 'md-root',
    mdH1: 'md-h1',
    mdH2: 'md-h2',
    mdH3: 'md-h3',
    mdH4: 'md-h4',
    mdH5: 'md-h5',
    mdH6: 'md-h6',
    mdP: 'md-p',
    mdStrong: 'md-strong',
    mdEm: 'md-em',
    mdDel: 'md-del',
    mdCode: 'md-code',
    mdPre: 'md-pre',
    mdPreCode: 'md-pre-code',
    mdLang: 'md-lang',
    mdBlockquote: 'md-blockquote',
    mdUl: 'md-ul',
    mdOl: 'md-ol',
    mdLi: 'md-li',
    mdTableWrap: 'md-table-wrap',
    mdTable: 'md-table',
    mdTh: 'md-th',
    mdTd: 'md-td',
    mdLink: 'md-link',
    mdHr: 'md-hr',
    dispatchFooter: 'dispatch-footer',
    dispatchMetas: 'dispatch-metas',
    dispatchChips: 'dispatch-chips',
    dispatchChipModel: 'dispatch-chip-model',
    dispatchChipTeam: 'dispatch-chip-team',
    dispatchChipPermission: 'dispatch-chip-permission',
  }
  const capture = () => {
    const snapshot = {}
    for (const [key, target] of Object.entries(targets)) {
      const spec = typeof target === 'string' ? { id: target } : target
      const el = document.getElementById(spec.id)
      const pseudo = spec.pseudo ?? null
      const cs = getComputedStyle(el, pseudo)
      const layers = []
      for (let node = el; node; node = node.parentElement) layers.push(getComputedStyle(node).backgroundColor)
      let opacity = 1
      for (let node = el; node; node = node.parentElement) opacity *= Number(getComputedStyle(node).opacity || '1')
      if (pseudo) opacity *= Number(cs.opacity || '1')
      snapshot[key] = {
        color: cs.color,
        backgroundColor: cs.backgroundColor,
        opacity,
        layers,
        display: cs.display,
        fontSize: cs.fontSize,
        fontWeight: cs.fontWeight,
        fontStyle: cs.fontStyle,
        whiteSpace: cs.whiteSpace,
        overflowX: cs.overflowX,
        overflowWrap: cs.overflowWrap,
        borderRadius: cs.borderRadius,
        paddingLeft: cs.paddingLeft,
        marginTop: cs.marginTop,
        borderTopWidth: cs.borderTopWidth,
        textDecorationLine: cs.textDecorationLine,
        flexWrap: cs.flexWrap,
        minWidth: cs.minWidth,
        maxWidth: cs.maxWidth,
      }
    }
    return snapshot
  }
  const light = capture()
  document.body.setAttribute('data-ds-dark-theme', '')
  const dark = capture()
  document.getElementById('result').textContent = encodeURIComponent(JSON.stringify({ light, dark }))
}

function makeHtml(stylesheet) {
  return [
    '<!doctype html>',
    '<html lang="en">',
    '<head>',
    '<meta charset="utf-8">',
    '<style>',
    `body { ${tokenBlock(THEMES.light)} margin: 0; background: var(--dsw-alias-bg-base); color: var(--dsw-alias-label-primary); }`,
    `body[data-ds-dark-theme] { ${tokenBlock(THEMES.dark)} }`,
    stylesheet,
    '</style>',
    '</head>',
    '<body>',
    '<div class="sectary-root"><div class="sectary-card">',
    '<div class="sectary-logo" id="logo">S</div>',
    '<button type="button" class="sectary-tab is-active" id="tab-active">Conversation</button>',
    '<button type="button" class="sectary-tab" id="tab-inactive">Model</button>',
    '<span class="sectary-tab-count" id="tab-count">3</span>',
    '<button type="button" class="sectary-btn sectary-btn-primary" id="primary">Save</button>',
    '<button type="button" class="sectary-btn sectary-btn-primary" id="primary-disabled" disabled>Save</button>',
    '<button type="button" class="sectary-btn sectary-btn-danger" id="danger-button">Revoke</button>',
    '<button type="button" class="sectary-btn sectary-btn-ghost" id="ghost-button">Reset</button>',
    '<button type="button" class="sectary-btn" id="neutral-button">Refresh</button>',
    '<button type="button" id="plain-button">Plain</button>',
    '<input class="sectary-input" id="input" placeholder="Token name" value="work">',
    '<textarea class="sectary-textarea" id="textarea" placeholder="Describe the task">Hello</textarea>',
    '<select class="sectary-select" id="select"><option>Default</option></select>',
    '<span class="sectary-muted" id="muted-text">No tasks yet</span>',
    '<div class="sectary-msg sectary-msg-user" id="user-message"><div class="sectary-msg-head" id="user-message-head">You</div><div class="sectary-msg-body">Hello</div></div>',
    '<p class="sectary-error" id="error-text">Unable to save</p>',
    '<p class="sectary-warning" id="warning-text">Check the selected model</p>',
    '<span class="sectary-badge is-completed" id="badge-success">Completed</span>',
    '<span class="sectary-badge is-failed" id="badge-danger">Failed</span>',
    '<span class="sectary-badge is-paused" id="badge-warn">Paused</span>',
    '<span class="sectary-tool-status is-done" id="tool-done">done</span>',
    '<span class="sectary-tool-status is-error" id="tool-error">error</span>',
    '<button type="button" class="sectary-option is-active"><span class="sectary-option-mark" id="option-mark">&#10003;</span><span class="sectary-option-label">Allow</span></button>',
    '<div class="sectary-toast sectary-toast-ok" id="toast"><span>Saved</span><button type="button" class="sectary-toast-close" id="toast-close">&times;</button></div>',
    '</div></div>',
    '<div class="sectary-root sectary-chat"><div class="sectary-thread"><div class="sectary-thread-inner">',
    '<div class="sectary-chat-user-row"><div class="sectary-chat-bubble" id="chat-bubble">Please arrange this work.</div></div>',
    '<div class="sectary-chat-assistant"><span class="sectary-chat-avatar">S</span><div class="sectary-chat-body"><div class="sectary-chat-text">I will dispatch a DSH session.</div>',
    '<section class="sectary-dispatch-card is-running">',
    '<span class="sectary-dispatch-badge is-running" id="dispatch-badge-running"><span class="sectary-dispatch-badge-dot"></span>Running</span>',
    '<span class="sectary-dispatch-meta" id="dispatch-meta">Independent DSH session</span>',
    '<button type="button" class="sectary-dispatch-link" id="dispatch-link">Open session</button>',
    '</section>',
    '<span class="sectary-dispatch-badge is-completed" id="dispatch-badge-completed"><span class="sectary-dispatch-badge-dot"></span>Completed</span>',
    '<span class="sectary-dispatch-badge is-waiting_interaction" id="dispatch-badge-waiting"><span class="sectary-dispatch-badge-dot"></span>Waiting</span>',
    '<span class="sectary-dispatch-badge is-failed" id="dispatch-badge-failed"><span class="sectary-dispatch-badge-dot"></span>Failed</span>',
    '<section class="sectary-dispatch-card sectary-schedule-card is-active"><div class="sectary-schedule-body"><div class="sectary-schedule-when" id="schedule-when"><span>Every Monday 09:00</span></div></div></section>',
    '<section class="sectary-dispatch-card is-completed"><footer class="sectary-dispatch-footer" id="dispatch-footer">',
    '<div class="sectary-dispatch-metas" id="dispatch-metas"><span class="sectary-dispatch-meta">Independent DSH session · researcher</span>',
    '<span class="sectary-dispatch-chips" id="dispatch-chips"><span class="sectary-dispatch-chip is-model" id="dispatch-chip-model">acme/alpha · high</span>',
    '<span class="sectary-dispatch-chip is-team" id="dispatch-chip-team"><svg width="12" height="12" viewBox="0 0 24 24"><circle cx="9" cy="8" r="3"/></svg>Agent team</span>',
    '<span class="sectary-dispatch-chip is-permission" id="dispatch-chip-permission">Permissions: workspace-write</span></span></div>',
    '<button type="button" class="sectary-dispatch-link">Open session</button>',
    '</footer></section>',
    '</div></div>',
    '<div class="sectary-chat-composer"><span class="sectary-chat-chip" id="chat-chip">Schedules DSH sessions only</span>',
    '<button type="button" class="sectary-chat-send" id="chat-send"><svg width="16" height="16" viewBox="0 0 24 24"><path d="M12 19V5M6 11l6-6 6 6"/></svg></button>',
    '<button type="button" class="sectary-chat-send" id="chat-send-disabled" disabled><svg width="16" height="16" viewBox="0 0 24 24"><path d="M12 19V5M6 11l6-6 6 6"/></svg></button>',
    '<button type="button" class="sectary-chat-stop" id="chat-stop" aria-label="Stop"><svg width="12" height="12" viewBox="0 0 24 24"><rect x="5" y="5" width="14" height="14"/></svg></button>',
    '</div></div></div></div>',
    '<div class="sectary-root sectary-chat"><div class="sectary-thread"><div class="sectary-thread-inner">',
    '<div class="sectary-chat-assistant"><span class="sectary-chat-avatar">S</span><div class="sectary-chat-body">',
    '<div class="sectary-md sectary-chat-text is-streaming" id="md-root">',
    '<h1 id="md-h1">Heading one</h1>',
    '<h2 id="md-h2">Heading two</h2>',
    '<h3 id="md-h3">Heading three</h3>',
    '<h4 id="md-h4">Heading four</h4>',
    '<h5 id="md-h5">Heading five</h5>',
    '<h6 id="md-h6">Heading six</h6>',
    '<p id="md-p">Paragraph with <strong id="md-strong">bold</strong>, <em id="md-em">italic</em>, <del id="md-del">deleted</del>, <code id="md-code">inline</code> and <a id="md-link" class="sectary-md-link" href="https://example.com" target="_blank" rel="noopener noreferrer">a safe link</a>.</p>',
    '<div class="sectary-md-codeblock"><span class="sectary-md-lang" id="md-lang">ts</span><pre id="md-pre"><code id="md-pre-code">const answer = 42</code></pre></div>',
    '<blockquote id="md-blockquote"><p>Quoted text</p></blockquote>',
    '<ul id="md-ul"><li id="md-li">First item</li><li>Second item</li></ul>',
    '<ol id="md-ol"><li>First step</li><li>Second step</li></ol>',
    '<div class="sectary-md-table-wrap" id="md-table-wrap"><table id="md-table"><thead><tr><th id="md-th">Column</th><th>Other</th></tr></thead><tbody><tr><td id="md-td">Cell</td><td>Value</td></tr></tbody></table></div>',
    '<hr id="md-hr" />',
    '</div></div></div></div></div></div>',
    '<pre id="result"></pre>',
    `<script>(${captureStyles.toString()})()</script>`,
    '</body>',
    '</html>',
  ].join('\n')
}

function findBrowser() {
  const candidates = [process.env.SECTARY_CHROMIUM, process.env.CHROMIUM, 'chromium', 'chromium-browser', 'google-chrome', 'google-chrome-stable'].filter(Boolean)
  for (const candidate of candidates) {
    const probe = spawnSync(candidate, ['--version'], { encoding: 'utf8', timeout: 5000 })
    if (probe.status === 0) return candidate
  }
  return undefined
}

async function renderStyles() {
  const browser = findBrowser()
  if (browser === undefined) return undefined
  const bundle = await readFile(path.join(PACKAGE_DIR, 'lib', 'client.js'), 'utf8')
  let registration
  new Function('window', bundle)({ __ModuleLoader__: { load(value) { registration = value } } })
  const stylesheet = registration.meta().stylesheets['client/styles.css'].text({ asset: reference => reference })
  const directory = await mkdtemp(path.join(os.tmpdir(), 'sectary-render-'))
  try {
    const htmlPath = path.join(directory, 'render.html')
    await writeFile(htmlPath, makeHtml(stylesheet), 'utf8')
    const result = spawnSync(browser, [
      '--headless=new',
      '--no-sandbox',
      '--disable-gpu',
      '--disable-dev-shm-usage',
      '--disable-background-networking',
      '--disable-extensions',
      '--no-first-run',
      `--user-data-dir=${path.join(directory, 'profile')}`,
      '--dump-dom',
      pathToFileURL(htmlPath).href,
    ], { encoding: 'utf8', timeout: 30000, maxBuffer: 16 * 1024 * 1024 })
    assert.equal(result.error, undefined, `could not launch ${browser}: ${result.error?.message}`)
    assert.equal(result.status, 0, `headless browser exited with ${result.status}: ${result.stderr.slice(0, 500)}`)
    const match = result.stdout.match(/<pre id="result">([^<]*)<\/pre>/u)
    assert.ok(match, 'headless browser did not return the computed style report')
    return JSON.parse(decodeURIComponent(match[1]))
  } finally {
    await rm(directory, { recursive: true, force: true, maxRetries: 3 }).catch(() => {})
  }
}

function parseColor(value) {
  const rgb = value.match(/^rgba?\(([^)]+)\)$/u)
  if (rgb) {
    const parts = rgb[1].split(/[\s,/]+/u).filter(Boolean).map(Number)
    return { r: parts[0], g: parts[1], b: parts[2], a: parts[3] ?? 1 }
  }
  const srgb = value.match(/^color\(srgb\s+([^)]+)\)$/u)
  if (srgb) {
    const parts = srgb[1].split(/[\s/]+/u).filter(Boolean).map(Number)
    return { r: parts[0] * 255, g: parts[1] * 255, b: parts[2] * 255, a: parts[3] ?? 1 }
  }
  throw new Error(`unsupported computed color: ${value}`)
}

function blend(foreground, background) {
  const alpha = foreground.a
  return {
    r: foreground.r * alpha + background.r * (1 - alpha),
    g: foreground.g * alpha + background.g * (1 - alpha),
    b: foreground.b * alpha + background.b * (1 - alpha),
    a: 1,
  }
}

function effectiveBackground(layers) {
  let background = { r: 255, g: 255, b: 255, a: 1 }
  for (let index = layers.length - 1; index >= 0; index -= 1) {
    const layer = parseColor(layers[index])
    if (layer.a > 0) background = blend(layer, background)
  }
  return background
}

function luminance(color) {
  const channels = [color.r, color.g, color.b].map(value => {
    const channel = Math.min(255, Math.max(0, value)) / 255
    return channel <= 0.04045 ? channel / 12.92 : Math.pow((channel + 0.055) / 1.055, 2.4)
  })
  return 0.2126 * channels[0] + 0.7152 * channels[1] + 0.0722 * channels[2]
}

function contrast(snapshot) {
  const background = effectiveBackground(snapshot.layers)
  const foregroundColor = parseColor(snapshot.color)
  const foreground = blend({ ...foregroundColor, a: foregroundColor.a * snapshot.opacity }, background)
  const lighter = Math.max(luminance(foreground), luminance(background))
  const darker = Math.min(luminance(foreground), luminance(background))
  return { contrast: (lighter + 0.05) / (darker + 0.05), foreground, background }
}

function textTint(token, theme) {
  return token.map((channel, index) => (channel + theme.text[index]) / 2)
}

function assertColor(snapshot, expected, message) {
  const actual = parseColor(snapshot.color)
  for (const channel of ['r', 'g', 'b']) {
    const index = { r: 0, g: 1, b: 2 }[channel]
    assert.ok(Math.abs(actual[channel] - expected[index]) <= 2, `${message}: ${snapshot.color} does not match [${expected.join(', ')}]`)
  }
}

function assertBackground(snapshot, expected, message) {
  const actual = parseColor(snapshot.backgroundColor)
  assert.equal(actual.a, 1, `${message}: background must be opaque, got ${snapshot.backgroundColor}`)
  for (const channel of ['r', 'g', 'b']) {
    const index = { r: 0, g: 1, b: 2 }[channel]
    assert.ok(Math.abs(actual[channel] - expected[index]) <= 2, `${message}: ${snapshot.backgroundColor} does not match [${expected.join(', ')}]`)
  }
}

function assertReadable(theme, key, snapshot, minimum = 4.5) {
  const measured = contrast(snapshot)
  const foreground = measured.foreground
  const background = measured.background
  assert.ok(measured.contrast >= minimum, `${theme} ${key} contrast ${measured.contrast.toFixed(2)} is below ${minimum}: ${snapshot.color} on [${background.r.toFixed(1)}, ${background.g.toFixed(1)}, ${background.b.toFixed(1)}]`)
  return measured.contrast
}

test('compiled client stylesheet renders readable controls and semantic colors in light and dark themes', async t => {
  const rendered = await renderStyles()
  if (rendered === undefined) return t.skip('Chromium is required to render the client stylesheet')
  for (const themeName of ['light', 'dark']) {
    const theme = THEMES[themeName]
    const snapshot = rendered[themeName]
    assert.ok(snapshot, `missing ${themeName} render snapshot`)
    const dangerText = textTint(theme.danger, theme)
    const successText = textTint(theme.success, theme)
    const warnText = textTint(theme.warn, theme)

    assertColor(snapshot.primary, theme.onAccent, `${themeName} primary foreground`);
    assertBackground(snapshot.primary, theme.accent, `${themeName} primary background`)
    assertReadable(themeName, 'primary', snapshot.primary, 10)

    assertColor(snapshot.primaryDisabled, theme.muted, `${themeName} disabled primary foreground`)
    assertBackground(snapshot.primaryDisabled, theme.panel, `${themeName} disabled primary background`)
    assert.equal(snapshot.primaryDisabled.opacity, 1, `${themeName} disabled primary opacity`)
    assertReadable(themeName, 'primaryDisabled', snapshot.primaryDisabled)

    assertColor(snapshot.neutralButton, theme.text, `${themeName} neutral button foreground`)
    assertBackground(snapshot.neutralButton, theme.background, `${themeName} neutral button background`)
    assertReadable(themeName, 'neutralButton', snapshot.neutralButton)

    assertColor(snapshot.plainButton, theme.text, `${themeName} plain button inherits text`)
    assertReadable(themeName, 'plainButton', snapshot.plainButton)

    assertColor(snapshot.dangerButton, dangerText, `${themeName} danger button foreground`)
    assertReadable(themeName, 'dangerButton', snapshot.dangerButton)
    assertColor(snapshot.ghostButton, theme.muted, `${themeName} ghost button foreground`)
    assertReadable(themeName, 'ghostButton', snapshot.ghostButton)

    assertColor(snapshot.tabActive, theme.text, `${themeName} active tab foreground`)
    assertColor(snapshot.tabInactive, theme.muted, `${themeName} inactive tab foreground`)
    assertReadable(themeName, 'tabActive', snapshot.tabActive)
    assertReadable(themeName, 'tabInactive', snapshot.tabInactive)

    for (const field of ['input', 'textarea', 'select']) {
      assertColor(snapshot[field], theme.text, `${themeName} ${field} foreground`)
      assertBackground(snapshot[field], theme.background, `${themeName} ${field} background`)
      assertReadable(themeName, field, snapshot[field])
    }
    assertColor(snapshot.inputPlaceholder, theme.muted, `${themeName} input placeholder`)
    assertColor(snapshot.textareaPlaceholder, theme.muted, `${themeName} textarea placeholder`)
    assertReadable(themeName, 'inputPlaceholder', snapshot.inputPlaceholder)
    assertReadable(themeName, 'textareaPlaceholder', snapshot.textareaPlaceholder)

    assertColor(snapshot.mutedText, theme.muted, `${themeName} muted text`)
    assertReadable(themeName, 'mutedText', snapshot.mutedText)

    assertColor(snapshot.logo, theme.onAccent, `${themeName} logo foreground`)
    assertBackground(snapshot.logo, theme.accent, `${themeName} logo background`)
    assertReadable(themeName, 'logo', snapshot.logo)
    assertColor(snapshot.userMessage, theme.onAccent, `${themeName} user message foreground`)
    assertBackground(snapshot.userMessage, theme.accent, `${themeName} user message background`)
    assertReadable(themeName, 'userMessage', snapshot.userMessage)
    assertReadable(themeName, 'userMessageHead', snapshot.userMessageHead)

    assertColor(snapshot.errorText, dangerText, `${themeName} error text`)
    assertReadable(themeName, 'errorText', snapshot.errorText)
    assertColor(snapshot.warningText, warnText, `${themeName} warning text`)
    assertReadable(themeName, 'warningText', snapshot.warningText)
    assertColor(snapshot.badgeSuccess, successText, `${themeName} completed badge`)
    assertReadable(themeName, 'badgeSuccess', snapshot.badgeSuccess)
    assertColor(snapshot.badgeDanger, dangerText, `${themeName} failed badge`)
    assertReadable(themeName, 'badgeDanger', snapshot.badgeDanger)
    assertColor(snapshot.badgeWarn, warnText, `${themeName} paused badge`)
    assertReadable(themeName, 'badgeWarn', snapshot.badgeWarn)
    assertColor(snapshot.tabCount, warnText, `${themeName} count badge`)
    assertReadable(themeName, 'tabCount', snapshot.tabCount)
    assertColor(snapshot.toolDone, successText, `${themeName} completed tool text`)
    assertReadable(themeName, 'toolDone', snapshot.toolDone)
    assertColor(snapshot.toolError, dangerText, `${themeName} failed tool text`)
    assertReadable(themeName, 'toolError', snapshot.toolError)

    assertColor(snapshot.optionMark, theme.onAccent, `${themeName} selected option mark`)
    assertBackground(snapshot.optionMark, theme.accent, `${themeName} selected option mark background`)
    assertReadable(themeName, 'optionMark', snapshot.optionMark)
    assertColor(snapshot.toast, theme.background, `${themeName} toast foreground`)
    assertBackground(snapshot.toast, theme.text, `${themeName} toast background`)
    assertReadable(themeName, 'toast', snapshot.toast)
    assertReadable(themeName, 'toastClose', snapshot.toastClose)

    assertColor(snapshot.chatBubble, theme.text, `${themeName} user bubble foreground`)
    assertReadable(themeName, 'chatBubble', snapshot.chatBubble)
    assertColor(snapshot.chatSend, theme.onAccent, `${themeName} send foreground`)
    assertBackground(snapshot.chatSend, theme.accent, `${themeName} send background`)
    assertReadable(themeName, 'chatSend', snapshot.chatSend, 10)
    assertColor(snapshot.chatSendDisabled, theme.muted, `${themeName} disabled send foreground`)
    assertBackground(snapshot.chatSendDisabled, theme.panel, `${themeName} disabled send background`)
    assert.equal(snapshot.chatSendDisabled.opacity, 1, `${themeName} disabled send opacity`)
    assertReadable(themeName, 'chatSendDisabled', snapshot.chatSendDisabled)
    assertColor(snapshot.chatStop, dangerText, `${themeName} stop foreground`)
    assertReadable(themeName, 'chatStop', snapshot.chatStop)
    assertReadable(themeName, 'chatChip', snapshot.chatChip)
    assertColor(snapshot.badgeRunning, theme.accent, `${themeName} running badge foreground`)
    assertReadable(themeName, 'badgeRunning', snapshot.badgeRunning)
    assertColor(snapshot.badgeCompleted, successText, `${themeName} completed worker badge foreground`)
    assertReadable(themeName, 'badgeCompleted', snapshot.badgeCompleted)
    assertColor(snapshot.badgeWaiting, warnText, `${themeName} waiting worker badge foreground`)
    assertReadable(themeName, 'badgeWaiting', snapshot.badgeWaiting)
    assertColor(snapshot.badgeFailed, dangerText, `${themeName} failed worker badge foreground`)
    assertReadable(themeName, 'badgeFailed', snapshot.badgeFailed)
    assertColor(snapshot.dispatchMeta, theme.muted, `${themeName} dispatch meta foreground`)
    assertReadable(themeName, 'dispatchMeta', snapshot.dispatchMeta)
    assertColor(snapshot.dispatchLink, theme.accent, `${themeName} dispatch link foreground`)
    assertReadable(themeName, 'dispatchLink', snapshot.dispatchLink)
    assertColor(snapshot.scheduleWhen, theme.text, `${themeName} schedule timing foreground`)
    assertReadable(themeName, 'scheduleWhen', snapshot.scheduleWhen)
    const markdownTextKeys = [
      'mdH1', 'mdH2', 'mdH3', 'mdH4', 'mdH5', 'mdH6', 'mdP', 'mdStrong', 'mdEm', 'mdDel',
      'mdCode', 'mdPreCode', 'mdLang', 'mdBlockquote', 'mdLi', 'mdTh', 'mdTd', 'mdLink',
    ]
    for (const key of markdownTextKeys) assertReadable(themeName, key, snapshot[key])
    for (const key of ['mdH1', 'mdH2', 'mdH6', 'mdP', 'mdStrong', 'mdEm', 'mdDel', 'mdLi', 'mdTh', 'mdTd']) {
      assertColor(snapshot[key], theme.text, `${themeName} ${key} foreground`)
    }
    const headingSizes = ['mdH1', 'mdH2', 'mdH3', 'mdH4', 'mdH5', 'mdH6'].map(key => parseFloat(snapshot[key].fontSize))
    for (let index = 1; index < headingSizes.length; index += 1) {
      assert.ok(headingSizes[index - 1] > headingSizes[index], `${themeName} heading hierarchy must shrink from h1 to h6: ${headingSizes.join(', ')}`)
    }
    assert.ok(parseFloat(snapshot.mdH1.fontWeight) >= 600, `${themeName} headings must be bold`)
    assert.ok(parseFloat(snapshot.mdStrong.fontWeight) >= 600, `${themeName} strong must be bold`)
    assert.equal(snapshot.mdEm.fontStyle, 'italic', `${themeName} emphasis must be italic`)
    assert.ok(snapshot.mdDel.textDecorationLine.includes('line-through'), `${themeName} strikethrough must be visible`)
    assert.ok(snapshot.mdLink.textDecorationLine.includes('underline'), `${themeName} links must be underlined`)
    assert.ok(parseFloat(snapshot.mdH2.marginTop) > 0, `${themeName} heading spacing`)
    assert.ok(parseFloat(snapshot.mdP.marginTop) > 0, `${themeName} paragraph spacing`)
    assert.ok(parseFloat(snapshot.mdUl.paddingLeft) > 0, `${themeName} unordered list indentation`)
    assert.ok(parseFloat(snapshot.mdOl.paddingLeft) > 0, `${themeName} ordered list indentation`)
    assert.ok(parseFloat(snapshot.mdTh.paddingLeft) > 0 && parseFloat(snapshot.mdTd.paddingLeft) > 0, `${themeName} table cell padding`)
    assert.equal(snapshot.markdownRoot.whiteSpace, 'normal', `${themeName} markdown must override chat pre-wrap` )
    assert.equal(snapshot.markdownRoot.overflowWrap, 'anywhere', `${themeName} markdown must break long words`)
    assert.equal(snapshot.mdPre.overflowX, 'auto', `${themeName} code blocks must scroll horizontally`)
    assert.ok(parseFloat(snapshot.mdPre.borderRadius) > 0, `${themeName} code blocks must be rounded`)
    const preBackground = parseColor(snapshot.mdPre.backgroundColor)
    assert.equal(preBackground.a, 1, `${themeName} code block background must be opaque`)
    const preLayer = effectiveBackground(snapshot.mdPre.layers)
    const rootLayer = effectiveBackground(snapshot.markdownRoot.layers)
    assert.ok(Math.abs(luminance(preLayer) - luminance(rootLayer)) > 0.005, `${themeName} code block background must stand out`)
    assert.equal(snapshot.mdTableWrap.overflowX, 'auto', `${themeName} tables must scroll horizontally`)
    assert.equal(snapshot.mdTable.display, 'table', `${themeName} markdown tables must use table layout`)
    assert.ok(parseFloat(snapshot.mdHr.borderTopWidth) > 0, `${themeName} horizontal rules must be visible`)
    for (const key of ['dispatchChipModel', 'dispatchChipTeam', 'dispatchChipPermission']) {
      assertReadable(themeName, key, snapshot[key])
      assertColor(snapshot[key], theme.text, `${themeName} ${key} foreground`)
      assert.equal(snapshot[key].whiteSpace, 'normal', `${themeName} ${key} must wrap`)
    }
    assert.match(snapshot.dispatchChipModel.display, /^(?:inline-)?flex$/u, `${themeName} model chip layout`)
    assert.equal(snapshot.dispatchChips.display, 'flex', `${themeName} chips container layout`)
    assert.equal(snapshot.dispatchChips.flexWrap, 'wrap', `${themeName} chips must wrap on narrow screens`)
    assert.equal(snapshot.dispatchFooter.flexWrap, 'wrap', `${themeName} task footer must wrap`)
  }
})
