import test from 'node:test'
import { createRequire } from 'node:module'
import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import { resolve } from 'node:path'
import { Context } from '@deepseek-ai/cordis'
import LlmRuntime, { LlmAdapter, createUserMessage } from '@deepseek-ai/dsh-llm'
import SessionStore from '@deepseek-ai/dsh-session-store'
import SessionDataService from '@deepseek-ai/dsh-session-data-persisted'
import { tmpdir } from 'node:os'
import Projections from '@deepseek-ai/dsh-session-projection'
import SystemPrompt from '@deepseek-ai/dsh-system-prompt'
import Tools from '@deepseek-ai/dsh-tools'
import * as Executor from '@deepseek-ai/dsh-tool-registry-native'
import AgentRegistry from '@deepseek-ai/dsh-agent'
import AgentLoop from '@deepseek-ai/dsh-agent-loop'
import * as Persistence from '@deepseek-ai/dsh-session-persistence-jsonl'
import Subagents from '@deepseek-ai/dsh-subagent'
import * as Spawn from '@deepseek-ai/dsh-subagent-spawn-in-process'
import * as Fork from '@deepseek-ai/dsh-subagent-fork-in-process'
import SessionQuery from '@deepseek-ai/dsh-session-query'
import * as Delegation from '@deepseek-ai/dsh-tool-subagent'
import * as Control from '@deepseek-ai/dsh-tool-subagent-control'
import NativeCollab from '../dist/native/index.js'
import Loader, { Group } from '@deepseek-ai/cordis-plugin-loader'
import Presets from '@deepseek-ai/dsh-agent-preset-registry'
import TeamService from '@deepseek-ai/dsh-agent-team'
import * as TeamTools from '@deepseek-ai/dsh-tool-agent-team'
import { text, withPolicyHome } from './native-fixture.mjs'

const sdkVersion = createRequire(import.meta.url)('@deepseek-ai/dsh-subagent/package.json').version
const stepFork = ['0.4.0-alpha.2', '0.4.0-alpha.3', '0.4.0-rc.1', '0.4.0-rc.2', '0.4.1-alpha.1', '0.4.1-alpha.2'].includes(sdkVersion)

