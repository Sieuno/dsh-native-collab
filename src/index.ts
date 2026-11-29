import { type Context, type Fiber } from '@deepseek-ai/cordis'
import type { SessionId } from '@deepseek-ai/dsh-session'
import { RemoteError, TypertRemoteService } from '@deepseek-ai/dsh-typert-protocol'
import { CreationPolicy } from './creation-policy.ts'
import { creationRemote } from './creation-remote.ts'
import * as delegation from '@deepseek-ai/dsh-tool-subagent'
import * as control from '@deepseek-ai/dsh-tool-subagent-control'
import type {} from '@deepseek-ai/cordis-plugin-loader'
import { Config, preferences } from './config.ts'
import type { Config as PreferencesConfig } from './config.ts'
import { MessagePolicy } from './messages.ts'
import { nativeToolContext } from './native-tools.ts'
import { assertNativeHost } from './host.ts'

declare module '@deepseek-ai/dsh-typert-protocol' {
  interface RemoteErrorDetailsMap { 'native-collab/owner-required': Record<string, never> }
}

declare module '@deepseek-ai/cordis' {
  interface Context { collabEnhancements: NativeCollab }
}

/** Preferences and scoped adapters over the installed official tools. Owns no Agents or Team state. */
export default class NativeCollab extends TypertRemoteService {
  static Config = Config
  static inject: string[] = []
  readonly enabled = true
  private readonly creation: CreationPolicy

  constructor(ctx: Context, config: PreferencesConfig) {
    super(ctx, 'collabEnhancements')
    assertNativeHost()
    this.creation = new CreationPolicy(ctx)
    const creation = this.creation
    ctx.inject(['typert'], scope => {
      const { package: name, descriptors: invocations } = creationRemote()
      // The protocol-only SDK contract omits this concrete Host registry method.
      const registry = scope.typert
      if (!('register' in registry) || typeof registry.register !== 'function') {
        throw new Error('Subagent creation controls require the Host Typert registry')
      }
      registry.register({ package: name, face: 'host', schemas: [], model: { services: [], events: [], objects: [] }, invocations })
    })
    const current = () => preferences(config)
    current()
    const messages = new MessagePolicy(ctx, current)
    const adapted = new WeakSet<Fiber>()
    const contexts = new Set<() => void>()
    const waitToolUpdates = new Set<() => void>()
    ctx.on('loader/volatile-update', paths => {
      if (!paths.some(path => path[0] === 'disableWaitAgent')) return
      for (const update of waitToolUpdates) update()
    })
    ctx.effect(() => () => {
      for (const dispose of contexts) dispose()
      contexts.clear()
    }, 'nativeCollab.nativeToolContexts()')
    ctx.on('internal/config', function (this: Fiber | null, first: unknown, next: () => unknown) {
      const raw = next()
      const fiber = this ?? first as Fiber | null
      const callback = fiber?.runtime?.callback
      if (!fiber || callback !== delegation.apply && callback !== control.apply) return raw
      const value = raw !== null && typeof raw === 'object' ? raw as Record<string, unknown> : {}
      const spawn = callback === delegation.apply && value.provider === 'spawn'
        && (value.toolName === undefined || value.toolName === 'subagent')
      const fork = callback === delegation.apply && value.provider === 'fork' && value.toolName === 'subagent_fork'
      if (!adapted.has(fiber)) {
        const release = () => { adapted.delete(fiber); contexts.delete(dispose) }
        const restore = callback === delegation.apply ? creation.protectDelegation(fiber.ctx) : undefined
        let adapt: (() => void) | undefined
        const dispose = () => { restore?.(); adapt?.(); release() }
        try {
          if (spawn || fork || callback === control.apply) {
            adapt = nativeToolContext(fiber.ctx, callback === delegation.apply ? 'delegation' : 'control', current, messages,
              callback === control.apply || spawn, waitToolUpdates, release)
          } else {
            fiber.ctx.effect(() => release, 'nativeCollab.delegationAdmission()')
          }
        } catch (error) { restore?.(); throw error }
        contexts.add(dispose)
        adapted.add(fiber)
      }
      return spawn ? { ...value, modelSelection: true, modelDiscovery: true } : raw
    }, { global: true, prepend: true })
  }

  /** Load the policy before the pinned native manager starts any new Agent or external backend. */
  prepareCreationAllowed(creatorChain: readonly SessionId[], signal: AbortSignal): Promise<void> {
    return this.creation.prepareAdmission(creatorChain, signal)
  }

  /** Internal admission check for the pinned native manager. No RPC exposes this method. */
  assertCreationAllowed(creatorChain: readonly SessionId[]): void {
    this.creation.assertAllowed(creatorChain)
  }

  readCreationPolicy(sessionId: SessionId, signal: AbortSignal) {
    this.assertOwner()
    return this.creation.read(sessionId, signal)
  }

  setCreationPolicy(sessionId: SessionId, blocked: boolean, signal: AbortSignal) {
    this.assertOwner()
    return this.creation.set(sessionId, blocked, signal)
  }

  private assertOwner() {
    if (this.ctx.invocation?.peer.principal.kind !== 'owner') {
      throw new RemoteError('native-collab/owner-required', 'Subagent creation policy is available only to the user', {})
    }
  }
}
