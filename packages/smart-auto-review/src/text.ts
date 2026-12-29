export function truncateHeadTail(text: string, maxChars: number, headRatio = 0.7): string {
  if (maxChars <= 0) return ''
  if (text.length <= maxChars) return text
  const marker = '\n…[truncated]…\n'
  if (maxChars <= marker.length) return text.slice(0, maxChars)
  const remaining = maxChars - marker.length
  const ratio = Math.min(1, Math.max(0, headRatio))
  const head = Math.ceil(remaining * ratio)
  const tail = remaining - head
  return `${text.slice(0, head)}${marker}${tail === 0 ? '' : text.slice(text.length - tail)}`
}

export function truncateWithLabel(text: string, maxChars: number, headRatio = 0.7): string {
  if (maxChars <= 0) return ''
  if (text.length <= maxChars) return text
  const marker = `\n…[truncated ${text.length} chars]…\n`
  if (maxChars <= marker.length) return text.slice(0, maxChars)
  const remaining = maxChars - marker.length
  const ratio = Math.min(1, Math.max(0, headRatio))
  const head = Math.ceil(remaining * ratio)
  const tail = remaining - head
  return `${text.slice(0, head)}${marker}${tail === 0 ? '' : text.slice(text.length - tail)}`
}

export function escapeXmlText(text: string): string {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
}
