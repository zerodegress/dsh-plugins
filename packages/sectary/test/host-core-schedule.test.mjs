import assert from 'node:assert/strict'
import { test } from 'node:test'
import { SectaryService } from '../lib/host/core.js'
import { SectaryError } from '../lib/host/errors.js'
import { makeFakeContext, useFakeDshHome } from './fixtures/fake-dsh.mjs'

const CORE_ID = 'core-schedule'
const TS = '2026-12-28T01:00:00.000Z'

function scheduleEntry(overrides = {}) {
  return {
    id: 'sched-1',
    kind: 'rrule',
    title: 'Daily review',
    prompt: 'Review the task board.',
    rrule: 'DTSTART:20261228T010000Z\nRRULE:FREQ=DAILY',
    scheduledAt: '2026-12-29T01:00:00.000Z',
    target: { kind: 'session', sessionId: CORE_ID },
    involvedSessionIds: [CORE_ID],
    status: 'active',
    createdAt: '2026-12-27T00:00:00.000Z',
    updatedAt: TS,
    ...overrides,
  }
}

async function setup(t, options = {}) {
  await useFakeDshHome(t)
  const harness = makeFakeContext({ coreSessionId: CORE_ID, ...options })
  const service = new SectaryService(harness.ctx)
  t.after(async () => { await service.stop() })
  await service.start()
  return { service, ...harness }
}

function expectSectaryError(code, status) {
  return error => {
    assert.ok(error instanceof SectaryError, `expected SectaryError, got ${error}`)
    assert.equal(error.code, code)
    assert.equal(error.httpStatus, status)
    return true
  }
}

test('listSchedules filters to schedules involving the internal core session and maps views', async t => {
  const entries = [
    scheduleEntry({ id: 'sched-session', involvedSessionIds: [] }),
    scheduleEntry({
      id: 'sched-once',
      target: { kind: 'new_once', sessionId: CORE_ID, create: {} },
      involvedSessionIds: [],
      createdAt: undefined,
      status: 'paused',
      executionActive: true,
      deliveryFloorEndsAt: TS,
      lastDelivery: { scheduledAt: TS, deliveredAt: TS, messageId: 'm1', targetSessionId: CORE_ID },
    }),
    scheduleEntry({
      id: 'sched-new-involved',
      target: { kind: 'new', create: {} },
      involvedSessionIds: [CORE_ID],
    }),
    scheduleEntry({
      id: 'sched-other',
      target: { kind: 'session', sessionId: 'other-session' },
      involvedSessionIds: ['other-session'],
    }),
    scheduleEntry({
      id: 'sched-unrelated-new',
      target: { kind: 'new', create: {} },
      involvedSessionIds: [],
    }),
  ]
  const { service, calls } = await setup(t, { scheduleCatalog: entries })
  const views = await service.listSchedules()
  assert.equal(calls.scheduleCatalog, 1)
  assert.deepEqual(views.map(view => view.id), ['sched-session', 'sched-once', 'sched-new-involved'])
  const [sessionView, onceView, newView] = views
  assert.deepEqual(sessionView, {
    id: 'sched-session',
    title: 'Daily review',
    prompt: 'Review the task board.',
    status: 'active',
    targetSessionId: CORE_ID,
    involved: true,
    nextAt: '2026-12-29T01:00:00.000Z',
    createdAt: '2026-12-27T00:00:00.000Z',
    updatedAt: TS,
    timing: { kind: 'rrule', rrule: 'DTSTART:20261228T010000Z\nRRULE:FREQ=DAILY' },
  })
  assert.equal(onceView.targetSessionId, CORE_ID)
  assert.equal(onceView.status, 'paused')
  assert.equal(onceView.involved, true)
  assert.equal(onceView.createdAt, undefined)
  assert.equal('executionActive' in onceView.timing, false)
  assert.equal('deliveryFloorEndsAt' in onceView.timing, false)
  assert.equal('lastDelivery' in onceView.timing, false)
  assert.equal(newView.targetSessionId, undefined)
  assert.equal(newView.involved, true)
})

test('listSchedules reports schedule service outages', async t => {
  const { service } = await setup(t, { scheduleCatalogError: new Error('schedule down') })
  await assert.rejects(service.listSchedules(), expectSectaryError('unavailable', 503))
})

