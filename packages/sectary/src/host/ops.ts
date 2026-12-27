import type { Context } from '@deepseek-ai/cordis'
import { SECTARY_API_BASE, SECTARY_ERROR_CODES, type ConversationSendRequest, type DispatchTaskRequest, type EventsPollRequest, type InteractionAnswer, type ModelSelectRequest, type ScheduleCreateInput, type ScheduleUpdateInput, type SectaryRpcOperation, type SectaryRpcRequest, type SectaryRpcResponse, type TaskMessageRequest } from '../shared.js'
import { SectaryError, toSectaryError } from './errors.js'
import { conversationAnswerSchema, conversationHistorySchema, conversationSendSchema, dispatchTaskSchema, emptyRequestSchema, eventsPollSchema, modelSelectSchema, parseRequest, scheduleCreateSchema, scheduleUpdateSchema, soulWriteSchema, taskIdSchema, taskMessageSchema, tokenCreateSchema, tokenRevokeSchema } from './protocol.js'
import type { SectaryService } from './core.js'

const RPC_OPERATIONS: readonly SectaryRpcOperation[] = [
  'status.get', 'core.reset', 'events.poll', 'conversation.history', 'conversation.send', 'conversation.cancel',
  'conversation.answerInteraction', 'interactions.list', 'tasks.dispatch', 'tasks.list', 'tasks.get', 'tasks.message',
  'tasks.cancel', 'workspaces.list', 'schedules.list', 'schedules.create', 'schedules.update', 'schedules.run',
  'schedules.delete', 'soul.read', 'soul.write', 'soul.reset', 'model.catalog', 'model.select', 'tokens.list', 'tokens.create', 'tokens.revoke',
]
const RPC_OPERATION_SET = new Set<string>(RPC_OPERATIONS)
const READ_OPERATIONS = new Set<string>([
  'status.get', 'events.poll', 'conversation.history', 'interactions.list', 'tasks.list', 'tasks.get',
  'workspaces.list', 'schedules.list', 'soul.read', 'model.catalog', 'tokens.list',
])

export interface RpcPeer { readonly principal: { readonly kind: string } }

export function isRpcOperation(value: string): value is SectaryRpcOperation {
  return RPC_OPERATION_SET.has(value)
}

export function operationScope(operation: SectaryRpcOperation): 'read' | 'write' {
  return READ_OPERATIONS.has(operation) ? 'read' : 'write'
}