class Adapter extends LlmAdapter {
  requests = []
  resolveModel(provider, model) { return Promise.resolve({ provider, id: model, name: model }) }
  async *stream(options) {
    this.requests.push(options)
    yield { type: 'block-start', index: 0, blockType: 'text' }
    yield { type: 'text-delta', index: 0, text: 'Result with evidence' }
    yield { type: 'block-end', index: 0, block: { type: 'text', text: 'Result with evidence' } }
    yield { type: 'finish', reason: { kind: 'stop' } }
  }
}
class Query extends SessionQuery {
  searchSessions() { throw new Error('Search is outside this test') }
  searchEvents() { throw new Error('Search is outside this test') }
}
async function host(t, { preset = false, disableWaitAgent = false } = {}) {
  const root = await mkdtemp(resolve(tmpdir(), 'native-host-'))
  const ctx = new Context()
  t.after(async () => {
    await ctx.fiber.dispose()
    await rm(root, { recursive: true, force: true })
  })
  await ctx.plugin(SessionDataService)
  await ctx.plugin(LlmRuntime)
  await ctx.plugin(SessionStore)
  await ctx.plugin(Projections)
  await ctx.plugin(SystemPrompt)
  await ctx.plugin(Tools)
  await ctx.plugin(Executor)
  await ctx.plugin(AgentRegistry)
  const directories = new WeakMap()
  const hooks = {}
  await ctx.plugin(c => c.provide('workingDirectory', {
    defaultDirectory: process.cwd(), get: session => directories.get(session) ?? session.header.cwd ?? process.cwd(),
    ensure: async (agent, signal) => {
      await hooks.ensure?.(signal)
      return directories.get(agent.session) ?? agent.session.header.cwd ?? process.cwd()
    },
    async set(agent, path, signal) { signal?.throwIfAborted(); directories.set(agent.session, path); return path },
  }))
  await ctx.plugin(Persistence, { root })
  await ctx.plugin(AgentLoop)
  await ctx.plugin(Query)
  // Awaiting the fiber can yield the service instance; retain the lifecycle handle.
  const runtime = ctx.plugin(Subagents, { maxDepth: 3, maxActiveSubagents: 3 })
  await runtime.await()
  await ctx.plugin(Spawn, { providerName: 'spawn' })
  await ctx.plugin(Fork, { providerName: 'fork' })
  let plugin
  await withPolicyHome(resolve(root, 'dsh-home'), () => {
    plugin = ctx.plugin(NativeCollab, { modelSource: 'all', teamRequestLimit: 1, disableWaitAgent })
    return plugin.await()
  })
  if (preset) {
    await ctx.plugin(Loader)
    ctx.loader.builtins.group = Group
    await ctx.plugin(Presets, { default: 'standard' })
    await ctx.loader.create({ id: 'preset-standard', name: '@deepseek-ai/dsh-agent-preset', inject: ['collabEnhancements'], config: {
      id: 'standard', plugins: [
        { id: 'delegation', name: 'cordis:group', group: true, config: [
          { id: 'tool-subagent', name: '@deepseek-ai/dsh-tool-subagent', config: { provider: 'spawn' } },
          { id: 'tool-subagent-control', name: '@deepseek-ai/dsh-tool-subagent-control', config: { interrupt: false } },
        ] },
      ],
    } })
    await ctx.loader.resolve('preset-standard').fiber.await()
    await ctx.plugin(TeamService)
    await ctx.plugin(TeamTools)
  } else {
    await ctx.plugin(Delegation, { provider: 'spawn' })
    await ctx.plugin(Control, { interrupt: false })
  }
  const adapter = new Adapter()
  ctx.llm.registerAdapter(['mock'], adapter)
  const parent = (await ctx.agents.create({
    sessionId: 'lead', agentOptions: { provider: 'mock', model: 'base' },
    async setup(agentCtx, agent) {
      if (!preset) return
      await ctx.agentPresets.mount(agentCtx, 'standard')
      agent.session.append('agent-preset/selected', { agentPreset: 'standard' })
    },
  })).agent
  let sequence = 0
  const call = async (name, args) => (await ctx.tools.execute({
    calls: [{ type: 'tool-call', id: `host-call-${++sequence}`, name, arguments: JSON.stringify(args) }],
    agent: parent, signal: new AbortController().signal,
  })).results[0].result
  const completed = () => {
    const result = Promise.withResolvers()
    const timer = setTimeout(() => { off(); result.reject(new Error('Native child did not settle')) }, 5000)
    const off = ctx.on('subagent/end', info => { clearTimeout(timer); off(); result.resolve(info) }, { global: true })
    t.after(() => { clearTimeout(timer); off() })
    return result.promise
  }
  return { ctx, parent, call, adapter, completed, runtime, hooks, plugin }
}

test('real official runtime owns creation, automatic completion, cold continuation, and limits', async t => {
  const f = await host(t)
  assert.ok(f.ctx.subagents instanceof Subagents)
  const end = f.completed()
  const receipt = await f.call('subagent', { name: 'reviewer', description: 'Review module', prompt: 'Return evidence', provider: 'mock', model: 'fast' })
  assert.equal(receipt.isError, false, text(receipt))
  assert.deepEqual(receipt.value, { kind: 'activation', name: 'reviewer' })
  const ended = await end
  await f.parent.whenIdle()
  const childId = await f.ctx.subagents.resolveName(f.parent, 'reviewer', new AbortController().signal)
  assert.equal(ended.id, childId)
  assert.equal(f.ctx.agents.get(childId), undefined)
  assert.ok(f.parent.session.snapshotEvents().some(event => event.type === 'agent/inbox/spliced'
    && event.data.inserted.some(message => message.source.kind === 'subagent-settled')))
  const selection = { provider: 'mock', model: 'switched' }
  await f.ctx.subagents.selectModel(childId, selection, { kind: 'user' }, new AbortController().signal)
  assert.equal(f.ctx.agents.get(childId), undefined, 'maintenance leaves the child cold')
  const nextRequest = f.adapter.requests.length
  const secondEnd = f.completed()
  const followup = await f.call('send_message', { agent: 'reviewer', message: 'Continue the same review' })
  assert.equal(followup.isError, false, text(followup))
  await secondEnd
  await f.parent.whenIdle()
  assert.ok(f.adapter.requests.slice(nextRequest).some(request => request.model === 'switched'))
  assert.equal(f.parent.model.current().model, 'base')
  const blocked = await f.call('send_message', { agent: 'reviewer', message: 'Do not auto-loop' })
  assert.match(text(blocked), /Automatic wake limit reached/)
  f.parent.followup(createUserMessage({ content: [{ type: 'text', text: 'Continue' }], source: { kind: 'user' } }))
  await f.parent.whenIdle()
  const thirdEnd = f.completed()
  assert.equal((await f.call('send_message', { agent: 'reviewer', message: 'New instruction after user input' })).isError, false)
  await thirdEnd
  await f.parent.whenIdle()
  assert.equal(f.runtime.state, 2)
  assert.ok(f.adapter.requests.some(request => request.model === 'fast'))
})

