import { mkdtemp, rm } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'

const clone = value => structuredClone(value)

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
  }
  const listeners = new Map()
  let nextCoreId = 1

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
        calls.agentsCreate.push(clone(request))
        if (options.createError !== undefined) throw options.createError
        return defaultCreate()
      },
      async resume(request) {
        calls.agentsResume.push(clone(request))
        if (options.resumeError !== undefined) throw options.resumeError
        if (options.resumeHandler !== undefined) return options.resumeHandler(request)
        const agent = agentsMap.get(String(request.resumeSessionId))
        if (agent === undefined) throw new Error('resume target not found')
        return handleFor(agent)
      },
      get(id) {
        return agentsMap.get(String(id))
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
