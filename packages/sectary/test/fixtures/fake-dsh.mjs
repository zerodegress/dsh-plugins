import { mkdtemp, rm } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'

const clone = value => structuredClone(value)

function selectionValues(options) {
  if (options === undefined) return undefined
  return {
    provider: options.provider,
    model: options.model,
    ...(options.reasoningEffort === undefined ? {} : { reasoningEffort: String(options.reasoningEffort) }),
  }
}

function requestSnapshot(request) {
  return {
    ...(request.resumeSessionId === undefined ? {} : { resumeSessionId: String(request.resumeSessionId) }),
    ...(request.meta === undefined ? {} : { meta: clone(request.meta) }),
    ...(request.agentOptions === undefined ? {} : { agentOptions: selectionValues(request.agentOptions) }),
    setup: request.setup !== undefined,
  }
}

export async function useFakeDshHome(t) {
  const root = await mkdtemp(path.join(os.tmpdir(), 'dsh-sectary-core-'))
  const previous = process.env.DSH_HOME
  process.env.DSH_HOME = root
  t.after(async () => {
    if (previous === undefined) delete process.env.DSH_HOME
    else process.env.DSH_HOME = previous
    await rm(root, { recursive: true, force: true })
  })
  return root
}

export function makeFakeAgent({ id, status = 'idle', events = [] } = {}) {
  const inbox = { nextTurn: [], nextStep: [] }
  let recordedSelection
  const agent = {
    id,
    status,
    inbox,
    events,
    followups: [],
    steers: [],
    cancels: [],
    followup(message) {
      this.followups.push(clone(message))
      inbox.nextTurn.push(clone(message))
    },
    steer(message) {
      this.steers.push(clone(message))
      inbox.nextStep.push(clone(message))
    },
    cancel(cause) {
      this.cancels.push(clone(cause))
    },
    session: {
      id,
      readEvents: async () => clone(agent.events),
    },
    agentOptions: undefined,
    selects: [],
    model: {
      current() { return clone(recordedSelection ?? selectionValues(agent.agentOptions)) },
      select(selection) {
        agent.selects.push(clone(selection))
        recordedSelection = clone(selection)
      },
    },
  }
  return agent
}

export function createMemoryDomain(seed = {}) {
  const tables = new Map()
  for (const name of ['tasks', 'tokens']) tables.set(name, new Map(Object.entries(seed[name] ?? {})))
  let globalValue = clone(seed.global ?? {})
  const stats = { opens: 0, closes: 0 }

  const domain = {
    stats,
    state: {
      tables,
      global: () => clone(globalValue),
      setGlobal(value) { globalValue = clone(value) },
    },
    table(name) {
      if (!tables.has(name)) tables.set(name, new Map())
      const table = tables.get(name)
      return {
        get: id => {
          const value = table.get(id)
          return value === undefined ? undefined : clone(value)
        },
        put: async (id, value) => {
          table.set(id, clone(value))
        },
        delete: async id => table.delete(id),
        entries: function* () {
          for (const [id, value] of table) yield [id, clone(value)]
        },
        keys: () => table.keys(),
      }
    },
    global: {
      get: () => clone(globalValue),
      set: async value => { globalValue = clone(value) },
    },
    async close() { stats.closes += 1 },
  }
  return domain
}

