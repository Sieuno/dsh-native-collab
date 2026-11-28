import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import { runInNewContext } from 'node:vm'
import { gunzipSync } from 'node:zlib'
import {
  patchClient, PREVIEW_CLIENT_PACKAGE, UPSTREAM_CLIENT_SHA256,
} from '../compat/subagent-model-preview/patch-client.mjs'

const remoteFactory = 'function modelRemote() { return { package: "model-preview-contract-fixture", descriptors: [] }; }'
const upstreamPackage = '@deepseek-ai/dsh-client-ui-model-selection'
const npmTarball = `https://registry.npmjs.org/${upstreamPackage}/-/dsh-client-ui-model-selection-0.2.2-rc.5.tgz`
const directFixture = process.env.DSH_MODEL_PREVIEW_CLIENT_ORIGINAL
const testNpm = process.env.DSH_MODEL_PREVIEW_TEST_NPM === '1'
const fixtureAvailable = directFixture || testNpm
const skipWithoutFixture = fixtureAvailable ? false
  : 'Set DSH_MODEL_PREVIEW_CLIENT_ORIGINAL to the npm lib/client.js, or DSH_MODEL_PREVIEW_TEST_NPM=1 to read the pinned npm artifact.'

let published
function originalArtifact() {
  published ??= (async () => {
    if (directFixture) return readFile(directFixture)
    const response = await fetch(npmTarball, { signal: AbortSignal.timeout(20_000) })
    assert.ok(response.ok, `npm artifact HTTP ${response.status}`)
    const tar = gunzipSync(Buffer.from(await response.arrayBuffer()))
    for (let offset = 0; offset + 512 <= tar.length;) {
      const path = tar.toString('utf8', offset, offset + 100).split('\0')[0]
      const size = Number.parseInt(tar.toString('ascii', offset + 124, offset + 136).split('\0')[0], 8)
      if (!path) break
      assert.ok(Number.isFinite(size) && offset + 512 + size <= tar.length, `Invalid tar entry: ${path}`)
      if (path === 'package/lib/client.js') return tar.subarray(offset + 512, offset + 512 + size)
      offset += 512 + Math.ceil(size / 512) * 512
    }
    throw new Error('npm tarball does not contain package/lib/client.js')
  })()
  return published
}

const primarySelection = { provider: 'p', model: 'old', reasoningEffort: 'low' }
const nextSelection = { provider: 'p', model: 'new', reasoningEffort: 'high' }
const childRequest = { childSessionId: 'child', ...nextSelection }

function snapshot(initial) {
  let value = initial
  const listeners = new Set()
  return {
    getSnapshot: () => value,
    set(next) { value = next; for (const listener of listeners) listener() },
    update(fn) { const draft = { ...value }; fn(draft); this.set(draft) },
    subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn) },
  }
}

