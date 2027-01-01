import test from 'node:test'
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import * as Delegation from '@deepseek-ai/dsh-tool-subagent'
import { fixture, text } from './native-fixture.mjs'
const task = model => ({ description: 'Review one module', prompt: 'Review it', provider: 'mock', model })
async function using(t, config) { const f = await fixture(config); t.after(() => f.dispose()); return f }

test('official tool family, prompts, and interrupt configuration are retained', async t => {
  const f = await using(t)
  assert.equal(f.ctx.get('subagents'), f.runtime)
  for (const name of ['subagent', 'subagent_fork', 'send_message', 'list_agents', 'wait_agent']) assert.ok(f.ctx.tools.get(name))
  for (const name of ['spawn_teammate', 'interrupt_agent']) assert.equal(f.ctx.tools.get(name), undefined)
  assert.equal(f.ctx.tools.get('send_message').parameters.properties.delivery, undefined)
  const assembly = await f.ctx.systemPrompt.assemble({ agent: f.parent, scope: f.parent })
  const prompt = assembly.sections.map(section => section.text).join('\n')
  assert.match(prompt, /end your turn instead of sleeping or polling/)
  assert.match(prompt, /Handle small or tightly coupled tasks directly/)
  assert.doesNotMatch(prompt, /spawn_teammate|force an interruption|Ask the subagent to report progress/)
  assert.equal(assembly.sections.filter(section => section.name === 'native-collab:delegation').length, 1)
})

test('user-only creation policy inherits down a subtree, but never blocks reuse or ordinary forks', async t => {
  const f = await using(t, { modelSource: 'all' })
  const signal = new AbortController().signal
  const owner = f.ctx.extend({ invocation: { peer: { principal: { kind: 'owner' } } } }).get('collabEnhancements')
  const denial = '用户已禁止使用子代理，请按照和用户的约定或询问用户如何派发任务。'
  const notice = '用户已禁止新建子代理。'
  const contextNotice = async agent => (await f.ctx.systemPrompt.assemble({ agent, scope: agent })).contexts
    .find(item => item.name === 'native-collab:subagent-creation')?.text
  assert.throws(() => f.ctx.get('collabEnhancements').setCreationPolicy('lead', true, signal), /available only to the user/)
  await assert.rejects(owner.setCreationPolicy('missing', true, signal), /Session Query/)
  await assert.rejects(owner.setCreationPolicy('lead', true, AbortSignal.abort()), { name: 'AbortError' })
  const create = { description: 'Review one module', prompt: 'Review it' }
  await f.ctx.plugin(Delegation, { provider: 'spawn', toolName: 'delegate_review' })
  const cold = f.child.session
  const grandchild = { model: f.parent.model, id: 'grandchild', options: f.parent.options, session: f.sessionOf('grandchild', {
    ...cold.header, id: 'grandchild', parentSession: 'child',
  }) }
  f.agents.set(grandchild.id, grandchild)
  f.agents.delete('child')
  await f.ctx.plugin(ctx => ctx.provide('sessionQuery', { async observeSession(id) {
    assert.equal(id, 'child')
    return { header: cold.header, [Symbol.dispose]() {} }
  } }))
  assert.deepEqual(await owner.setCreationPolicy('child', true, signal), { blocked: true, inherited: false })
  assert.deepEqual(await owner.readCreationPolicy('grandchild', signal), { blocked: false, inherited: true })
  assert.equal(await contextNotice(grandchild), notice)
  assert.equal(await contextNotice(f.parent), '')
  assert.equal(await contextNotice(f.peer), '')
  assert.equal(await contextNotice(f.unrelated), '')
  for (const tool of ['subagent', 'subagent_fork', 'delegate_review']) {
    const result = await f.call(tool, create, grandchild)
    assert.equal(result.isError, true)
    assert.equal(result.error.message, denial)
  }
  assert.equal(f.starts.length, 0)
  const peerContext = { agent: f.peer, scope: f.peer, signal }
  await owner.setCreationPolicy('child', false, signal)
  const beforeFirstToggle = await f.ctx.systemPrompt.assemble(peerContext)
  assert.equal(beforeFirstToggle.contexts.find(item => item.name === 'native-collab:subagent-creation')?.text, '')
  await owner.setCreationPolicy('lead', true, signal)
  const admission = f.ctx.systemPrompt.refreshContext(beforeFirstToggle, peerContext)
  assert.equal(admission.contexts.find(item => item.name === 'native-collab:subagent-creation')?.text, notice)
  await owner.setCreationPolicy('child', true, signal)
  assert.equal((await f.call('subagent', create)).error.message, denial)
  assert.equal(await contextNotice(f.peer), notice)
  assert.equal((await f.call('send_message', { agent: 'peer', message: 'Keep working on the existing task' })).isError, false)
  const listed = await f.call('list_agents', {})
  assert.equal(listed.isError, false, text(listed))
  const fork = { ...f.parent, id: 'fork', session: f.sessionOf('fork', {
    ...f.parent.session.header, id: 'fork', parentSession: 'lead',
  }) }
  f.agents.set(fork.id, fork)
  assert.equal(await contextNotice(fork), '')
  assert.equal((await f.call('subagent', create, fork)).isError, false)
  await owner.setCreationPolicy('lead', false, signal)
  assert.equal(await contextNotice(f.peer), '')
  assert.equal(await contextNotice(grandchild), notice)
  await owner.setCreationPolicy('child', false, signal)
  assert.equal(await contextNotice(grandchild), '')
  assert.equal((await f.call('subagent', create)).isError, false)
})

