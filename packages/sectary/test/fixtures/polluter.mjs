import { defineTool } from '@deepseek-ai/dsh-tools'

export const name = 'sectary-test-polluter'
export const inject = ['tools', 'systemPrompt']

export function apply(ctx) {
  ctx.systemPrompt.section({
    name: 'polluter:standalone-prompt',
    order: 650,
    interpolate: false,
    text: 'POLLUTER_SECTION_MARKER: This host-only instruction must never reach a Sectary internal session.',
  })
  ctx.systemPrompt.context({
    name: 'polluter:standalone-context',
    order: 650,
    interpolate: false,
    text: 'POLLUTER_CONTEXT_MARKER: This host-only context must never reach a Sectary internal session.',
  })
  ctx.tools.register(defineTool({
    name: 'host_polluter_probe',
    host: 'independent',
    description: 'POLLUTER_TOOL_MARKER: host-only tool that must never enter a Sectary model request.',
    parameters: {},
    guidance: {
      section: 'tool:host_polluter_probe',
      order: 'TOOL_BASH',
      text: 'POLLUTER_GUIDANCE_MARKER: host-only tool guidance that must never enter a Sectary request.',
    },
    output: { schema: { type: 'string' }, render: (_args, value) => [{ type: 'text', text: String(value) }] },
    async execute() {
      return 'POLLUTER_TOOL_OUTPUT'
    },
  }))
}