function clientFixture(code, { mountFailure = false, grantFailure = false, childResult, readResult } = {}) {
  const registrations = [], calls = [], mount = [], notices = [], styles = [], sessionDisposers = []
  const namespaces = new Map(), bindings = new Map(), handlers = new Map()
  let mounted
  const remote = {
    $on() {},
    async $mount(contribution) {
      mount.push(contribution)
      if (mountFailure) throw new Error('could not mount')
      mounted = {
        selectModel: async (request, signal) => {
          calls.push({ kind: 'child', request, signal })
          return typeof childResult === 'function' ? childResult(request, signal) : childResult ?? {
            ok: true, value: { selected: nextSelection, asOfSeq: 4 },
          }
        },
        readModel: async (request, signal) => {
          calls.push({ kind: 'read', request, signal })
          return typeof readResult === 'function' ? readResult(request, signal) : readResult ?? {
            ok: true, value: { selection: null, asOfSeq: 1 },
          }
        },
      }
      return async () => { mounted = undefined; mount.push('unmounted') }
    },
    session: {
      modelCatalog: async () => {
        calls.push({ kind: 'catalog' })
        return { ok: true, value: {
          default: primarySelection, failures: [],
          groups: [{ id: 'p', name: 'Provider', models: [{ id: 'old', name: 'Old' }, {
            id: 'new', name: 'New', reasoning: { defaultEffort: 'high', efforts: [{ id: 'high', name: 'High' }] },
          }] }],
        } }
      },
      selectModel: async request => {
        calls.push({ kind: 'ordinary', request })
        return { ok: true, value: { selected: nextSelection } }
      },
    },
  }
  const scope = { effect: callback => { sessionDisposers.push(callback()) } }
  const modelSlot = 'conversation.input.model'
  const scopedRemote = grants => new Proxy(remote, {
    get(target, key) {
      if (key !== 'subagentModelPreview') return Reflect.get(target, key)
      if (!grants.includes('remote.subagentModelPreview')) {
        throw new Error('cannot get property "remote.subagentModelPreview" without inject')
      }
      return mounted
    },
  })
  const ctx = {
    remote: scopedRemote([]),
    sessions: {
      binding: id => bindings.get(id),
      scope: id => bindings.has(id) ? scope : undefined,
      subagentAddress: id => bindings.get(id)?.address,
    },
    locale: { register() {}, bind: () => key => key, resolveText: text => text },
    slots: {
      inject(name, callback) { assert.equal(name, modelSlot); callback() },
      register(spec, component) { registrations.push({ kind: 'seat', spec, component }) },
    },
    on(name, callback) { handlers.set(name, callback) },
    get: name => namespaces.get(name),
    effect: callback => callback(),
    inject(grants, callback) {
      const childGrant = grants.includes('remote.subagentModelPreview')
      const effects = []
      if (childGrant) {
        assert.ok(mounted, 'mount before granting namespace access')
        mount.push('granted')
      }
      const ready = childGrant && grantFailure ? Promise.reject(new Error('could not grant namespace'))
        : Promise.resolve(callback({ ...ctx, remote: scopedRemote(grants), effect(effect) { effects.push(effect()) } }))
      return Object.assign(ready, { async dispose() {
        for (const off of effects.reverse()) await off?.()
        if (childGrant) mount.push('revoked')
      } })
    },
    plugin: Service => new Service(ctx),
  }
  namespaces.set('commandUi', { register: spec => registrations.push({ kind: 'command', spec }) })

  const document = Object.assign(new EventTarget(), {
    visibilityState: 'visible',
    querySelector: () => null,
    createElement: () => ({ dataset: {} }),
    head: { appendChild(style) { styles.push(style) } },
  })
  const intervals = new Map()
  let registration
  const window = Object.assign(new EventTarget(), { __ModuleLoader__: { load(record) { registration = record } } })
  const externalModules = {
    '@deepseek-ai/dsh-client-ui-primitives': {},
    '@deepseek-ai/cordis': { Service: class { constructor(ctx, name) { this.ctx = ctx; ctx[name] = this } } },
    '@deepseek-ai/dsh-client-store': { createSnapshotStore: snapshot },
    'react/jsx-runtime': {}, react: {}, 'react-dom': {},
  }
  runInNewContext(code, { document, window, AbortController, AbortSignal, queueMicrotask,
    setInterval(callback, ms) { const id = Symbol(); intervals.set(id, { callback, ms }); return id },
    clearInterval: id => intervals.delete(id),
    console: { warn: (...args) => notices.push(args) },
  })
  assert.equal(registration.id, PREVIEW_CLIENT_PACKAGE)
  assert.equal(styles.length, 0, 'registering a factory is lazy')
  const plugin = registration.factory(name => {
    assert.ok(Object.hasOwn(externalModules, name), `unaccounted bundle external: ${name}`)
    return externalModules[name]
  })
  function add(id, mode, projected = { next: null }, phase = 'open') {
    const address = mode ? { childSessionId: id, parentSessionId: 'main', mode } : undefined
    const projection = snapshot(projected)
    const live = snapshot({ openState: phase, blank: false, subagent: address ? { address } : null })
    let watermark
    function publish(next, seq) { watermark = seq; projection.set(next) }
    bindings.set(id, {
      sessionId: id, address, session: { ...live, projections: {
        seqOf: name => { assert.equal(name, 'modelSelection'); return watermark },
        faceOf: name => { assert.equal(name, 'modelSelection'); return projection },
      } },
    })
    return { live, projection, publish, address }
  }
  return { plugin, ctx, registrations, calls, mount, notices, styles, add, sessionDisposers,
    reset: () => handlers.get('connection/reset')(),
    poll() { for (const { callback } of [...intervals.values()]) callback() },
    pollingIntervals: () => [...intervals.values()].map(({ ms }) => ms),
    visible(value) {
      document.visibilityState = value ? 'visible' : 'hidden'
      document.dispatchEvent(new Event('visibilitychange'))
    },
    focus: () => window.dispatchEvent(new Event('focus')),
  }
}