export async function dispatchOperation(service: SectaryService, operation: SectaryRpcOperation, input: unknown, signal?: AbortSignal): Promise<unknown> {
  switch (operation) {
    case 'status.get': {
      parseRequest(emptyRequestSchema, input)
      return service.status()
    }
    case 'core.reset': {
      parseRequest(emptyRequestSchema, input)
      return service.resetCore()
    }
    case 'events.poll': {
      const request = parseRequest(eventsPollSchema, input)
      return service.eventsPoll(request as EventsPollRequest, signal)
    }
    case 'conversation.history': {
      const request = parseRequest(conversationHistorySchema, input)
      return service.conversationHistory(request as { limit?: number; before?: number })
    }
    case 'conversation.send': {
      const request = parseRequest(conversationSendSchema, input)
      return service.conversationSend(request as ConversationSendRequest)
    }
    case 'conversation.cancel': {
      parseRequest(emptyRequestSchema, input)
      return service.conversationCancel()
    }
    case 'conversation.answerInteraction': {
      const request = parseRequest(conversationAnswerSchema, input)
      return service.answerInteraction(request.interactionId, request.response as InteractionAnswer)
    }
    case 'interactions.list': {
      parseRequest(emptyRequestSchema, input)
      return service.listInteractions()
    }
    case 'tasks.dispatch': {
      const request = parseRequest(dispatchTaskSchema, input)
      return service.dispatchTask(request as DispatchTaskRequest)
    }
    case 'tasks.list': {
      parseRequest(emptyRequestSchema, input)
      return service.listTasks()
    }
    case 'tasks.get': {
      const request = parseRequest(taskIdSchema, input)
      return service.getTask(request.id)
    }
    case 'tasks.message': {
      const request = parseRequest(taskMessageSchema, input)
      return service.messageTask(request as TaskMessageRequest)
    }
    case 'tasks.cancel': {
      const request = parseRequest(taskIdSchema, input)
      return service.cancelTask(request.id)
    }
    case 'workspaces.list': {
      parseRequest(emptyRequestSchema, input)
      return service.listWorkspaces()
    }
    case 'schedules.list': {
      parseRequest(emptyRequestSchema, input)
      return service.listSchedules()
    }
    case 'schedules.create': {
      const request = parseRequest(scheduleCreateSchema, input)
      return service.createSchedule(request as ScheduleCreateInput)
    }
    case 'schedules.update': {
      const request = parseRequest(scheduleUpdateSchema, input)
      return service.updateSchedule(request as ScheduleUpdateInput)
    }
    case 'schedules.run': {
      const request = parseRequest(taskIdSchema, input)
      return service.runSchedule(request.id)
    }
    case 'schedules.delete': {
      const request = parseRequest(taskIdSchema, input)
      return service.deleteSchedule(request.id)
    }
    case 'soul.read': {
      parseRequest(emptyRequestSchema, input)
      return service.soulRead()
    }
    case 'soul.write': {
      const request = parseRequest(soulWriteSchema, input)
      return service.soulWrite(request)
    }
    case 'soul.reset': {
      parseRequest(emptyRequestSchema, input)
      return service.soulReset()
    }
    case 'model.catalog': {
      parseRequest(emptyRequestSchema, input)
      return service.modelCatalog()
    }
    case 'model.select': {
      const request = parseRequest(modelSelectSchema, input)
      return service.modelSelect(request as ModelSelectRequest)
    }
    case 'tokens.list': {
      parseRequest(emptyRequestSchema, input)
      return service.listTokens()
    }
    case 'tokens.create': {
      const request = parseRequest(tokenCreateSchema, input)
      return service.createToken(request)
    }
    case 'tokens.revoke': {
      const request = parseRequest(tokenRevokeSchema, input)
      return service.revokeToken(request)
    }
    default: {
      const exhaustive: never = operation
      throw new SectaryError('invalid_request', `unknown operation ${String(exhaustive)}`, 400)
    }
  }
}

export interface BoundaryError {
  readonly code: string
  readonly message: string
  readonly httpStatus: number
  readonly details: Record<string, unknown>
}

export function boundaryError(error: unknown): BoundaryError {
  const err = toSectaryError(error)
  const mapped = mapErrorCode(err)
  return { code: mapped, message: err.message.slice(0, 500), httpStatus: err.httpStatus, details: { ...err.details } }
}

function mapErrorCode(err: SectaryError): string {
  switch (err.code) {
    case 'invalid_request':
    case 'soul_too_large':
      return SECTARY_ERROR_CODES.invalidInput
    case 'task_not_found':
    case 'interaction_not_found':
    case 'schedule_not_found':
    case 'not_found':
      return SECTARY_ERROR_CODES.notFound
    case 'schedule_conflict':
    case 'schedule_execution_pending':
      return SECTARY_ERROR_CODES.scheduleConflict
    case 'forbidden':
      return SECTARY_ERROR_CODES.forbidden
    case 'unavailable':
      return err.details.resource === 'core' ? SECTARY_ERROR_CODES.coreUnavailable : SECTARY_ERROR_CODES.unavailable
    case 'internal_error':
    case 'soul_io':
      return SECTARY_ERROR_CODES.internal
    case 'aborted':
      return SECTARY_ERROR_CODES.unavailable
    default:
      if (err.code.startsWith('schedule_')) return SECTARY_ERROR_CODES.invalidInput
      return SECTARY_ERROR_CODES.internal
  }
}