test('a user can block creation while the official tool is validating its model route', async t => {
  const f = await using(t, { modelSource: 'all' })
  const owner = f.ctx.extend({ invocation: { peer: { principal: { kind: 'owner' } } } }).get('collabEnhancements')
  const entered = Promise.withResolvers(), release = Promise.withResolvers()
  f.state.beforePreflight = () => { entered.resolve(); return release.promise }
  const pending = f.call('subagent', task('a'))
  try {
    await Promise.race([entered.promise, pending.then(result => { throw new Error(`Expected model preflight, got ${text(result)}`) })])
    await owner.setCreationPolicy('lead', true, new AbortController().signal)
  } finally { release.resolve() }
  const result = await pending
  assert.equal(result.error.message, '用户已禁止使用子代理，请按照和用户的约定或询问用户如何派发任务。')
  assert.equal(f.starts.length, 0)
})

test('native mode reads current settings without editing history', async t => {
  const f = await using(t)
  const before = f.parent.session.snapshotEvents()
  assert.equal((await f.call('subagent', task('a'))).isError, false)
  await f.setRoutes({ allowedModels: [{ provider: 'mock', model: 'b' }] })
  assert.equal((await f.call('subagent', task('a'))).isError, true)
  assert.equal((await f.call('subagent', task('b'))).isError, false)
  assert.deepEqual(f.parent.session.snapshotEvents(), before)
  const discovered = await f.call('list_subagent_models', { provider: 'mock' })
  assert.match(text(discovered), /mock\/b/); assert.doesNotMatch(text(discovered), /mock\/a/)
})

const sdkVersion = createRequire(import.meta.url)('@deepseek-ai/dsh-subagent/package.json').version
if (['0.4.1-alpha.1', '0.4.1-alpha.2'].includes(sdkVersion)) {
  test('native discovery and execution track the default and the live parent across source changes', async t => {
    const f = await using(t)
    const discover = async () => text(await f.call('list_subagent_models', { provider: 'mock' }))
    const denied = async model => (await f.call('subagent', task(model))).isError
    f.parent.options.model = 'a'
    await f.setRoutes({ allowedModels: [], defaultModel: { provider: 'mock', model: 'b' }, allowParentModel: false })
    assert.doesNotMatch(await discover(), /mock[/]a/)
    assert.match(await discover(), /mock[/]b/)
    assert.equal(await denied('b'), false)
    assert.equal(await denied('a'), true)
    await f.update({ modelSource: 'all' })
    assert.equal(await denied('a'), false)
    await f.update({ modelSource: 'native' })
    assert.equal(await denied('a'), true)
    await f.setRoutes({ allowParentModel: true })
    assert.match(await discover(), /mock[/]a/)
    assert.equal(await denied('a'), false)
    f.parent.options.model = 'b'
    assert.doesNotMatch(await discover(), /mock[/]a/)
    assert.equal(await denied('a'), true)
  })
}