test('createSchedule wraps DSH schedule creation for the core session', async t => {
  const created = scheduleEntry({ id: 'sched-created', title: 'Daily', prompt: 'Review' })
  const { service, calls } = await setup(t, {
    scheduleCreateHandler: () => created,
  })
  const view = await service.createSchedule({
    title: '  Daily  ',
    prompt: '  Review  ',
    rrule: 'DTSTART:20261228T010000Z\nRRULE:FREQ=DAILY',
  })
  assert.deepEqual(calls.scheduleCreate, [{
    input: {
      title: 'Daily',
      prompt: 'Review',
      timing: { kind: 'rrule', rrule: 'DTSTART:20261228T010000Z\nRRULE:FREQ=DAILY' },
      target: { kind: 'session', sessionId: CORE_ID },
    },
    callerId: CORE_ID,
  }])
  assert.equal(view.id, 'sched-created')
  assert.equal(view.title, 'Daily')
  assert.equal(view.targetSessionId, CORE_ID)
  assert.equal(view.involved, true)

  await assert.rejects(service.createSchedule({ title: 'Daily', prompt: 'Review', rrule: '' }), expectSectaryError('invalid_request', 400))
  assert.equal(calls.scheduleCreate.length, 1)
})

test('schedule wrapper maps schedule validation and availability failures', async t => {
  {
    const { service } = await setup(t, {
      scheduleCreateHandler: () => {
        const error = new Error('rule must not be empty')
        error.name = 'ScheduleInputError'
        error.code = 'empty_rrule'
        throw error
      },
    })
    await assert.rejects(service.createSchedule({ title: 'Daily', prompt: 'Review', rrule: 'RRULE:FREQ=DAILY' }), error => {
      assert.ok(error instanceof SectaryError)
      assert.equal(error.code, 'schedule_empty_rrule')
      assert.equal(error.httpStatus, 400)
      return true
    })
  }
  {
    const { service } = await setup(t, {
      scheduleCreateHandler: () => { throw new Error('unexpected backend failure') },
    })
    await assert.rejects(service.createSchedule({ title: 'Daily', prompt: 'Review', rrule: 'RRULE:FREQ=DAILY' }), expectSectaryError('unavailable', 503))
  }
  {
    const harness = makeFakeContext({ createError: new Error('no core') })
    const service = new SectaryService(harness.ctx)
    t.after(async () => { await service.stop() })
    await service.start()
    await assert.rejects(service.createSchedule({ title: 'Daily', prompt: 'Review', rrule: 'RRULE:FREQ=DAILY' }), error => {
      assert.ok(error instanceof SectaryError)
      assert.equal(error.code, 'unavailable')
      assert.equal(error.httpStatus, 503)
      assert.deepEqual(error.details, { resource: 'core' })
      return true
    })
    assert.deepEqual(await service.listSchedules(), [])
  }
})

test('updateSchedule only edits involved schedules and maps conflict results', async t => {
  {
    const entry = scheduleEntry({ id: 'sched-update' })
    const updated = scheduleEntry({ id: 'sched-update', title: 'Renamed', status: 'paused', updatedAt: '2026-12-28T02:00:00.000Z' })
    const { service, calls } = await setup(t, {
      scheduleCatalog: [entry],
      scheduleEditHandler: () => updated,
    })
    const view = await service.updateSchedule({
      id: 'sched-update',
      title: '  Renamed  ',
      active: false,
      expectedUpdatedAt: TS,
    })
    assert.deepEqual(calls.scheduleEdit, [{
      input: {
        id: 'sched-update',
        action: 'update',
        patch: { title: 'Renamed', active: false },
        expectedUpdatedAt: TS,
      },
      callerId: CORE_ID,
    }])
    assert.equal(view.title, 'Renamed')
    assert.equal(view.status, 'paused')
    await service.updateSchedule({ id: 'sched-update', prompt: 'Next prompt', rrule: 'RRULE:FREQ=WEEKLY', expectedUpdatedAt: null })
    assert.deepEqual(calls.scheduleEdit.at(-1).input, {
      id: 'sched-update',
      action: 'update',
      patch: { prompt: 'Next prompt', timing: { kind: 'rrule', rrule: 'RRULE:FREQ=WEEKLY' } },
      expectedUpdatedAt: null,
    })
    await assert.rejects(service.updateSchedule({ id: 'sched-update' }), expectSectaryError('invalid_request', 400))
  }
  {
    const { service, calls } = await setup(t, {
      scheduleCatalog: [scheduleEntry({ id: 'sched-other', target: { kind: 'session', sessionId: 'other' }, involvedSessionIds: ['other'] })],
    })
    await assert.rejects(service.updateSchedule({ id: 'sched-other', title: 'Nope' }), expectSectaryError('schedule_not_found', 404))
    await assert.rejects(service.updateSchedule({ id: 'sched-missing', title: 'Nope' }), expectSectaryError('schedule_not_found', 404))
    assert.equal(calls.scheduleEdit.length, 0)
  }
  {
    const entry = scheduleEntry({ id: 'sched-conflict' })
    const { service } = await setup(t, {
      scheduleCatalog: [entry],
      scheduleEditHandler: () => ({ id: entry.id, code: 'schedule_conflict' }),
    })
    await assert.rejects(service.updateSchedule({ id: entry.id, title: 'Nope' }), expectSectaryError('schedule_conflict', 409))
  }
  {
    const entry = scheduleEntry({ id: 'sched-gone' })
    const { service } = await setup(t, {
      scheduleCatalog: [entry],
      scheduleEditHandler: () => ({ id: entry.id, code: 'schedule_not_found' }),
    })
    await assert.rejects(service.updateSchedule({ id: entry.id, title: 'Nope' }), expectSectaryError('schedule_not_found', 404))
  }
  {
    const entry = scheduleEntry({ id: 'sched-catalog-error' })
    const harness = makeFakeContext({ coreSessionId: CORE_ID, scheduleCatalog: [entry] })
    const service = new SectaryService(harness.ctx)
    t.after(async () => { await service.stop() })
    await service.start()
    harness.ctx.schedule.catalog = async () => { throw new Error('catalog failed') }
    await assert.rejects(service.updateSchedule({ id: entry.id, title: 'Nope' }), expectSectaryError('unavailable', 503))
  }
})