export async function handleRpc(
  service: SectaryService,
  endpoint: string,
  payload: unknown,
  signal: AbortSignal,
  peer: RpcPeer,
): Promise<{ readonly ok: true; readonly value: unknown } | { readonly ok: false; readonly error: { readonly code: string; readonly message: string; readonly details: object } }> {
  if (peer.principal.kind !== 'owner') {
    return { ok: false, error: { code: SECTARY_ERROR_CODES.forbidden, message: 'owner access required', details: {} } }
  }
  if (!isRpcOperation(endpoint)) {
    return { ok: false, error: { code: SECTARY_ERROR_CODES.invalidInput, message: 'unknown operation', details: {} } }
  }
  try {
    const value = await dispatchOperation(service, endpoint, payload, signal)
    return { ok: true, value }
  } catch (error) {
    const mapped = boundaryError(error)
    return { ok: false, error: { code: mapped.code, message: mapped.message, details: mapped.details } }
  }
}

export function mountApiRoute(ctx: Context, service: SectaryService): () => void {
  return ctx.webServer.register({
    kind: 'prefix',
    path: SECTARY_API_BASE,
    auth: 'anonymous',
    handler: (req, res) => handleApiRequest(service, req, res),
  })
}

const MAX_BODY_BYTES = 2 * 1024 * 1024

interface ApiSuccess { readonly operation: SectaryRpcOperation; readonly input: unknown }

export async function handleApiRequest(service: SectaryService, req: import('node:http').IncomingMessage, res: import('node:http').ServerResponse): Promise<void> {
  try {
    const url = new URL(req.url ?? '/', 'http://localhost')
    if (!url.pathname.startsWith(`${SECTARY_API_BASE}/`) && url.pathname !== SECTARY_API_BASE) {
      sendApiError(res, 404, SECTARY_ERROR_CODES.notFound, 'not found')
      return
    }
    const method = (req.method ?? 'GET').toUpperCase()
    const rawPath = url.pathname.slice(SECTARY_API_BASE.length + 1)
    let segments: string[]
    try {
      segments = rawPath.split('/').filter(Boolean).map(segment => decodeURIComponent(segment))
    } catch {
      sendApiError(res, 400, SECTARY_ERROR_CODES.invalidInput, 'invalid path')
      return
    }
    if (segments.some(segment => segment === '..' || segment === '.')) {
      sendApiError(res, 400, SECTARY_ERROR_CODES.invalidInput, 'invalid path')
      return
    }
    const operationRoute = resolveApiRoute(method, segments, url)
    if (operationRoute === undefined || operationRoute.operation === 'core.reset') {
      sendApiError(res, 404, SECTARY_ERROR_CODES.notFound, 'not found')
      return
    }
    const authHeader = req.headers.authorization
    if (typeof authHeader !== 'string' || !/^Bearer\s+/i.test(authHeader)) {
      res.setHeader('WWW-Authenticate', 'Bearer')
      sendApiError(res, 401, SECTARY_ERROR_CODES.forbidden, 'missing bearer token')
      return
    }
    const token = authHeader.replace(/^Bearer\s+/i, '').trim()
    if (token.length === 0 || token.length > 512) {
      res.setHeader('WWW-Authenticate', 'Bearer')
      sendApiError(res, 401, SECTARY_ERROR_CODES.forbidden, 'invalid token')
      return
    }
    const view = await service.verifyToken(token)
    if (view === undefined) {
      res.setHeader('WWW-Authenticate', 'Bearer')
      sendApiError(res, 401, SECTARY_ERROR_CODES.forbidden, 'invalid token')
      return
    }
    const needed = operationScope(operationRoute.operation)
    if (!view.scopes.includes(needed) && !view.scopes.includes('write')) {
      sendApiError(res, 403, SECTARY_ERROR_CODES.forbidden, 'token lacks required scope')
      return
    }
    const body = method === 'GET' || method === 'HEAD' ? undefined : await readJsonBody(req)
    const input = buildApiInput(operationRoute.operation, operationRoute.params, url, body)
    const abort = new AbortController()
    const onClose = (): void => { if (!res.writableEnded) abort.abort() }
    req.on('aborted', onClose)
    res.on('close', onClose)
    try {
      const value = await dispatchOperation(service, operationRoute.operation, input, abort.signal)
      if (!res.writableEnded && !res.destroyed) sendApiJson(res, 200, value)
    } catch (error) {
      if (!res.writableEnded && !res.destroyed) {
        const mapped = boundaryError(error)
        sendApiError(res, mapped.httpStatus, mapped.code, mapped.message)
      }
    } finally {
      req.off('aborted', onClose)
      res.off('close', onClose)
    }
  } catch (error) {
    if (!res.writableEnded && !res.destroyed) {
      const mapped = boundaryError(error)
      sendApiError(res, mapped.httpStatus, mapped.code, mapped.message)
    }
  }
}