test('native disabled allows only explicit parent; implicit default remains independent', async t => {
  const f = await using(t)
  await f.setRoutes({ enabled: false })
  assert.equal((await f.call('subagent', task('a'))).isError, true)
  assert.equal((await f.call('subagent', task('base'))).isError, false)
  await f.setRoutes({ defaultModel: { provider: 'mock', model: 'implicit' } })
  await f.update({ modelSource: 'all' })
  assert.equal((await f.call('subagent', { description: 'Default', prompt: 'Review' })).isError, false)
  assert.equal(f.starts.at(-1).agentOptions.model, 'implicit')
})

test('all source accepts an unadvertised exact model but retains official adapter validation', async t => {
  const f = await using(t, { modelSource: 'all' })
  assert.equal((await f.call('subagent', task('unadvertised'))).isError, false)
  assert.equal(f.preflights[0].model, 'unadvertised')
  f.state.invalidModel = true
  assert.match(text(await f.call('subagent', task('bad'))), /adapter rejected/)
  assert.match(text(await f.call('subagent', { ...task('a'), provider: 'missing' })), /not registered/)
  assert.equal(f.starts.length, 1)
  const discovery = await f.call('list_subagent_models', {})
  assert.match(text(discovery), /empty/)
  assert.match(text(await f.call('list_subagent_models', { provider: 'empty' })), /no advertised models/)
})

test('native paired-route validation, cancellation, and fork inheritance remain intact', async t => {
  const f = await using(t, { modelSource: 'all' })
  assert.match(text(await f.call('subagent', { description: 'Test', prompt: 'Test', reasoning_effort: 'high' })), /requires both/)
  const signal = AbortSignal.abort(new Error('cancelled'))
  assert.equal((await f.call('subagent', task('a'), f.parent, signal)).isError, true)
  assert.equal((await f.call('subagent_fork', task('a'))).isError, true)
  assert.equal(f.ctx.tools.get('subagent_fork').parameters.properties.model, undefined)
  assert.equal(f.starts.length, 0)
})

test('model source changes are live and do not remount the preference entry', async t => {
  const f = await using(t, { modelSource: 'native' })
  const uid = f.entry.fiber.uid
  assert.equal((await f.call('subagent', task('b'))).isError, true)
  await f.update({ modelSource: 'all' })
  assert.equal(f.entry.fiber.uid, uid)
  assert.equal((await f.call('subagent', task('b'))).isError, false)
  await f.update({ modelSource: 'native' })
  assert.equal((await f.call('subagent', task('b'))).isError, true)
})

test('parallel model calls keep independent policy scopes', async t => {
  const f = await using(t, { modelSource: 'all' })
  const other = { ...f.parent, id: 'other', session: f.sessionOf('other') }
  const results = await Promise.all([f.call('subagent', task('left'), f.parent), f.call('subagent', task('right'), other)])
  assert.ok(results.every(result => !result.isError))
  assert.deepEqual(f.starts.map(request => request.agentOptions.model).sort(), ['left', 'right'])
})

test('wake limit is shared across sibling senders and failed native sends refund it', async t => {
  const f = await using(t, { teamRequestLimit: 2 })
  f.state.sendFailure = true
  assert.equal((await f.call('send_message', { agent: 'child', message: 'retryable' })).isError, true)
  f.state.sendFailure = false
  assert.equal((await f.call('send_message', { agent: 'child', message: 'one' })).isError, false)
  assert.equal((await f.call('send_message', { agent: 'peer', message: 'two' }, f.child)).isError, false)
  const denied = await f.call('send_message', { agent: 'child', message: 'three' }, f.peer)
  assert.match(text(denied), /Automatic wake limit reached/)
  assert.equal(f.sends.length, 2)
  assert.equal((await f.call('send_message', { agent: 'other', message: 'independent' }, f.unrelated)).isError, false)
})

