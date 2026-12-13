import type { Context } from '@deepseek-ai/cordis'
import type { Agent } from '@deepseek-ai/dsh-agent'
import type { SessionId } from '@deepseek-ai/dsh-session'
import type { CreationPolicy } from './creation-policy.ts'

// Private rc.1 contracts. The entry fingerprint in host.ts pins these call sites.
type Start = (signal: AbortSignal) => Promise<unknown>
interface Manager {
  ancestryForChild(parent: Agent): { ancestors: SessionId[] }
  trackStartup(root: Agent, signal: AbortSignal, start: Start): Promise<unknown>
  assertAdmitting(parent: Agent): void
  materialize(inputs: { kind: string; start?: Start }): Promise<unknown>
}

/** Only the four startup methods run with this view. All other work, especially
 * restoration and disposal, runs on the original manager with its own state. */
function creationView(manager: Manager, policy: CreationPolicy): Manager {
  let chain: SessionId[] | undefined
  function check() {
    if (!chain) throw new Error('Missing verified creation ancestry')
    policy.assertAllowed(chain)
  }
  return new Proxy(manager, {
    get(target, key) {
      if (key === 'ancestryForChild') return (parent: Agent) => {
        const ancestry = target.ancestryForChild(parent)
        chain = ancestry.ancestors
        return ancestry
      }
      if (key === 'trackStartup') return (root: Agent, signal: AbortSignal, start: Start) =>
        target.trackStartup(root, signal, async tracked => {
          if (!chain) throw new Error('Missing verified creation ancestry')
          await policy.prepareAdmission(chain, tracked)
          return start(tracked)
        })
      if (key === 'assertAdmitting') return (parent: Agent) => {
        target.assertAdmitting(parent)
        // The first check precedes ancestry resolution; later ones guard inbox and catalog commits.
        if (chain) check()
      }
      if (key === 'materialize') return (inputs: Parameters<Manager['materialize']>[0]) => {
        check()
        const start = inputs.start
        return target.materialize(start ? { ...inputs, start: signal => { check(); return start(signal) } } : inputs)
      }
      const value = Reflect.get(target, key)
      if (key === 'startLocal' || key === 'startExternal' || key === 'startLocalNamed' || key === 'startExternalNamed') return value
      return typeof value === 'function' ? value.bind(target) : value
    },
  })
}

/** Keep the original runtime, settings row and Typert endpoints. No prototype or file edits. */
export function installAdmission(ctx: Context, policy: CreationPolicy) {
  const runtime = ctx.subagents
  const key = 'startActivation'
  const previous = Object.getOwnPropertyDescriptor(runtime, key)
  const start = runtime.startActivation
  function guarded(this: typeof runtime, spec: Parameters<typeof start>[0]) {
    const view = new Proxy(this, {
      get(target, prop) {
        const value = Reflect.get(target, prop)
        if (prop === 'requireManager') return () => creationView(Reflect.apply(value, target, []), policy)
        return value
      },
    })
    return Reflect.apply(start, view, [spec])
  }
  Object.defineProperty(runtime, key, { value: guarded, configurable: true, writable: true })
  return () => {
    if (Object.getOwnPropertyDescriptor(runtime, key)?.value !== guarded) return
    if (previous) Object.defineProperty(runtime, key, previous)
    else Reflect.deleteProperty(runtime, key)
  }
}
