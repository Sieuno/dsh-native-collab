import { modelSelectionProjectionDefinition } from '@deepseek-ai/dsh-agent'
import { ReasoningEffortId } from '@deepseek-ai/dsh-llm'
import { SessionAlreadyOwnedError, SessionPersistenceNotFoundError } from '@deepseek-ai/dsh-session-persistence'
import { RemoteError, TypertRemoteService, remoteErrorOf } from '@deepseek-ai/dsh-typert-protocol'
import { foldSubagentDescriptor } from '@deepseek-ai/dsh-subagent'
import { modelRemote } from './model-remote.mjs'

const unavailable = id => new RemoteError('subagent-model-preview/not-continuable',
  'Model selection requires an accepted, local continuable subagent session.', { sessionId: id })
const busy = id => new RemoteError('session/agent-busy', `Session "${id}" is changing runtime ownership. Try again.`, { sessionId: id })
const route = ({ provider, model, reasoningEffort }) => ({ provider, model,
  ...reasoningEffort === undefined ? {} : { reasoningEffort } })
const sameRoute = (a, b) => a?.provider === b.provider && a?.model === b.model && a?.reasoningEffort === b.reasoningEffort

async function validateSelection(ctx, input, signal) {
  const { provider, model } = input
  const selected = route({ ...input, reasoningEffort: input.reasoningEffort === undefined
    ? undefined : ReasoningEffortId(input.reasoningEffort) })
  const details = { provider, model }
  try {
    const llm = ctx.get('llm')
    if (llm === undefined || !llm.listProviders().some(item => item.id === provider)
      || !(await llm.listModels(provider)).some(item => item.id === model)) {
      throw new RemoteError('session/model-unavailable', 'Select an available model before sending a message.', details)
    }
    signal.throwIfAborted()
    await llm.resolveCallConfig(selected, signal)
    signal.throwIfAborted()
    return selected
  } catch (error) {
    signal.throwIfAborted()
    if (remoteErrorOf(error) !== undefined) throw error
    throw new RemoteError('session/model-unavailable', error instanceof Error ? error.message : String(error), details)
  }
}

/** Exact-version bridge. The manager must hold the same child lock as delivery and settlement. */
export async function accessChildModel(manager, request, signal, write) {
  const { childSessionId: id } = request
  const { ctx, host } = manager
  signal.throwIfAborted()
  const activation = manager.resident.get(id)
  if (activation !== undefined) {
    if (activation.kind !== 'local') throw unavailable(id)
    const agent = activation.handle.agent
    const session = agent.session
    const identity = host.identityOf(session)
    if (session.header.origin !== 'subagent' || session.header.parentSession === undefined
      || identity?.mode !== 'continuable' || identity.seq < session.inheritedEventCount) throw unavailable(id)
    if (!activation.accepted || activation.closing !== undefined || ctx.agents.get(id) !== agent) throw busy(id)
    if (!write) return { selection: agent.model.current() ?? null, asOfSeq: session.seq - 1 }
    const selected = await validateSelection(ctx, request, signal)
    signal.throwIfAborted()
    if (manager.resident.get(id) !== activation || activation.closing !== undefined || ctx.agents.get(id) !== agent) throw busy(id)
    manager.assertAdmitting(agent)
    // The native AgentModel records the next selection without changing an already-prepared step.
    agent.model.select(selected)
    return { selected, asOfSeq: session.seq - 1 }
  }
  // Never seize an attached Session from another owner or materialize a child just to change metadata.
  function assertUnattached() {
    signal.throwIfAborted()
    if (ctx.agents.get(id) !== undefined || ctx.get('sessions')?.get(id) !== undefined) throw busy(id)
  }
  assertUnattached()
  const persistence = manager.requirePersistence()
  async function open(access) {
    try { return await persistence.open(id, access, { signal }) }
    catch (error) {
      if (error instanceof SessionAlreadyOwnedError) throw busy(id)
      if (error instanceof SessionPersistenceNotFoundError) throw unavailable(id)
      throw error
    }
  }
  async function inspect(handle, expectedParent) {
    const { header, inheritedEventCount } = handle
    const parent = header.parentSession
    if (header.id !== id || header.origin !== 'subagent' || parent === undefined || parent === id
      || (expectedParent !== undefined && parent !== expectedParent)) throw unavailable(id)
    const { events } = await handle.read(0, undefined, { signal })
    const descriptor = foldSubagentDescriptor(events.slice(inheritedEventCount))
    if (descriptor?.mode !== 'continuable') throw unavailable(id)
    const listed = await manager.requireSessionQuery().inspectSession(parent,
      session => host.catalogOf(session).some(entry => entry.id === id && entry.mode === 'continuable'), signal)
    if (!listed) throw unavailable(id)
    assertUnattached()
    return { header, events, descriptor }
  }
  function recordedSelection(header, events) {
    const fold = modelSelectionProjectionDefinition
    const state = events.reduce((state, event) => fold.apply(state, event), fold.init(header))
    return fold.wire.view(state).next
  }

  let parent
  {
    // A write open may publish a historical format migration. Authorize using
    // only read access, and release the reader before claiming a write lease.
    await using reader = await open('read')
    const { header, events, descriptor } = await inspect(reader)
    if (!write) {
      const initial = descriptor.agentProvider && descriptor.agentModel ? route({
        provider: descriptor.agentProvider, model: descriptor.agentModel, reasoningEffort: descriptor.agentReasoningEffort,
      }) : null
      return { selection: recordedSelection(header, events) ?? initial, asOfSeq: events.length - 1 }
    }
    parent = header.parentSession
  }
  const selected = await validateSelection(ctx, request, signal)
  assertUnattached()
  await using writer = await open('write')
  assertUnattached()
  const { header, events } = await inspect(writer, parent)
  if (sameRoute(recordedSelection(header, events), selected)) return { selected, asOfSeq: events.length - 1 }
  await writer.append([{ type: 'model/selection', data: selected, seq: events.length, time: Date.now() }], { signal })
  // Once appended, cancellation must not interrupt the durability barrier or release of ownership.
  await writer.flush()
  return { selected, asOfSeq: events.length }
}

/** Register the owner-only transport inside the manager's lifetime. */
export function installModelPreviewRemote(ctx, manager) {
  ctx.plugin(class extends TypertRemoteService {
    constructor(scope) {
      super(scope, 'subagentModelPreview')
      scope.inject(['typert'], owner => {
        const { package: name, descriptors: invocations } = modelRemote()
        owner.typert.register({ package: name, face: 'host', schemas: [], model: { services: [], events: [], objects: [] }, invocations })
      })
    }
    readModel(request, signal) { return this.invokeModel(request, signal, false) }
    selectModel(request, signal) { return this.invokeModel(request, signal, true) }
    invokeModel(request, signal, write) {
      if (this.ctx.invocation?.peer.principal.kind !== 'owner') {
        throw new RemoteError('subagent-model-preview/owner-required', 'Only the user can change or inspect a subagent model selection.', {})
      }
      return manager.selectPreviewModel(request, signal, write)
    }
  })
}