// The always-on check prevents silently applying the patch to a Desktop-specific or updated build.
test('fails closed for any unrecognized selector bytes before embedding external code', () => {
  assert.throws(() => patchClient('another host build', remoteFactory), {
    message: new RegExp(`Unsupported selector artifact SHA-256.*${UPSTREAM_CLIENT_SHA256}`, 's'),
  })
  assert.throws(() => patchClient(null, remoteFactory), TypeError)
})

test('patches the exact published lazy factory, preserving the existing model selector and style text', { skip: skipWithoutFixture }, async () => {
  const source = await originalArtifact()
  const output = patchClient(source, remoteFactory)
  assert.equal(patchClient(source.toString('utf8'), remoteFactory), output)
  assert.doesNotMatch(output, /sourceMappingURL=/)
  assert.throws(() => patchClient(Buffer.concat([source, Buffer.from('\n')]), remoteFactory), /Unsupported selector artifact/)
  assert.throws(() => patchClient(source, 'const wrong = () => null'), /function modelRemote/)
  assert.throws(() => patchClient(source, 'function modelRemote(){ return ::: }'), /Unexpected token/)
  const fixture = clientFixture(output)
  assert.deepEqual(fixture.styles.map(style => [style.dataset.plugin, style.dataset.pluginCss]), [
    [PREVIEW_CLIENT_PACKAGE, `${PREVIEW_CLIENT_PACKAGE}/ModelSelect.module.css`],
  ])
  const upstreamCss = source.toString('utf8').match(/const css=`([\s\S]+?)`;const tagId=/)?.[1]
  assert.ok(upstreamCss?.length > 1000)
  assert.equal(fixture.styles[0].textContent, upstreamCss)
})

test('stock composer and /model route only eligible children through the preview Remote', { skip: skipWithoutFixture }, async () => {
  const fixture = clientFixture(patchClient(await originalArtifact(), remoteFactory))
  fixture.add('main')
  const child = fixture.add('child', 'unknown', { next: null }, 'opening')
  fixture.add('one-shot', 'one-shot')
  fixture.add('external', 'external')
  const unload = await fixture.plugin.apply(fixture.ctx)
  assert.equal(fixture.mount[0].package, 'model-preview-contract-fixture')
  assert.deepEqual(fixture.registrations.map(entry => entry.kind), ['command', 'seat'])
  const [{ spec: command }, { spec: seat, component }] = fixture.registrations
  assert.equal(component.name, 'ModelSelect')
  assert.equal(seat.name, 'conversation.input.model')
  assert.equal(command.name, 'model')
  const model = id => command.available({ sessionId: id })
  assert.equal(model('main'), true)
  assert.equal(model('one-shot'), false)
  assert.equal(model('external'), false)
  assert.equal(model('child'), false)
  await assert.rejects(command.ui.options({ sessionId: 'child' }), /unavailable/)
  const childSeat = seat.inject('child')
  let changes = 0
  const unsubscribe = childSeat.available.subscribe(() => changes++)
  assert.equal(childSeat.available.getSnapshot(), false)
  child.live.set({ openState: 'open', subagent: { address: { ...child.address, mode: 'continuable' } } })
  unsubscribe()
  assert.equal(changes, 1)
  assert.equal(childSeat.available.getSnapshot(), true)
  assert.equal(model('child'), true)
  assert.equal((await command.ui.options({ sessionId: 'child' })).length, 2)
  const childDirectory = fixture.ctx.modelDirectories.directoryFor('child')
  assert.equal(childDirectory.store.getSnapshot().current, null, 'do not display the deployment default for an unobserved child route')
  assert.equal(childDirectory.store.getSnapshot().status, 'ready')
  await command.ui.onSelect({ id: 'p/new' }, { sessionId: 'child' })
  assert.deepEqual({ ...fixture.calls.find(call => call.kind === 'child').request }, childRequest)
  assert.deepEqual(childDirectory.store.getSnapshot().current, nextSelection, 'authoritative select applies even with no native frame')
  assert.deepEqual(child.projection.getSnapshot(), { next: null }, 'the app does not fabricate a native projection')
  child.publish({ next: primarySelection }, 3)
  assert.deepEqual(childDirectory.store.getSnapshot().current, nextSelection, 'an older native frame cannot overwrite the accepted value')
  assert.deepEqual({ ...fixture.calls.find(call => call.kind === 'read').request }, { childSessionId: 'child' })
  assert.ok(fixture.calls.find(call => call.kind === 'read').signal instanceof AbortSignal)
  await childSeat.select({ provider: 'p', model: 'old' })
  assert.deepEqual({ ...fixture.calls.filter(call => call.kind === 'child').at(-1).request },
    { childSessionId: 'child', provider: 'p', model: 'old' })

  const mainSeat = seat.inject('main')
  await fixture.ctx.modelDirectories.directoryFor('main').load()
  assert.deepEqual(mainSeat.directory.getSnapshot().current, primarySelection)
  await mainSeat.select(nextSelection)
  assert.deepEqual({ ...fixture.calls.find(call => call.kind === 'ordinary').request }, { sessionId: 'main', ...nextSelection })
  assert.equal(fixture.calls.filter(call => call.kind === 'catalog').length, 1, 'both surfaces use one native catalog')
  assert.equal(await seat.inject('one-shot').select(nextSelection), undefined)
  await unload()
  assert.deepEqual(fixture.mount.slice(1), ['granted', 'revoked', 'unmounted'])
  assert.equal(model('child'), false)
  assert.equal(model('main'), true)
  for (const dispose of fixture.sessionDisposers) dispose()
})