interface ApiRouteMatch { readonly operation: SectaryRpcOperation; readonly params: Readonly<Record<string, string>> }

function resolveApiRoute(method: string, segments: string[], url: URL): ApiRouteMatch | undefined {
  const first = segments[0]
  if (segments.length === 1 && first !== undefined && isRpcOperation(first)) {
    if (method !== 'POST' && method !== 'GET') return undefined
    if (method === 'GET' && !READ_OPERATIONS.has(first)) return undefined
    return { operation: first, params: {} }
  }
  if (segments.length === 1 && first === 'status' && method === 'GET') return { operation: 'status.get', params: {} }
  if (first === 'events' && (method === 'GET' || method === 'POST')) {
    if (segments.length === 1 || (segments.length === 2 && segments[1] === 'poll')) return { operation: 'events.poll', params: {} }
  }
  if (first === 'conversation' && segments[1] !== undefined) {
    const second = segments[1]
    if (segments.length === 2 && second === 'history' && (method === 'GET' || method === 'POST')) return { operation: 'conversation.history', params: {} }
    if (segments.length === 2 && second === 'messages' && method === 'GET') return { operation: 'conversation.history', params: {} }
    if (segments.length === 2 && (second === 'send' || second === 'messages') && method === 'POST') return { operation: 'conversation.send', params: {} }
    if (segments.length === 2 && second === 'cancel' && method === 'POST') return { operation: 'conversation.cancel', params: {} }
    if (segments.length === 2 && second === 'answerInteraction' && method === 'POST') return { operation: 'conversation.answerInteraction', params: {} }
    if (segments.length === 2 && second === 'interactions' && method === 'GET') return { operation: 'interactions.list', params: {} }
    if (segments.length === 4 && second === 'interactions' && segments[3] === 'answer' && method === 'POST' && segments[2] !== undefined) return { operation: 'conversation.answerInteraction', params: { interactionId: segments[2] } }
  }
  if (first === 'interactions' && method === 'GET' && segments.length === 1) return { operation: 'interactions.list', params: {} }
  if (first === 'interactions' && segments.length === 3 && segments[2] === 'answer' && method === 'POST' && segments[1] !== undefined) return { operation: 'conversation.answerInteraction', params: { interactionId: segments[1] } }
  if (first === 'tasks') {
    if (segments.length === 1 && method === 'GET') return { operation: 'tasks.list', params: {} }
    if (segments.length === 1 && method === 'POST') return { operation: 'tasks.dispatch', params: {} }
    if (segments.length === 2 && segments[1] === 'dispatch' && method === 'POST') return { operation: 'tasks.dispatch', params: {} }
    if (segments[1] !== undefined && segments.length === 2 && method === 'GET') return { operation: 'tasks.get', params: { id: segments[1] } }
    if (segments[1] !== undefined && segments.length === 2 && method === 'DELETE') return { operation: 'tasks.cancel', params: { id: segments[1] } }
    if (segments[1] !== undefined && segments.length === 3 && (segments[2] === 'message' || segments[2] === 'messages') && method === 'POST') return { operation: 'tasks.message', params: { id: segments[1] } }
    if (segments[1] !== undefined && segments.length === 3 && segments[2] === 'cancel' && method === 'POST') return { operation: 'tasks.cancel', params: { id: segments[1] } }
  }
  if (first === 'workspaces' && segments.length === 1 && method === 'GET') return { operation: 'workspaces.list', params: {} }
  if (first === 'schedules') {
    if (segments.length === 1 && method === 'GET') return { operation: 'schedules.list', params: {} }
    if (segments.length === 1 && method === 'POST') return { operation: 'schedules.create', params: {} }
    if (segments.length === 2 && segments[1] === 'create' && method === 'POST') return { operation: 'schedules.create', params: {} }
    if (segments[1] !== undefined && segments.length === 2 && (method === 'PATCH' || method === 'PUT')) return { operation: 'schedules.update', params: { id: segments[1] } }
    if (segments[1] !== undefined && segments.length === 2 && method === 'DELETE') return { operation: 'schedules.delete', params: { id: segments[1] } }
    if (segments[1] !== undefined && segments.length === 3 && segments[2] === 'run' && method === 'POST') return { operation: 'schedules.run', params: { id: segments[1] } }
  }
  if (first === 'soul') {
    if (segments.length === 1 && method === 'GET') return { operation: 'soul.read', params: {} }
    if (segments.length === 1 && (method === 'PUT' || method === 'POST')) return { operation: 'soul.write', params: {} }
    if (segments.length === 2 && segments[1] === 'read' && method === 'GET') return { operation: 'soul.read', params: {} }
    if (segments.length === 2 && segments[1] === 'write' && (method === 'PUT' || method === 'POST')) return { operation: 'soul.write', params: {} }
    if (segments.length === 2 && segments[1] === 'reset' && method === 'POST') return { operation: 'soul.reset', params: {} }
  }
  if (first === 'model') {
    if (segments.length === 1 && method === 'GET') return { operation: 'model.catalog', params: {} }
    if (segments.length === 1 && (method === 'POST' || method === 'PUT')) return { operation: 'model.select', params: {} }
    if (segments.length === 2 && segments[1] === 'catalog' && method === 'GET') return { operation: 'model.catalog', params: {} }
    if (segments.length === 2 && segments[1] === 'select' && (method === 'POST' || method === 'PUT')) return { operation: 'model.select', params: {} }
  }
  if (first === 'tokens') {
    if (segments.length === 1 && method === 'GET') return { operation: 'tokens.list', params: {} }
    if (segments.length === 1 && method === 'POST') return { operation: 'tokens.create', params: {} }
    if (segments.length === 2 && segments[1] === 'create' && method === 'POST') return { operation: 'tokens.create', params: {} }
    if (segments.length === 2 && segments[1] === 'revoke' && method === 'POST') return { operation: 'tokens.revoke', params: {} }
    if (segments[1] !== undefined && segments.length === 2 && method === 'DELETE') return { operation: 'tokens.revoke', params: { id: segments[1] } }
    if (segments[1] !== undefined && segments.length === 3 && segments[2] === 'revoke' && method === 'POST') return { operation: 'tokens.revoke', params: { id: segments[1] } }
  }
  void url
  return undefined
}