test('creation restriction reaches real child requests without stopping an existing continuation', async t => {
  const f = await host(t)
  const first = f.completed()
  const started = await f.call('subagent', { name: 'reviewer', description: 'Review module', prompt: 'Review it', provider: 'mock', model: 'fast' })
  assert.equal(started.isError, false, text(started))
  const childId = (await first).id
  await f.parent.whenIdle()
  assert.equal(f.ctx.agents.get(childId), undefined, 'child is cold before continuing')
  const signal = new AbortController().signal
  const policy = f.ctx.extend({ invocation: { peer: { principal: { kind: 'owner' } } } }).get('collabEnhancements')
  const beforeToggle = f.parent.session.snapshotEvents()
  await policy.setCreationPolicy(f.parent.id, true, signal)
  assert.deepEqual(f.parent.session.snapshotEvents(), beforeToggle, 'switch does not append a user instruction')
  assert.deepEqual(await policy.readCreationPolicy(childId, signal), { blocked: false, inherited: true })
  const denied = await f.call('subagent', { description: 'Another child', prompt: 'Should not start' })
  assert.equal(denied.error.message, '用户已禁止使用子代理，请按照和用户的约定或询问用户如何派发任务。')
  const next = f.completed()
  const before = f.adapter.requests.length
  assert.equal((await f.call('send_message', { agent: 'reviewer', message: 'Use the same child' })).isError, false)
  assert.equal((await next).id, childId)
  await f.parent.whenIdle()
  const notice = '用户已禁止新建子代理。'
  const admitted = f.adapter.requests.slice(before)
  assert.ok(admitted.some(request => request.model === 'fast' && JSON.stringify(request.messages).includes(notice)), 'cold child receives the transient fact')
  assert.ok(admitted.some(request => request.model === 'base' && JSON.stringify(request.messages).includes(notice)), 'root receives the same fact')
  await policy.setCreationPolicy(f.parent.id, false, signal)
  const previous = f.adapter.requests.length
  f.parent.followup(createUserMessage({ content: [{ type: 'text', text: 'Continue' }], source: { kind: 'user' } }))
  await f.parent.whenIdle()
  assert.ok(f.adapter.requests.length > previous)
  const latestContext = f.parent.session.snapshotEvents().findLast(event => event.type === 'user/message'
    && event.data.source.kind === 'runtime-context')
  assert.ok(latestContext, 'Host publishes a new runtime snapshot after switching off')
  assert.equal(latestContext.data.source.sections.some(section => section.name === 'native-collab:subagent-creation'), false)
  assert.match(JSON.stringify(latestContext.data.content), /replaces earlier versions|no longer active/i)
  assert.ok(f.adapter.requests.slice(previous).some(request => JSON.stringify(request.messages).includes(JSON.stringify(latestContext.data.content[0].text))),
    'the model receives the superseding snapshot even when its conversation history still contains older snapshots')
})

test('official preset composition inherits the extension and native Team task ownership', async t => {
  const f = await host(t, { preset: true })
  assert.equal(f.ctx.tools.get('subagent'), undefined)
  assert.ok(f.ctx.tools.get('subagent', f.parent))
  assert.ok(f.ctx.subagents instanceof Subagents)
  assert.ok(f.ctx.agentTeams instanceof TeamService)
  await f.ctx.agentTeams.setEnabled(f.parent, true)
  const end = f.completed()
  const started = await f.call('subagent', { name: 'reviewer', description: 'Review module', prompt: 'Review it', provider: 'mock', model: 'fast' })
  assert.equal(started.isError, false, text(started))
  await end
  await f.parent.whenIdle()
  const [child] = await f.ctx.subagents.listDescendants(f.parent.id)
  assert.equal(child.path, 'reviewer')
  assert.equal(f.ctx.tools.get('spawn_teammate', f.parent), undefined)
  const task = await f.ctx.agentTeams.createTask(f.parent, { subject: 'Review', description: 'Review evidence' })
  const assigned = await f.ctx.agentTeams.updateTask(f.parent, {
    taskId: task.id, expectedRevision: task.revision, action: 'reassign', owner: child.id,
  })
  assert.equal(assigned.ownerId, child.id)
})