const tick = () => new Promise(resolve => setImmediate(resolve))
const readReply = (selection, asOfSeq) => ({ ok: true, value: { selection, asOfSeq } })
const selectReply = (selected, asOfSeq) => ({ ok: true, value: { selected, asOfSeq } })

test('coalesces child reads, refetches after native invalidation, and orders only Host cursors', { skip: skipWithoutFixture }, async () => {
  const initialRead = Promise.withResolvers(), refresh = Promise.withResolvers(), afterFrame = Promise.withResolvers()
  const firstSwitch = Promise.withResolvers(), latestSwitch = Promise.withResolvers()
  const thirdSelection = { provider: 'p', model: 'third' }
  const reads = [initialRead.promise, refresh.promise, afterFrame.promise, readReply(thirdSelection, 23)]
  const switches = [firstSwitch.promise, latestSwitch.promise]
  const fixture = clientFixture(patchClient(await originalArtifact(), remoteFactory), {
    readResult: () => reads.shift(),
    childResult: () => switches.shift(),
  })
  const child = fixture.add('child', 'continuable')
  await fixture.plugin.apply(fixture.ctx)
  const [{ spec: slash }, { spec: seat }] = fixture.registrations
  const selector = seat.inject('child')
  await tick()
  const readCount = () => fixture.calls.filter(call => call.kind === 'read').length
  assert.equal(readCount(), 1, 'opening the child reads before picker activation')
  initialRead.resolve(readReply(primarySelection, 3))
  await tick()
  assert.equal(selector.directory.getSnapshot().current, primarySelection, 'the cold descriptor establishes the route')

  const options = slash.ui.options({ sessionId: 'child' })
  const sameRead = fixture.ctx.modelDirectories.directoryFor('child').load()
  await tick()
  assert.equal(readCount(), 2, 'both surfaces coalesce in-flight reads')
  child.publish({ next: thirdSelection }, 20)
  child.publish({ next: thirdSelection }, 21)
  assert.equal(readCount(), 2, 'projection changes do not race an in-flight read')
  refresh.resolve(readReply(primarySelection, 8))
  await tick()
  assert.equal(readCount(), 3, 'coalesce invalidations to one follow-up at the new cut')
  assert.equal(selector.directory.getSnapshot().current, primarySelection, 'the projection is not a second authority')
  afterFrame.resolve(readReply(thirdSelection, 10))
  await Promise.all([options, sameRead])
  assert.equal(selector.directory.getSnapshot().current, thirdSelection)

  const earlier = selector.select(primarySelection)
  const latest = selector.select(nextSelection)
  assert.equal(selector.directory.getSnapshot().pending, nextSelection)
  latestSwitch.resolve(selectReply(nextSelection, 22))
  await latest
  firstSwitch.resolve(selectReply(primarySelection, 21))
  await earlier
  assert.equal(selector.directory.getSnapshot().pending, null)
  assert.equal(selector.directory.getSnapshot().current, nextSelection, 'a late earlier select completion cannot reverse a newer request')
  child.publish({ next: primarySelection }, 30)
  assert.equal(selector.directory.getSnapshot().current, nextSelection, 'even a higher projection cursor does not overwrite a receipt')
  await tick()
  assert.equal(selector.directory.getSnapshot().current, thirdSelection, 'a newer Host state wins after the projection invalidation')
  assert.equal(selector.directory.getSnapshot().routable, false, 'the original unavailable-model state survives')
})