test('runSchedule maps queued, missing, pending and unavailable outcomes', async t => {
  const entry = scheduleEntry({ id: 'sched-run' })
  {
    const { service, calls } = await setup(t, { scheduleCatalog: [entry], scheduleRunHandler: () => entry })
    assert.deepEqual(await service.runSchedule(entry.id), { queued: true })
    assert.deepEqual(calls.scheduleRun, [{ input: { id: entry.id } }])
  }
  {
    const { service, calls } = await setup(t, { scheduleCatalog: [entry], scheduleRunHandler: () => ({ id: entry.id, code: 'schedule_not_found' }) })
    await assert.rejects(service.runSchedule(entry.id), expectSectaryError('schedule_not_found', 404))
    assert.equal(calls.scheduleRun.length, 1)
  }
  {
    const { service } = await setup(t, { scheduleCatalog: [entry], scheduleRunHandler: () => ({ id: entry.id, code: 'schedule_execution_pending' }) })
    await assert.rejects(service.runSchedule(entry.id), expectSectaryError('schedule_execution_pending', 409))
  }
  {
    const { service, calls } = await setup(t, { scheduleCatalog: [entry], scheduleRunHandler: () => { throw new Error('run failed') } })
    await assert.rejects(service.runSchedule(entry.id), expectSectaryError('unavailable', 503))
  }
  {
    const { service, calls } = await setup(t, { scheduleCatalog: [] })
    await assert.rejects(service.runSchedule('sched-missing'), expectSectaryError('schedule_not_found', 404))
    assert.equal(calls.scheduleRun.length, 0)
    await assert.rejects(service.runSchedule(''), expectSectaryError('invalid_request', 400))
  }
})

test('deleteSchedule maps deleted, conflict, missing and unexpected outcomes', async t => {
  const entry = scheduleEntry({ id: 'sched-delete' })
  {
    const { service, calls } = await setup(t, { scheduleCatalog: [entry], scheduleEditHandler: () => ({ deleted: true }) })
    assert.deepEqual(await service.deleteSchedule(entry.id), { deleted: true })
    assert.deepEqual(calls.scheduleEdit, [{
      input: { id: entry.id, action: 'delete' },
      callerId: CORE_ID,
    }])
  }
  {
    const { service } = await setup(t, { scheduleCatalog: [entry], scheduleEditHandler: () => ({ id: entry.id, code: 'schedule_not_found' }) })
    await assert.rejects(service.deleteSchedule(entry.id), expectSectaryError('schedule_not_found', 404))
  }
  {
    const { service } = await setup(t, { scheduleCatalog: [entry], scheduleEditHandler: () => ({ id: entry.id, code: 'schedule_conflict' }) })
    await assert.rejects(service.deleteSchedule(entry.id), expectSectaryError('schedule_conflict', 409))
  }
  {
    const { service } = await setup(t, { scheduleCatalog: [entry], scheduleEditHandler: () => ({ deleted: false }) })
    await assert.rejects(service.deleteSchedule(entry.id), expectSectaryError('schedule_not_found', 404))
  }
  {
    const { service } = await setup(t, { scheduleCatalog: [entry], scheduleEditHandler: () => ({ deleted: true, extra: true }) })
    assert.deepEqual(await service.deleteSchedule(entry.id), { deleted: true })
  }
  {
    const { service, calls } = await setup(t, { scheduleCatalog: [] })
    await assert.rejects(service.deleteSchedule('sched-missing'), expectSectaryError('schedule_not_found', 404))
    assert.equal(calls.scheduleEdit.length, 0)
  }
})
