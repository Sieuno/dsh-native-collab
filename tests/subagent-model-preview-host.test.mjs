import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { registerHooks, createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { Context } from '@deepseek-ai/cordis'
import LlmRuntime, { LlmAdapter } from '@deepseek-ai/dsh-llm'
import SessionStore from '@deepseek-ai/dsh-session'
import Projections from '@deepseek-ai/dsh-session-projection'
import SystemPrompt from '@deepseek-ai/dsh-system-prompt'
import Tools from '@deepseek-ai/dsh-tools'
import * as Executor from '@deepseek-ai/dsh-tool-executor-native'
import AgentRegistry from '@deepseek-ai/dsh-agent'
import AgentLoop from '@deepseek-ai/dsh-agent-loop'
import * as Persistence from '@deepseek-ai/dsh-session-persistence-jsonl'
import { SubagentError } from '@deepseek-ai/dsh-subagent'
import * as Spawn from '@deepseek-ai/dsh-subagent-spawn-in-process'
import SessionQuery from '@deepseek-ai/dsh-session-query'
import { patchHost, HOST_PACKAGE, HOST_TARGET } from '../compat/subagent-model-preview/patch-host.mjs'
import { modelRemote } from '../compat/subagent-model-preview/model-remote.mjs'
import { accessChildModel } from '../compat/subagent-model-preview/model-host.mjs'
import NativeCollab from '../dist/native/index.js'
import { withPolicyHome } from './native-fixture.mjs'

class Query extends SessionQuery {
  searchSessions() { throw new Error('Search is outside this test') }
  searchEvents() { throw new Error('Search is outside this test') }
}
class Adapter extends LlmAdapter {
  requests = []
  pause
  async listModels(provider) { return ['parent', 'first', 'second', 'third'].map(id => ({ provider, id, name: id })) }
  async resolveModel(provider, model) { return { provider, id: model, name: model, inputModalities: ['text'] } }
  async *stream(options) {
    this.requests.push(options)
    if (this.pause && options.model === 'first') {
      this.pause.ready.resolve()
      await this.pause.release.promise
    }
    yield { type: 'block-start', index: 0, blockType: 'text' }
    yield { type: 'text-delta', index: 0, text: 'Deterministic test' }
    yield { type: 'block-end', index: 0, block: { type: 'text', text: 'Deterministic test' } }
    yield { type: 'finish', reason: { kind: 'stop' } }
  }
}
const owner = ctx => ctx.extend({ invocation: { peer: { principal: { kind: 'owner' } } } }).get('subagentModelPreview')
const signal = () => AbortSignal.timeout(10000)
const prompt = text => [{ type: 'text', text }]

async function boot(t, root, Runtime) {
  const ctx = new Context()
  t.after(() => ctx.fiber.dispose())
  await ctx.plugin(LlmRuntime)
  await ctx.plugin(SessionStore)
  await ctx.plugin(Projections)
  await ctx.plugin(SystemPrompt)
  await ctx.plugin(Tools)
  await ctx.plugin(Executor)
  await ctx.plugin(AgentRegistry)
  await ctx.plugin(scope => {
    scope.provide('workingDirectory', {
      defaultDirectory: root, get: session => session.header.cwd ?? root,
      ensure: async () => root, set: async (_agent, cwd) => cwd,
    })
    scope.provide('typert', { register: value => { registered.push(value); return () => {} } })
  })
  await ctx.plugin(Persistence, { root })
  await ctx.plugin(AgentLoop, { agents: [] })
  await ctx.plugin(Query)
  await ctx.plugin(Runtime, { maxDepth: 3, maxActiveSubagents: 3 })
  await ctx.plugin(Spawn, { providerName: 'spawn' })
  await withPolicyHome(join(root, 'dsh-home'), () => ctx.plugin(NativeCollab))
  const adapter = new Adapter()
  ctx.llm.registerAdapter(['fixture'], adapter)
  return { ctx, adapter }
}
const registered = []

let generated
async function runtime(t) {
  const root = await mkdtemp(join(tmpdir(), 'native-collab-preview-host-'))
  t.after(() => rm(root, { recursive: true, force: true }))
  const manifestUrl = new URL(import.meta.resolve('@deepseek-ai/dsh-subagent/package.json'))
  const manifest = JSON.parse(await readFile(manifestUrl, 'utf8'))
  const src = await readFile(new URL('./lib/index.js', manifestUrl))
  const patched = patchHost(src)
  assert.throws(() => patchHost(Buffer.concat([src, Buffer.from('\n')])), /pinned/)
  const nativeRequire = createRequire(manifestUrl)
  const patchUrl = pathToFileURL(join(root, 'patched.mjs'))
  const hook = registerHooks({ resolve(id, options, next) {
    if (id === 'zod' && options.parentURL === patchUrl.href) {
      return { url: pathToFileURL(nativeRequire.resolve('zod')).href, shortCircuit: true }
    }
    if (options.parentURL === patchUrl.href && id === './model-host.mjs') {
      return next(new URL('../compat/subagent-model-preview/model-host.mjs', import.meta.url).href, options)
    }
    return next(id, options)
  } })
  t.after(() => hook.deregister())
  await writeFile(patchUrl, patched)
  generated = await import(patchUrl.href)
  assert.equal(generated.SubagentError, SubagentError)
  return { Runtime: generated.default, root, manifest }
}

test('wire codecs isolate owner-only child requests and use actual sequence cursors', () => {
  const { package: pkg, descriptors: [read, select] } = modelRemote()
  assert.notEqual(pkg, HOST_PACKAGE, 'the supplemental RPC face must not collide with the Loader’s native Host face')
  assert.equal(read.id, `${pkg}#subagentModelPreview/readModel`)
  const parse = select.parameters[0].codec.create().parse
  const args = { childSessionId: 'child', provider: 'fixture', model: 'next', reasoningEffort: 'high' }
  assert.deepEqual(parse(args), args)
  assert.throws(() => parse({ ...args, parentSessionId: 'lead' }), TypeError)
  assert.throws(() => parse({ ...args, reasoningEffort: false }), TypeError)
  assert.throws(() => select.result.create().parse({ selected: args, asOfSeq: 1 }), TypeError)
  assert.deepEqual(read.result.create().parse({ selection: null, asOfSeq: -1 }), { selection: null, asOfSeq: -1 })
})

const coldRequest = { childSessionId: 'cold-child', provider: 'fixture', model: 'second' }
const coldHeader = { id: coldRequest.childSessionId, origin: 'subagent', parentSession: 'cold-parent' }
const coldDescriptor = { type: 'subagent/descriptor', seq: 0, time: 0,
  data: { version: 3, mode: 'continuable', provider: 'spawn', label: 'Cold child', agentProvider: 'fixture', agentModel: 'first' } }

function coldManager({
  header = coldHeader, events = [coldDescriptor], inheritedEventCount = 0, listed = true,
  changedHeader = header, changedListing = listed, attachedOnWrite = false,
} = {}) {
  const operations = []
  let writerOpen = false, readerOpen = false
  const llm = {
    listProviders: () => [{ id: 'fixture' }],
    listModels: async () => [{ id: 'second' }],
    async resolveCallConfig() { operations.push('validate-route') },
  }
  const manager = {
    ctx: {
      agents: { get() {} },
      get: name => name === 'llm' ? llm : name === 'sessions'
        ? { get: () => writerOpen && attachedOnWrite ? {} : undefined } : undefined,
    },
    resident: new Map(),
    host: { catalogOf: authorized => authorized ? [{ id: coldHeader.id, mode: 'continuable' }] : [] },
    requireSessionQuery: () => ({ async inspectSession(parent, inspect) {
      operations.push(`catalog:${parent}`)
      return inspect(writerOpen ? changedListing : listed)
    } }),
    requirePersistence: () => ({ async open(id, mode) {
      assert.equal(id, coldHeader.id)
      operations.push(`open:${mode}`)
      if (mode === 'read') readerOpen = true
      else {
        assert.equal(readerOpen, false, 'release the read handle before acquiring the write lease')
        writerOpen = true
      }
      return {
        header: writerOpen ? changedHeader : header,
        inheritedEventCount,
        async read() { operations.push(`read:${mode}`); return { events } },
        async append(rows) { operations.push(['append', rows[0].seq, rows[0].data.model]) },
        async flush() { operations.push('flush') },
        async [Symbol.asyncDispose]() {
          operations.push(`close:${mode}`)
          if (mode === 'read') readerOpen = false
          else writerOpen = false
        },
      }
    } }),
  }
  return { manager, operations }
}

test('cold writes reject unauthorized sessions before any write open or route validation', async () => {
  for (const [options, expected] of [
    [{ header: { ...coldHeader, origin: 'user' } }, ['open:read', 'close:read']],
    [{ inheritedEventCount: 1 }, ['open:read', 'read:read', 'close:read']],
    [{ events: [{ ...coldDescriptor, data: { version: 3, mode: 'one-shot', provider: 'spawn' } }] },
      ['open:read', 'read:read', 'close:read']],
    [{ listed: false }, ['open:read', 'read:read', 'catalog:cold-parent', 'close:read']],
  ]) {
    const { manager, operations } = coldManager(options)
    await assert.rejects(accessChildModel(manager, coldRequest, signal(), true), /requires an accepted/)
    assert.deepEqual(operations, expected)
  }
  const { manager, operations } = coldManager()
  await assert.rejects(accessChildModel(manager, { ...coldRequest, model: 'unlisted' }, signal(), true), /available model/)
  assert.deepEqual(operations, ['open:read', 'read:read', 'catalog:cold-parent', 'close:read'])
})

test('cold writes revalidate identity, catalog and attachment after claiming the write lease', async () => {
  const prefix = ['open:read', 'read:read', 'catalog:cold-parent', 'close:read', 'validate-route', 'open:write']
  for (const [options, error, expected] of [
    [{ changedHeader: { ...coldHeader, parentSession: 'different-parent' } }, /requires an accepted/, ['close:write']],
    [{ changedListing: false }, /requires an accepted/, ['read:write', 'catalog:cold-parent', 'close:write']],
    [{ attachedOnWrite: true }, /changing runtime ownership/, ['close:write']],
  ]) {
    const { manager, operations } = coldManager(options)
    await assert.rejects(accessChildModel(manager, coldRequest, signal(), true), error)
    assert.deepEqual(operations, [...prefix, ...expected])
  }
  const { manager, operations } = coldManager()
  const receipt = await accessChildModel(manager, coldRequest, signal(), true)
  assert.deepEqual(receipt, { selected: { provider: 'fixture', model: 'second' }, asOfSeq: 1 })
  assert.deepEqual(operations, [...prefix,
    'read:write', 'catalog:cold-parent', ['append', 1, 'second'], 'flush', 'close:write'])
})

test('pinned native overlay changes a running and cold local child only, and survives Host restart', { timeout: 30000 }, async t => {
  const { Runtime, root, manifest } = await runtime(t)
  if (manifest.version !== HOST_TARGET) {
    const ctx = new Context()
    t.after(() => ctx.fiber.dispose())
    assert.throws(() => new Runtime(ctx, {}), /requires DSH 0\.2\.2-rc\.5/)
    return t.diagnostic(`${manifest.version}: original Host bytes compatible; activation intentionally refused outside rc.5`)
  }
  const pause = { ready: Promise.withResolvers(), release: Promise.withResolvers() }
  t.after(() => { pause.release.resolve() })
  const f = await boot(t, root, Runtime)
  const { ctx, adapter } = f
  const agentOptions = { provider: 'fixture', model: 'parent' }
  const parent = await ctx.agentLoop.create('root', agentOptions)
  const unrelated = await ctx.agentLoop.create('other', agentOptions)
  const remote = owner(ctx)
  assert.ok(registered.some(value => value.package === modelRemote().package))
  assert.throws(() => ctx.get('subagentModelPreview').readModel({ childSessionId: 'root' }, signal()), /Only the user/)
  await assert.rejects(remote.readModel({ childSessionId: parent.id }, signal()), /ownership/)
  await assert.rejects(remote.readModel({ childSessionId: 'no-such-child' }, signal()), /requires an accepted/)
  adapter.pause = pause
  const childOptions = { provider: 'fixture', model: 'first' }
  const activation = await ctx.subagents.startActivation({ provider: 'spawn', parent, label: 'fixture', prompt: prompt('first turn'),
    cwd: root, agentOptions: childOptions, delivery: 'caller', signal: signal() })
  const child = activation.childId
  const request = { childSessionId: child }
  await Promise.race([pause.ready.promise, new Promise((_, reject) => {
    const timer = setTimeout(() => reject(new Error('No first child request')), 5000)
    pause.ready.promise.then(() => clearTimeout(timer))
  })])
  const live = ctx.agents.get(child)
  assert.equal(live.session.requestHeader().config.model, 'first')
  assert.equal((await remote.readModel(request, signal())).selection.model, 'first')
  await assert.rejects(remote.selectModel({ ...request, provider: 'fixture', model: 'unlisted' }, signal()), /available model/)
  const second = await remote.selectModel({ ...request, provider: 'fixture', model: 'second' }, signal())
  assert.equal(second.selected.model, 'second')
  assert.equal(live.session.eventAt(second.asOfSeq).type, 'model/selection')
  assert.equal(live.session.requestHeader().config.model, 'first', 'no mutation of the prepared step')
  assert.equal(live.model.current().model, 'second')
  assert.equal(parent.model.current().model, 'parent')
  assert.equal(unrelated.model.current().model, 'parent')
  pause.release.resolve()
  assert.equal((await activation.result).stopReason, 'completed')
  assert.equal(ctx.agents.get(child), undefined)
  assert.equal((await remote.readModel(request, signal())).selection.model, 'second')
  const storedHistory = async () => {
    await using handle = await ctx.sessionPersistence.open(child, 'read', { signal: signal() })
    return (await handle.read()).events
  }
  const historyBefore = await storedHistory()
  const third = await remote.selectModel({ ...request, provider: 'fixture', model: 'third' }, signal())
  assert.equal(third.selected.model, 'third')
  assert.equal(ctx.agents.get(child), undefined, 'writing cold metadata does not activate the child')
  assert.equal(ctx.sessions.get(child), undefined)
  const historyAfter = await storedHistory()
  assert.deepEqual(historyAfter.slice(0, -1), historyBefore)
  assert.equal(historyAfter.at(-1).type, 'model/selection')
  assert.equal(historyAfter.at(-1).seq, third.asOfSeq)
  assert.deepEqual(await remote.selectModel({ ...request, provider: 'fixture', model: 'third' }, signal()), third)
  const creation = c => c.extend({ invocation: { peer: { principal: { kind: 'owner' } } } }).get('collabEnhancements')
  await creation(ctx).setCreationPolicy(parent.id, true, signal())
  await ctx.sessions.flush(parent.session)
  await ctx.fiber.dispose()

  const restarted = await boot(t, root, Runtime)
  const newCtx = restarted.ctx
  const handle = await newCtx.agents.resume({ resumeSessionId: 'root', agentOptions })
  await assert.rejects(newCtx.subagents.startActivation({ provider: 'spawn', parent: handle.agent, label: 'blocked fixture',
    prompt: prompt('must not start'), cwd: root, delivery: 'caller', signal: signal() }),
  { message: '用户已禁止使用子代理，请按照和用户的约定或询问用户如何派发任务。' })
  assert.deepEqual(await creation(newCtx).readCreationPolicy(child, signal()), { blocked: false, inherited: true })
  assert.equal((await owner(newCtx).readModel(request, signal())).selection.model, 'third')
  const nativeRemote = newCtx.extend({ invocation: { peer: { principal: { kind: 'owner' } } } }).get('subagents')
  await nativeRemote.prompt({ childSessionId: child, requestId: 'fixture-continuation',
    delivery: 'queue', content: prompt('continue using selection') }, signal())
  await newCtx.subagents.waitForTreeWork(handle.agent)
  const recorded = await newCtx.sessionQuery.inspectSession(child, session => session.snapshotEvents())
  assert.ok(recorded.some(event => event.type === 'request/header' && event.data.header.config.model === 'third'))
  const requestOnNewRoute = restarted.adapter.requests.find(options => options.model === 'third')
  assert.ok(requestOnNewRoute?.messages.some(message => message.source.kind === 'model-selection'), 'native route-change notice occurs in the next prepared step')
  assert.equal(handle.agent.model.current().model, 'parent')
})