function queryInt(url: URL, name: string): number | undefined {
  const raw = url.searchParams.get(name)
  if (raw === null || raw.trim() === '') return undefined
  const value = Number(raw)
  if (!Number.isFinite(value) || !Number.isInteger(value)) {
    throw new SectaryError('invalid_request', `invalid request: ${name} must be an integer`, 400)
  }
  return value
}

function querySections(url: URL): string[] | undefined {
  const values = url.searchParams.getAll('sections')
  if (values.length === 0) return undefined
  return values.flatMap(value => value.split(',')).map(value => value.trim()).filter(value => value.length > 0)
}

function buildApiInput(operation: SectaryRpcOperation, params: Readonly<Record<string, string>>, url: URL, body: unknown): unknown {
  const payload = body === undefined ? {} : body
  switch (operation) {
    case 'events.poll': {
      const bodyObject = body !== undefined && typeof body === 'object' && body !== null && !Array.isArray(body) ? body as Record<string, unknown> : undefined
      if (bodyObject !== undefined && Object.keys(bodyObject).length > 0) return bodyObject
      const input: Record<string, unknown> = { ...(bodyObject ?? {}) }
      const cursor = queryInt(url, 'cursor')
      const timeoutMs = queryInt(url, 'timeoutMs') ?? queryInt(url, 'timeout')
      if (cursor !== undefined) input.cursor = cursor
      if (timeoutMs !== undefined) input.timeoutMs = timeoutMs
      const sections = querySections(url)
      if (sections !== undefined) input.sections = sections
      return input
    }
    case 'conversation.history': {
      const bodyObject = body !== undefined && typeof body === 'object' && body !== null && !Array.isArray(body) ? body as Record<string, unknown> : undefined
      if (bodyObject !== undefined && Object.keys(bodyObject).length > 0) return bodyObject
      const input: Record<string, unknown> = { ...(bodyObject ?? {}) }
      const limit = queryInt(url, 'limit')
      const before = queryInt(url, 'before')
      if (limit !== undefined) input.limit = limit
      if (before !== undefined) input.before = before
      return input
    }
    case 'conversation.answerInteraction': {
      if (params.interactionId !== undefined) {
        return { interactionId: params.interactionId, response: payload }
      }
      return payload
    }
    case 'conversation.send':
    case 'conversation.history':
      return payload
    case 'tasks.dispatch':
    case 'tasks.list':
    case 'workspaces.list':
    case 'schedules.list':
    case 'schedules.create':
    case 'schedules.update':
    case 'schedules.run':
    case 'schedules.delete':
    case 'soul.read':
    case 'soul.write':
    case 'soul.reset':
    case 'model.catalog':
    case 'model.select':
    case 'tokens.list':
    case 'tokens.create':
    case 'tokens.revoke':
    case 'conversation.cancel':
    case 'interactions.list':
    case 'status.get':
    case 'core.reset':
    default:
      break
  }
  if (Object.keys(params).length > 0) {
    const base = typeof payload === 'object' && payload !== null && !Array.isArray(payload) ? payload as Record<string, unknown> : {}
    if (operation === 'schedules.update' || operation === 'tasks.message') return { ...base, ...params }
    if (operation === 'tasks.cancel' || operation === 'schedules.run' || operation === 'schedules.delete' || operation === 'tokens.revoke' || operation === 'tasks.get') return { ...params }
  }
  return payload
}

async function readJsonBody(req: import('node:http').IncomingMessage): Promise<unknown> {
  const chunks: Buffer[] = []
  let total = 0
  for await (const chunk of req) {
    const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk as Uint8Array)
    total += buffer.length
    if (total > MAX_BODY_BYTES) throw new SectaryError('invalid_request', 'request body too large', 413)
    chunks.push(buffer)
  }
  if (total === 0) return {}
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8')) as unknown
  } catch {
    throw new SectaryError('invalid_request', 'request body is not valid JSON', 400)
  }
}

function sendApiJson(res: import('node:http').ServerResponse, status: number, value: unknown): void {
  if (res.headersSent) { res.end(); return }
  const body = JSON.stringify(value)
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'content-length': String(Buffer.byteLength(body)) })
  res.end(body)
}

function sendApiError(res: import('node:http').ServerResponse, status: number, code: string, message: string): void {
  sendApiJson(res, status, { ok: false, error: { code, message } })
}

export type { SectaryRpcRequest, SectaryRpcResponse }