test('cold writes echo through synthetic projection cursors and refresh other visible windows', { skip: skipWithoutFixture }, async () => {
  const code = patchClient(await originalArtifact(), remoteFactory)
  let stored = primarySelection, seq = 4
  const dependencies = {
    readResult: () => readReply(stored, seq),
    childResult: ({ model }) => {
      stored = model === 'new' ? nextSelection : primarySelection
      return selectReply(stored, ++seq)
    },
  }
  const first = clientFixture(code, dependencies)
  const second = clientFixture(code, dependencies)
  first.add('child', 'continuable').publish({ next: primarySelection }, 5)
  second.add('child', 'continuable').publish({ next: primarySelection }, 7)
  second.add('main')
  second.add('one-shot', 'one-shot')
  const unloadFirst = await first.plugin.apply(first.ctx)
  const unloadSecond = await second.plugin.apply(second.ctx)
  const selector = fixture => fixture.registrations[1].spec.inject('child')
  const a = selector(first), b = selector(second)
  const current = seat => seat.directory.getSnapshot().current
  a.available.subscribe(() => {})
  const unsubscribeB = b.available.subscribe(() => {})
  second.registrations[1].spec.inject('main').available.subscribe(() => {})
  second.registrations[1].spec.inject('one-shot').available.subscribe(() => {})
  await tick()
  assert.deepEqual(second.pollingIntervals(), [10_000], 'only the mounted continuable child gets a visible-window timer')
  assert.equal(current(a), primarySelection)
  assert.equal(current(b), primarySelection)

  await a.select(nextSelection)
  assert.equal(current(a), nextSelection, 'the physical receipt wins immediately at an equal synthetic cursor')
  assert.equal(current(b), primarySelection, 'the other window has not received a native frame or refreshed yet')
  const readCount = () => second.calls.filter(call => call.kind === 'read').length
  const before = readCount()
  second.poll()
  second.poll()
  second.focus()
  await tick()
  assert.equal(readCount(), before + 1, 'timer and focus coalesce')
  assert.equal(current(b), nextSelection, 'polling re-reads the saved route even under a higher synthetic cursor')

  second.visible(false)
  assert.deepEqual(second.pollingIntervals(), [])
  const beforeHidden = readCount()
  await a.select(primarySelection)
  second.poll()
  second.focus()
  await tick()
  assert.equal(readCount(), beforeHidden, 'the hidden tab no longer refreshes periodically or on focus')
  second.visible(true)
  await tick()
  assert.equal(current(b), primarySelection, 'on becoming visible refresh immediately')
  assert.equal(readCount(), beforeHidden + 1)
  unsubscribeB()
  assert.deepEqual(second.pollingIntervals(), [], 'removing the last eligible composer cancels its timer')
  await unloadFirst()
  assert.deepEqual(first.pollingIntervals(), [], 'revoking the preview transport cancels the running timer')
  assert.equal(a.available.getSnapshot(), false)
  await unloadSecond()
  for (const fixture of [first, second]) for (const dispose of fixture.sessionDisposers) dispose()
})

