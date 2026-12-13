import { Context } from '@deepseek-ai/cordis'
import Loader from '@deepseek-ai/cordis-plugin-loader'
import { SystemPrompt } from '@deepseek-ai/dsh-system-prompt'
import Tools from '@deepseek-ai/dsh-tools'
import Projections from '@deepseek-ai/dsh-session-projection'
import { Session } from '@deepseek-ai/dsh-session-store'
import { SessionDataService, ArraySessionData } from '@deepseek-ai/dsh-session-data'
import { createScope } from '@deepseek-ai/dsh-scope'
import { PtcToolRegistry } from '@deepseek-ai/dsh-tool-registry-ptc'
import * as Executor from '@deepseek-ai/dsh-tool-registry-native'
import ModelSettings from '@deepseek-ai/dsh-tool-subagent/model-selection-settings'
import * as Delegation from '@deepseek-ai/dsh-tool-subagent'
import * as Control from '@deepseek-ai/dsh-tool-subagent-control'
import NativeCollab from '../dist/native/index.js'
import { mkdtempDisposable, readFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { parse } from 'yaml'

let sequence = 0
export const text = result => result.content.map(block => block.text ?? '').join('\n')

// The policy captures the official DSH home when a Host plugin instance loads.
export async function withPolicyHome(home, load) {
  const previous = process.env.DSH_HOME
  process.env.DSH_HOME = home
  try { return await load() }
  finally {
    if (previous === undefined) delete process.env.DSH_HOME
    else process.env.DSH_HOME = previous
  }
}

export async function fixture(config = {}, { ptc = false, startup = false, bundleEnabled = true, policyHome } = {}) {
  const owned = policyHome ? undefined : await mkdtempDisposable(join(tmpdir(), 'native-collab-fixture-'))
  const ctx = new Context()
  try {
    const home = policyHome ?? owned.path
    const value = await withPolicyHome(home, () => loadFixture(ctx, config, startup, bundleEnabled, ptc))
    return {
      ...value, update: patch => withPolicyHome(home, () => value.update(patch)),
      async dispose() { try { await ctx.fiber.dispose() } finally { await owned?.remove() } },
    }
  } catch (error) {
    try { await ctx.fiber.dispose() } finally { await owned?.remove() }
    throw error
  }
}

async function loadFixture(ctx, config, startup, bundleEnabled, ptc) {
  await ctx.plugin(SystemPrompt)
  await ctx.plugin(Tools)
  let registry
  if (ptc) await ctx.plugin({ inject: ['tools', 'systemPrompt'], apply(scope) {
    registry = new PtcToolRegistry(scope, { name: 'run_code', runtime: { language: 'typescript' } })
    registry.mountRoot()
  } })
  else await ctx.plugin(Executor)
  await ctx.plugin(SessionDataService)
  await ctx.plugin(Projections)
  await ctx.plugin(Loader)
  const sessionOf = (id, header = { id }) => Session.fromData(new ArraySessionData({ header, events: [], inheritedEventCount: 0 }, ctx.sessionData), { mode: 'create' })
  const parent = { id: 'lead', session: sessionOf('lead'), options: { provider: 'mock', model: 'base' }, status: 'running' }
  const child = { id: 'child', session: sessionOf('child', { ...parent.session.header, id: 'child', origin: 'subagent', parentSession: 'lead' }), options: { ...parent.options, subagentDepth: 1 }, status: 'running' }
  const peer = { id: 'peer', session: sessionOf('peer', { ...parent.session.header, id: 'peer', origin: 'subagent', parentSession: 'lead' }), options: child.options, status: 'running' }
  const unrelated = { id: 'other', session: sessionOf('other'), options: parent.options, status: 'running' }
  const agents = new Map([parent, child, peer, unrelated].map(agent => [agent.id, agent]))
  for (const agent of agents.values()) {
    agent.ctx = createScope(ctx, agent).ctx
    agent.model = { current: () => agent.options }
  }
  const starts = [], sends = [], preflights = []
  const state = { settings: { enabled: true, allowedModels: [{ provider: 'mock', model: 'a' }] }, sendFailure: false, invalidModel: false }
  const providers = ['spawn', 'fork'].map(name => ({ name, capabilities: { agentOptions: true, depthLimit: true }, inheritsParentContext: name === 'fork', continuable: false }))
  const runtime = {
    maxActiveSubagents: 8, capacityOf: () => ({ running: 2, limit: 8 }),
    getProvider: name => providers.find(provider => provider.name === name),
    resolveMaxDepth: () => 2,
    namesOf: agent => ({ self: agent === parent ? 'lead' : agent.id, ...agent === parent ? {} : { parent: 'lead' } }),
    rootOf: agent => {
      if (agents.get(agent.id) !== agent) throw new Error('stale caller')
      return agent === unrelated ? unrelated : parent
    },
    listDescendants: async () => [child, peer].map(agent => ({ kind: 'child', id: agent.id, parentId: 'lead', path: agent.id, label: agent.id, depth: 1, mode: 'continuable', activity: 'running' })),
    resolveName: async (_sender, name) => name,
    async startActivation(request) { starts.push(request); return { name: 'worker', childId: 'child', result: Promise.resolve({}), dispose: async () => {} } },
    async sendMessage(sender, target, content) {
      if (target === 'other' && sender !== unrelated) throw new Error('native unauthorized target')
      if (state.sendFailure) throw new Error('native delivery failed')
      sends.push({ sender, target, content }); return `message-${sends.length}`
    },
    interrupt() {},
  }
  const llm = {
    listProviders: () => [{ id: 'mock', name: 'Mock' }, { id: 'empty', name: 'Empty' }],
    listModels: async provider => provider === 'empty' ? [] : [{ id: 'a', name: 'A' }, { id: 'b', name: 'B' }],
    resolveModelInfo: async (provider, model) => ({ id: model, provider, name: model }),
    async resolveCallConfig(config) {
      preflights.push(config)
      await state.beforePreflight?.()
      if (state.invalidModel) throw new Error('adapter rejected model')
      return config
    },
  }
  await ctx.plugin(c => {
    c.provide('agents', { list: () => [...agents.values()], get: id => agents.get(id) })
    c.provide('subagents', runtime)
    c.provide('llm', llm)
  })
  ctx.loader.builtins.routes = ModelSettings
  const settingsId = await ctx.loader.create({ id: 'routes', name: 'cordis:routes', config: state.settings })
  const settings = ctx.loader.resolve(settingsId)
  await settings.fiber.await()
  let entry, tool, fork, control
  if (startup) {
    const patch = parse(await readFile(new URL('../cordis.patch.yml', import.meta.url), 'utf8'), {
      customTags: [{ tag: 'tag:yaml.org,2002:js', resolve: __jsExpr => ({ __jsExpr }) }],
    })
    const declarations = [
      { id: 'tool-subagent', name: '@deepseek-ai/dsh-tool-subagent', config: { provider: 'spawn' } },
      { id: 'tool-subagent-fork', name: '@deepseek-ai/dsh-tool-subagent', config: { provider: 'fork', toolName: 'subagent_fork' } },
      { id: 'tool-subagent-control', name: '@deepseek-ai/dsh-tool-subagent-control', config: { interrupt: false } },
    ]
    for (const declaration of declarations) {
      await ctx.loader.create({ ...declaration, ...bundleEnabled ? patch.find(row => row.id === declaration.id) : {} })
    }
    if (bundleEnabled) {
      if (ctx.tools.get('subagent')) throw new Error('Startup dependency failed to order extension before native tools')
      for (const insert of patch.find(row => row.insert).insert) {
        await ctx.loader.create({ ...insert, config })
      }
      entry = ctx.loader.resolve('dsh-native-collab-ui')
    }
    tool = ctx.loader.resolve('tool-subagent').fiber
    fork = ctx.loader.resolve('tool-subagent-fork').fiber
    control = ctx.loader.resolve('tool-subagent-control').fiber
    await Promise.all([tool.await(), fork.await(), control.await()])
  } else {
    ctx.loader.builtins.collab = NativeCollab
    const id = await ctx.loader.create({ id: 'dsh-native-collab-ui', name: 'cordis:collab', config })
    entry = ctx.loader.resolve(id)
    await entry.fiber.await()
    tool = await ctx.plugin(Delegation, { provider: 'spawn', modelSelection: true, modelDiscovery: true })
    fork = await ctx.plugin(Delegation, { provider: 'fork', toolName: 'subagent_fork' })
    control = await ctx.plugin(Control, { interrupt: false })
  }
  const call = async (name, args, agent = parent, signal = new AbortController().signal) => {
    const batch = await ctx.tools.execute({ calls: [{ type: 'tool-call', id: `call-${++sequence}`, name, arguments: JSON.stringify(args) }], agent, signal })
    return batch.results[0].result
  }
  return {
    ctx, registry, sessionOf, parent, child, peer, unrelated, agents, starts, sends, preflights, state, runtime, entry, tool, fork, control, call,
    async setRoutes(patch) { await settings.update({ config: { ...settings.options.config, ...patch } }); await settings.fiber.await() },
    async update(patch) { await entry.update({ config: { ...entry.options.config, ...patch } }); await entry.fiber.await() },
  }
}