export function makeFakeContext(options = {}) {
  const domain = options.domain ?? createMemoryDomain(options.seed)
  const agentsMap = new Map()
  for (const agent of options.initialAgents ?? []) agentsMap.set(String(agent.id), agent)
  const calls = {
    agentsCreate: [],
    agentsResume: [],
    sessionCreate: [],
    sessionPrompt: [],
    scheduleCatalog: 0,
    scheduleCreate: [],
    scheduleEdit: [],
    scheduleRun: [],
    webRoutes: [],
    rpcChannels: [],
    effects: [],
    warnings: [],
    provided: [],
    disposedAgents: [],
    disposedRoutes: [],
    disposedRpc: [],
    llmListProviders: 0,
    llmListModels: [],
    llmResolveModelInfo: [],
    llmIsModelInCatalog: [],
    llmResolveCallConfig: [],
    defaultModelSaves: [],
    presetResolves: [],
    presetMounts: [],
  }
  const listeners = new Map()
  let nextCoreId = 1
  let defaultSelection = clone(options.defaultSelection ?? { provider: 'mock', model: 'mock-model' })
  const providerCatalog = options.providers ?? [{
    id: 'mock',
    name: 'Mock provider',
    models: [{
      id: 'mock-model',
      name: 'Mock model',
      description: 'Deterministic model for Sectary tests',
      reasoning: {
        efforts: [{ id: 'low', name: 'Low' }, { id: 'medium', name: 'Medium' }, { id: 'high', name: 'High' }],
        defaultEffort: 'medium',
      },
    }],
  }]
  const findProvider = id => providerCatalog.find(provider => provider.id === id)
  const findModel = (providerId, modelId) => findProvider(providerId)?.models.find(model => model.id === modelId)

  async function prepareAgent(agent, request) {
    agent.agentOptions = request.agentOptions
    if (request.setup === undefined) return
    const eventListeners = new Map()
    const agentCtx = {
      listeners: eventListeners,
      on(event, listener) {
        if (!eventListeners.has(event)) eventListeners.set(event, new Set())
        eventListeners.get(event).add(listener)
        return () => eventListeners.get(event).delete(listener)
      },
    }
    await request.setup(agentCtx, agent)
    agent.agentCtx = agentCtx
  }

  function handleFor(agent) {
    return {
      agent,
      dispose: async () => {
        calls.disposedAgents.push(String(agent.id))
        agentsMap.delete(String(agent.id))
        agent.disposed = true
      },
    }
  }

  function defaultCreate() {
    const id = options.coreSessionId ?? `core-session-${nextCoreId++}`
    const agent = options.makeCoreAgent?.(id) ?? makeFakeAgent({ id, events: options.coreEvents ?? [] })
    agentsMap.set(id, agent)
    return handleFor(agent)
  }

  const ctx = {
    reflect: {
      provide(name, value) {
        calls.provided.push({ name, value })
        ctx[name] = value
      },
    },
    logger: {
      warn: (...args) => calls.warnings.push(args),
      info: () => {},
      debug: () => {},
      error: (...args) => calls.warnings.push(args),
    },
    on(event, listener) {
      if (!listeners.has(event)) listeners.set(event, new Set())
      listeners.get(event).add(listener)
      return () => listeners.get(event).delete(listener)
    },
    effect(fn, label) {
      const dispose = fn()
      calls.effects.push({ label, dispose })
      return () => {}
    },
    storageDomain: {
      async open(spec) {
        domain.stats.opens += 1
        calls.openedDomain = spec
        return domain
      },
    },
    agents: {
      async create(request) {
        calls.agentsCreate.push(requestSnapshot(request))
        if (options.createError !== undefined) throw options.createError
        const handle = defaultCreate()
        try {
          await prepareAgent(handle.agent, request)
        } catch (error) {
          await handle.dispose()
          throw error
        }
        return handle
      },
      async resume(request) {
        calls.agentsResume.push(requestSnapshot(request))
        if (options.resumeError !== undefined) throw options.resumeError
        if (options.resumeHandler !== undefined) return options.resumeHandler(request)
        const agent = agentsMap.get(String(request.resumeSessionId))
        if (agent === undefined) throw new Error('resume target not found')
        await prepareAgent(agent, request)
        return handleFor(agent)
      },
      get(id) {
        return agentsMap.get(String(id))
      },
    },
    llm: {
      listProviders() {
        calls.llmListProviders += 1
        if (options.listProvidersError !== undefined) throw options.listProvidersError
        return providerCatalog.map(provider => ({ id: provider.id, name: provider.name }))
      },
      async listModels(providerId) {
        calls.llmListModels.push(providerId)
        const provider = findProvider(providerId)
        if (provider === undefined) throw new Error('provider not found')
        if (provider.listError !== undefined) throw provider.listError
        return provider.models.map(model => ({
          provider: providerId,
          id: model.id,
          name: model.name,
          ...(model.description === undefined ? {} : { description: model.description }),
        }))
      },
      async resolveModelInfo(providerId, modelId) {
        calls.llmResolveModelInfo.push({ provider: providerId, model: modelId })
        const model = findModel(providerId, modelId)
        if (model === undefined) throw new Error('model not found')
        if (model.resolveError !== undefined) throw model.resolveError
        return {
          provider: providerId,
          id: model.id,
          name: model.name,
          ...(model.description === undefined ? {} : { description: model.description }),
          ...(model.reasoning === undefined ? {} : { reasoning: clone(model.reasoning) }),
        }
      },
      async isModelInCatalog(providerId, modelId) {
        calls.llmIsModelInCatalog.push({ provider: providerId, model: modelId })
        if (options.isModelInCatalog !== undefined) return options.isModelInCatalog(providerId, modelId)
        return findModel(providerId, modelId) !== undefined
      },
      async resolveCallConfig(config) {
        calls.llmResolveCallConfig.push(clone(config))
        if (options.resolveCallConfig !== undefined) return options.resolveCallConfig(config)
        const model = findModel(config.provider, config.model)
        if (model === undefined) throw new Error('model is not available')
        const requested = config.reasoningEffort
        if (requested !== undefined && !(model.reasoning?.efforts ?? []).some(effort => effort.id === requested)) {
          throw new Error('unsupported reasoning effort')
        }
        const effective = requested ?? model.reasoning?.defaultEffort
        return { ...config, ...(effective === undefined ? {} : { reasoningEffort: effective }) }
      },
    },
    agentDefaultModel: {
      currentSelection: () => clone(defaultSelection),
      async saveSelection(selection) {
        calls.defaultModelSaves.push(clone(selection))
        defaultSelection = clone(selection)
      },
    },
    agentPresets: {
      async resolve(presetId) {
        calls.presetResolves.push(presetId ?? null)
        if (options.presetResolveError !== undefined) throw options.presetResolveError
        return { id: presetId ?? 'default' }
      },
      async mount(agentCtx, presetId) {
        calls.presetMounts.push({ agentCtx, id: presetId })
        if (options.presetMountError !== undefined) throw options.presetMountError
        return { id: presetId }
      },
    },
    sessionController: {
      async create(request) {
        calls.sessionCreate.push(clone(request))
        if (options.sessionCreateError !== undefined) throw options.sessionCreateError
        if (options.sessionCreateHandler !== undefined) return options.sessionCreateHandler(request, agentsMap)
        const sessionId = String(request.sessionId)
        if (options.workerAgent !== false) agentsMap.set(sessionId, makeFakeAgent({ id: sessionId, status: 'idle' }))
        return { sessionId }
      },
      async prompt(prompt, signal) {
        calls.sessionPrompt.push({ prompt: clone(prompt), signal })
        if (options.promptError !== undefined) {
          if (typeof options.promptError === 'function') options.promptError(prompt)
          throw options.promptError
        }
        if (options.promptHandler !== undefined) return options.promptHandler(prompt, signal, agentsMap)
      },
    },
    connection: {
      rpc: {
        handle(channel, handler) {
          calls.rpcChannels.push({ channel, handler })
          return async () => { calls.disposedRpc.push(channel) }
        },
      },
    },
    webServer: {
      register(route) {
        calls.webRoutes.push(route)
        return () => { calls.disposedRoutes.push(route.path) }
      },
    },
    workspaceRegistry: {
      list: () => options.workspaces ?? [],
      environments: {
        mainDirectory: environmentId => `/workspace/${String(environmentId)}`,
      },
    },
    schedule: {
      async catalog() {
        calls.scheduleCatalog += 1
        if (options.scheduleCatalogError !== undefined) throw options.scheduleCatalogError
        return clone(options.scheduleCatalog ?? [])
      },
      async create(input, callerId) {
        calls.scheduleCreate.push({ input: clone(input), callerId: String(callerId) })
        if (options.scheduleCreateHandler !== undefined) return options.scheduleCreateHandler(input, callerId)
        throw new Error('unexpected schedule.create')
      },
      async edit(input, callerId) {
        calls.scheduleEdit.push({ input: clone(input), callerId: String(callerId) })
        if (options.scheduleEditHandler !== undefined) return options.scheduleEditHandler(input, callerId)
        throw new Error('unexpected schedule.edit')
      },
      async run(input) {
        calls.scheduleRun.push({ input: clone(input) })
        if (options.scheduleRunHandler !== undefined) return options.scheduleRunHandler(input)
        throw new Error('unexpected schedule.run')
      },
    },
  }
  ctx.get = key => ctx[key]
  ctx.emit = (event, ...args) => [...(listeners.get(event) ?? [])].map(listener => listener(...args))
  ctx.listeners = listeners
  ctx.agentsMap = agentsMap
  return { ctx, calls, domain, agentsMap, listeners }
}