test('drops old connection callbacks and aborts a cold read on reset and scope disposal', { skip: skipWithoutFixture }, async () => {
  const stale = Promise.withResolvers(), reconnected = Promise.withResolvers(), closing = Promise.withResolvers()
  const switches = Promise.withResolvers()
  const reads = [stale.promise, reconnected.promise, closing.promise]
  const fixture = clientFixture(patchClient(await originalArtifact(), remoteFactory), {
    readResult: () => reads.shift(), childResult: () => switches.promise,
  })
  const child = fixture.add('child', 'continuable')
  child.publish({ next: nextSelection }, 30)
  await fixture.plugin.apply(fixture.ctx)
  const [, { spec: seat }] = fixture.registrations
  const selector = seat.inject('child')
  await tick()
  const staleCall = fixture.calls.find(call => call.kind === 'read')
  const oldSwitch = selector.select(nextSelection)
  child.publish(undefined, undefined)
  fixture.reset()
  assert.equal(staleCall.signal.aborted, true)
  await tick()
  assert.equal(fixture.calls.filter(call => call.kind === 'read').length, 2, 'reconnect performs a new read')
  reconnected.resolve(readReply(primarySelection, 2))
  stale.resolve(readReply(nextSelection, 100))
  switches.resolve(selectReply(nextSelection, 101))
  await oldSwitch
  await tick()
  assert.equal(selector.directory.getSnapshot().current, primarySelection, 'a past Host generation cannot overwrite the new route')

  const operation = fixture.ctx.modelDirectories.directoryFor('child').load()
  await tick()
  const pendingRead = fixture.calls.filter(call => call.kind === 'read').at(-1)
  assert.equal(pendingRead.signal.aborted, false)
  for (const dispose of fixture.sessionDisposers) dispose()
  assert.equal(pendingRead.signal.aborted, true)
  closing.resolve(readReply(nextSelection, 15))
  await operation
  assert.equal(selector.directory.getSnapshot().current, primarySelection, 'a closed scope receives no late callback')
})

test('cold read failure is visible before the first result and preserves the last confirmed selection', { skip: skipWithoutFixture }, async () => {
  let reads = 0
  const fixture = clientFixture(patchClient(await originalArtifact(), remoteFactory), {
    readResult: () => {
      ++reads
      if (reads === 1) return { ok: false, error: { code: 'gateway/internal', message: 'disconnected' } }
      if (reads === 3) throw new Error('temporary disconnect')
      return reads === 2 ? readReply(primarySelection, -1) : readReply(nextSelection, 2)
    },
  })
  fixture.add('child', 'continuable')
  await fixture.plugin.apply(fixture.ctx)
  const [, { spec: seat }] = fixture.registrations
  const selector = seat.inject('child')
  await tick()
  assert.equal(selector.directory.getSnapshot().current, null)
  assert.equal(selector.directory.getSnapshot().status, 'error')
  assert.equal(selector.directory.getSnapshot().error, 'gateway/internal: disconnected')
  const directory = fixture.ctx.modelDirectories.directoryFor('child')
  await directory.load()
  assert.equal(selector.directory.getSnapshot().current, primarySelection, 'retry accepts the native empty-log cursor')
  assert.equal(selector.directory.getSnapshot().error, null)
  await directory.load()
  assert.equal(selector.directory.getSnapshot().current, primarySelection, 'do not replace a known selection with a failed read')
  await directory.load()
  assert.equal(reads, 4)
  assert.equal(selector.directory.getSnapshot().current, nextSelection)
})

test('preserves ordinary selection if preview namespace mount fails; surfaces child Host failures', { skip: skipWithoutFixture }, async () => {
  const code = patchClient(await originalArtifact(), remoteFactory)
  for (const failure of [{ mountFailure: true }, { grantFailure: true }]) {
    const unavailable = clientFixture(code, failure)
    unavailable.add('main')
    unavailable.add('child', 'continuable')
    assert.equal(await unavailable.plugin.apply(unavailable.ctx), undefined)
    assert.equal(unavailable.notices.length, 1)
    if (failure.grantFailure) assert.deepEqual(unavailable.mount.slice(1), ['granted', 'revoked', 'unmounted'])
    const [, { spec: fallbackSeat }] = unavailable.registrations
    assert.equal(fallbackSeat.inject('main').available.getSnapshot(), true)
    assert.equal(fallbackSeat.inject('child').available.getSnapshot(), false)
    await fallbackSeat.inject('main').select(nextSelection)
    assert.equal(unavailable.calls.filter(call => call.kind === 'ordinary').length, 1)
    assert.equal(unavailable.calls.filter(call => call.kind === 'child').length, 0)
  }

  const errorResult = { ok: false, error: { code: 'session/writer-held', message: 'existing writer', details: {} } }
  const rejected = clientFixture(code, { childResult: errorResult })
  rejected.add('child', 'continuable')
  await rejected.plugin.apply(rejected.ctx)
  const [, { spec: seat }] = rejected.registrations
  assert.equal(await seat.inject('child').select(nextSelection), errorResult)
  assert.equal(seat.inject('child').directory.getSnapshot().error, 'session/writer-held: existing writer')
})