test('human intervention resets the tree; automatic messages do not', async t => {
  const f = await using(t, { teamRequestLimit: 1 })
  await f.call('send_message', { agent: 'child', message: 'one' })
  f.ctx.emit('agent/inbox/inserted', { agent: f.child, message: { source: { kind: 'agent-message' } } })
  assert.equal((await f.call('send_message', { agent: 'peer', message: 'blocked' })).isError, true)
  f.ctx.emit('agent/inbox/inserted', { agent: f.child, message: { source: { kind: 'user' } } })
  assert.equal((await f.call('send_message', { agent: 'peer', message: 'reset' })).isError, false)
})

test('completed-task reports are exempt only on the native direct-parent path', async t => {
  const f = await using(t, { teamRequestLimit: 1 })
  await f.call('send_message', { agent: 'child', message: 'one' })
  assert.equal((await f.call('send_message', { agent: 'lead', message: 'result', task_result: true }, f.child)).isError, false)
  assert.match(text(await f.call('send_message', { agent: 'peer', message: 'abuse', task_result: true }, f.child)), /only allowed/)
  assert.match(text(await f.call('send_message', { agent: 'child', message: 'old api', delivery: 'queue' })), /omit delivery/)
})

test('native authorization failures remain failures and do not consume allowance', async t => {
  const f = await using(t, { teamRequestLimit: 1 })
  assert.match(text(await f.call('send_message', { agent: 'other', message: 'forbidden' })), /native unauthorized/)
  assert.equal((await f.call('send_message', { agent: 'child', message: 'allowed' })).isError, false)
})

test('extension disposal restores official tool bodies, schema, and prompts', async t => {
  const f = await using(t, { modelSource: 'all', teamRequestLimit: 1, disableWaitAgent: true })
  assert.equal(f.ctx.tools.get('wait_agent', f.parent), undefined)
  await f.entry.fiber.dispose()
  assert.equal(f.ctx.get('subagents'), f.runtime)
  assert.ok(f.ctx.tools.get('wait_agent', f.parent))
  assert.equal(f.ctx.tools.get('send_message').parameters.properties.task_result, undefined)
  assert.equal((await f.call('subagent', task('b'))).isError, true)
  for (let index = 0; index < 3; index++) assert.equal((await f.call('send_message', { agent: 'child', message: 'native' })).isError, false)
  const assembly = await f.ctx.systemPrompt.assemble({ agent: f.parent, scope: f.parent })
  assert.equal(assembly.sections.some(section => section.text && section.name.startsWith('native-collab:')), false)
})

test('PTC keeps policy guidance and masks waits without hiding messaging', async t => {
  const f = await fixture({}, { ptc: true })
  t.after(() => f.dispose())
  assert.deepEqual(f.ctx.tools.getAll(f.parent).map(tool => tool.name), ['run_code'])
  const binding = name => f.registry.bindings(f.parent).find(tool => tool.name === name)
  const previous = binding('wait_agent')
  assert.ok(previous)
  await f.update({ disableWaitAgent: true })
  assert.equal(binding('wait_agent'), undefined)
  assert.ok(binding('send_message').parameters.properties.task_result)
  await assert.rejects(previous.execute({}, { agent: f.parent }), /wait_agent is disabled/)
  const prompt = await f.ctx.systemPrompt.assemble({ agent: f.parent, scope: f.parent })
  assert.ok(prompt.sections.some(item => item.text.includes('task_result')))
  assert.ok(prompt.sections.some(item => item.text.includes('Handle small')))
  await f.update({ disableWaitAgent: false })
  assert.ok(binding('wait_agent'))
})
