function shorten(value, limit = 400) {
  const text = typeof value === 'string' ? value : String(value)
  return text.length > limit ? `${text.slice(0, limit)}…` : text
}

function present(value) {
  return value !== undefined && value !== null && value !== ''
}

function readable(value) {
  if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') return String(value)
  if (!value || typeof value !== 'object') return undefined
  let content
  if (typeof value.content === 'string') content = value.content
  else if (typeof value.text === 'string' && value.text !== '') content = value.text
  else if (typeof value.current === 'number' && Number.isFinite(value.current)) content = String(value.current)
  if (content === undefined) return undefined
  return value.truncated === true ? `${content}…` : content
}

function actionName(action) {
  if (typeof action === 'string') return action
  if (action && typeof action === 'object' && typeof action.name === 'string') return action.name
  return undefined
}

export function renderAccessibilityTree(nodes, options = {}) {
  const lines = []
  for (const node of nodes) {
    const depth = Math.max(0, Math.min(64, Number(node?.depth) || 0))
    const parts = [`[e${node.index}] ${node.role || 'node'}`]
    if (present(node.name)) parts.push(JSON.stringify(shorten(node.name)))
    if (present(node.description) && node.description !== node.name) parts.push(`description=${JSON.stringify(shorten(node.description))}`)
    const text = readable(node.text)
    if (present(text) && text !== node.name) parts.push(`text=${JSON.stringify(shorten(text))}`)
    const value = readable(node.value)
    if (present(value)) parts.push(`value=${JSON.stringify(shorten(value))}`)
    const facts = []
    if (Array.isArray(node.states) && node.states.length > 0) facts.push(`states=[${node.states.join(',')}]`)
    if (Array.isArray(node.actions) && node.actions.length > 0) {
      const names = node.actions.map(actionName).filter(present)
      if (names.length > 0) facts.push(`actions=[${names.join(',')}]`)
    }
    if (node.supports_editable_text) facts.push('editable')
    if (options.details && node.bounds) {
      const { x, y, width, height } = node.bounds
      if ([x, y, width, height].every(value => typeof value === 'number')) {
        facts.push(`bounds=[${x},${y},${width},${height}]`)
      }
    }
    if (facts.length > 0) parts.push(facts.join(' '))
    lines.push(`${'  '.repeat(depth)}${parts.join(' ')}`)
  }
  if (lines.length === 0) lines.push('No accessibility nodes matched for this target.')
  return lines.join('\n')
}