test('wait is unavailable even when provided by a local preset', async t => {
  const f = await host(t, { preset: true, disableWaitAgent: true })
  assert.equal(f.ctx.tools.get('wait_agent', f.parent), undefined)
  assert.ok(f.ctx.tools.get('send_message', f.parent))
})

function admissionScenario(f, provider) {
  const signal = new AbortController().signal
  const owner = f.ctx.extend({ invocation: { peer: { principal: { kind: 'owner' } } } }).get('collabEnhancements')
  return {
    block: () => owner.setCreationPolicy(f.parent.id, true, signal),
    start: (name = 'race') => f.ctx.subagents.startActivation({
      provider, parent: f.parent, prompt: [{ type: 'text', text: 'Review' }], name, label: 'Race', delivery: 'parent', signal,
    }),
  }
}

test('direct local startup rechecks restrictions after async directory resolution and restores on unload', async t => {
  const f = await host(t)
  const { block, start } = admissionScenario(f, 'spawn')
  f.hooks.ensure = block
  await assert.rejects(start(), /用户已禁止/)
  assert.equal(f.ctx.subagents.capacityOf(f.parent).running, 0)
  assert.equal(f.adapter.requests.length, 0)
  assert.equal(Object.hasOwn(f.ctx.subagents, 'startActivation'), true)
  await f.plugin.dispose()
  assert.equal(Object.hasOwn(f.ctx.subagents, 'startActivation'), false)
})

test('external startup rolls back when blocked before the provider returns', async t => {
  const f = await host(t)
  const { block, start } = admissionScenario(f, 'external')
  let disposed = false
  f.ctx.subagents.registerProvider({ name: 'external', capabilities: {}, async start() {
    await block()
    const { promise: result, resolve } = Promise.withResolvers()
    return { id: 'external-id', result, async dispose() { disposed = true; resolve({ status: 'cancelled' }) } }
  } })
  await assert.rejects(start(), /用户已禁止/)
  assert.equal(disposed, true)
  assert.equal(f.ctx.subagents.capacityOf(f.parent).running, 0)
  assert.deepEqual(await f.ctx.subagents.listDescendants(f.parent.id), [])
})

test('fork respects the host history boundary and rejects blocked retries', async t => {
  const f = await host(t)
  const { session } = f.parent
  session.append('turn/start', { turn: 1 })
  session.append('step/start', { turn: 1, step: 1 })
  session.append('step/end', { turn: 1, step: 1 })
  session.append('step/start', { turn: 1, step: 2 })
  let inherited
  f.ctx.on('agent/created', ({ agent }) => {
    if (agent.session.header.origin !== 'subagent') return
    inherited = agent.session.snapshotEvents().filter(e => !agent.session.isOwnSeq(e.seq) && e.type.startsWith('step/'))
      .map(e => [e.type, e.data.step])
  }, { global: true })
  const { start, block } = admissionScenario(f, 'fork')
  const done = f.completed()
  await start()
  await done
  assert.deepEqual(inherited, stepFork ? [['step/start', 1], ['step/end', 1]] : [])
  await block()
  await assert.rejects(start('blocked'), /用户已禁止/)
})

// Only the new manager accepts a set of stopped session IDs.
if (stepFork) for (const provider of ['spawn', 'external']) {
  test(`session stop cancels pending ${provider} startup without closing admission`, { timeout: 10000 }, async t => {
    const f = await host(t)
    const entered = Promise.withResolvers()
    const pending = async signal => {
      entered.resolve()
      await new Promise(resolve => signal.addEventListener('abort', resolve, { once: true }))
      signal.throwIfAborted()
    }
    if (provider === 'spawn') f.hooks.ensure = pending
    else f.ctx.subagents.registerProvider({ name: provider, capabilities: {}, start: ({ signal }) => pending(signal) })
    const creation = admissionScenario(f, provider).start()
    const cancelled = assert.rejects(creation, { name: 'AbortError' })
    await Promise.race([entered.promise, creation])
    await f.ctx.parallel('workspace/session-stop', { sessionIds: [f.parent.id] })
    await cancelled
    assert.equal(f.ctx.subagents.capacityOf(f.parent).running, 0)
    assert.deepEqual(await f.ctx.subagents.listDescendants(f.parent.id), [])
    delete f.hooks.ensure
    const done = f.completed()
    await admissionScenario(f, 'spawn').start()
    await done
  })
}
