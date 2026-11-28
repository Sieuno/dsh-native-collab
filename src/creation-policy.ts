import type { Context } from '@deepseek-ai/cordis'
import type { Agent } from '@deepseek-ai/dsh-agent'
import type { SessionHeader, SessionId } from '@deepseek-ai/dsh-session'
import type {} from '@deepseek-ai/dsh-session-query'
import type {} from '@deepseek-ai/dsh-subagent'
import type {} from '@deepseek-ai/dsh-system-prompt'
import type {} from '@deepseek-ai/dsh-tools'

export const CREATION_DENIED = '用户已禁止使用子代理，请按照和用户的约定或询问用户如何派发任务。'
const NOTICE = '用户已禁止新建子代理。'
const NOTICE_KEY = 'native-collab:subagent-creation'
const CREATION_TOOLS = new Set(['subagent', 'subagent_fork', 'subagent_oar'])

/** The user's per-session restrictions, owned by this Host plugin instance. */
export class CreationPolicy {
  private readonly blocked = new Set<SessionId>()
  private readonly known = new WeakMap<Agent, readonly SessionId[]>()
  private closed = false

  constructor(private readonly ctx: Context) {
    ctx.effect(() => () => { this.closed = true; this.blocked.clear() })
    ctx.on('tools/pre-execute', async (exec, next) => {
      if (exec.agent && CREATION_TOOLS.has(exec.name) && await this.denies(exec.agent, exec.signal)) {
        return { kind: 'deny', reason: CREATION_DENIED }
      }
      return next()
    }, { global: true, prepend: true })
    ctx.inject(['systemPrompt'], scope => {
      // Host runtime snapshots supersede the previous fact when the restriction is removed.
      scope.systemPrompt.context({
        name: NOTICE_KEY, order: scope.systemPrompt.getContextOrder('SUBAGENT_DELEGATION'), interpolate: false, required: true,
        text: ({ agent }) => agent && this.isBlocked(this.known.get(agent) ?? [agent.id]) ? NOTICE : '',
      })
      scope.on('system-prompt/assemble', async (_assembly, context, next) => {
        const { agent, signal } = context
        // Request admission can refresh the fact synchronously after the first toggle.
        if (agent?.session.header.origin === 'subagent' && !this.known.has(agent)) {
          try { await this.agentLineage(agent, signal) }
          catch { signal?.throwIfAborted() } // An unavailable ancestor must not prevent reusing the child.
        }
        const result = await next()
        if (!agent) return result
        const text = this.isBlocked(this.known.get(agent) ?? [agent.id]) ? NOTICE : ''
        return { ...result, contexts: result.contexts.map(item => item.name === NOTICE_KEY ? { ...item, text } : item) }
      }, { global: true })
    })
  }

  /** Recheck at activation after the official tool's async route validation. */
  protectDelegation(ctx: Context): () => void {
    const native = ctx.subagents
    const previous = Object.getOwnPropertyDescriptor(ctx, 'subagents')
    const guarded = new Proxy(native, {
      get: (target, key) => {
        if (key === 'startActivation') return async (spec: Parameters<typeof native.startActivation>[0]) => {
          if (await this.denies(spec.parent, spec.signal)) throw new Error(CREATION_DENIED)
          return target.startActivation(spec)
        }
        const value = Reflect.get(target, key)
        return typeof value === 'function' ? value.bind(target) : value
      },
    })
    Object.defineProperty(ctx, 'subagents', { value: guarded, configurable: true })
    let active = true
    const restore = () => {
      if (!active) return
      active = false
      if (previous) Object.defineProperty(ctx, 'subagents', previous)
      else Reflect.deleteProperty(ctx, 'subagents')
    }
    try { ctx.effect(() => restore, 'nativeCollab.creationAdmission()') }
    catch (error) { restore(); throw error }
    return restore
  }

  async read(sessionId: SessionId, signal?: AbortSignal): Promise<{ blocked: boolean; inherited: boolean }> {
    return this.snapshot(await this.lineage(await this.header(sessionId, signal), signal))
  }

  async set(sessionId: SessionId, blocked: boolean, signal?: AbortSignal): Promise<{ blocked: boolean; inherited: boolean }> {
    const lineage = await this.lineage(await this.header(sessionId, signal), signal)
    signal?.throwIfAborted()
    if (this.closed) throw new Error('Subagent creation controls are unavailable')
    if (blocked) this.blocked.add(sessionId)
    else this.blocked.delete(sessionId)
    return this.snapshot(lineage)
  }

  /** Read-only admission at a native creation boundary with verified ancestry. */
  assertAllowed(creatorChain: readonly SessionId[]): void {
    if (this.isBlocked(creatorChain)) throw new Error(CREATION_DENIED)
  }

  async denies(agent: Agent, signal: AbortSignal): Promise<boolean> {
    if (this.blocked.size === 0) return false
    if (this.blocked.has(agent.id)) return true
    return this.isBlocked(await this.agentLineage(agent, signal))
  }

  private snapshot([id, ...ancestors]: readonly SessionId[]) {
    return { blocked: this.blocked.has(id!), inherited: this.isBlocked(ancestors) }
  }

  private isBlocked(lineage: readonly SessionId[]): boolean {
    return lineage.some(id => this.blocked.has(id))
  }

  private async agentLineage(agent: Agent, signal?: AbortSignal): Promise<readonly SessionId[]> {
    const known = this.known.get(agent)
    if (known) return known
    const lineage = await this.lineage(agent.session.header, signal)
    this.known.set(agent, lineage)
    return lineage
  }

  private async header(id: SessionId, signal?: AbortSignal): Promise<SessionHeader> {
    signal?.throwIfAborted()
    const live = this.ctx.get('agents')?.get(id)
    if (live) return live.session.header
    const query = this.ctx.get('sessionQuery')
    if (!query) throw new Error('Subagent creation controls require Session Query')
    return query.inspectSession(id, session => session.header, signal)
  }

  private async lineage(header: SessionHeader, signal?: AbortSignal): Promise<readonly SessionId[]> {
    const ids = new Set<SessionId>()
    for (;;) {
      signal?.throwIfAborted()
      if (ids.has(header.id)) throw new Error('Invalid subagent creation ancestry')
      ids.add(header.id)
      // Ordinary conversation forks have a parentSession too, but own a new tree.
      if (header.origin !== 'subagent') return [...ids]
      if (!header.parentSession) throw new Error('Subagent creation ancestry has no parent')
      header = await this.header(header.parentSession, signal)
    }
  }
}
