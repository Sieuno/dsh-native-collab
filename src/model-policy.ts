import { AsyncLocalStorage } from 'node:async_hooks'
import type { Context } from '@deepseek-ai/cordis'
import type { ToolRunContext } from '@deepseek-ai/dsh-tools'
import type { Preferences } from './config.ts'
import type {} from '@deepseek-ai/dsh-llm'

interface ModelRoute { provider: string; model: string }

/** Only this delegation scope sees the explicit routes for the current call. */
export class ModelPolicy {
  private readonly current = new AsyncLocalStorage<ModelRoute[]>()

  constructor(private readonly ctx: Context, private readonly preferences: () => Preferences) {}

  scopedGet() {
    const get = this.ctx.get.bind(this.ctx)
    return (key: string, ...args: unknown[]) => {
      const service = Reflect.apply(get, this.ctx, [key, ...args])
      const routes = key === 'subagentModelSelection' && this.current.getStore()
      if (!routes) return service
      return { allowedRoutes: () => routes }
    }
  }

  async run<T>(name: string, input: unknown, exec: ToolRunContext, next: () => Promise<T>): Promise<T> {
    if (this.preferences().modelSource === 'native' || !input || typeof input !== 'object') return next()
    const { provider, model } = input as Record<string, unknown>
    // Leave implicit defaults, malformed fields and incomplete routes to DSH.
    if ((provider !== undefined && typeof provider !== 'string')
      || (model !== undefined && typeof model !== 'string')) return next()
    if (name !== 'list_subagent_models' && (!provider || !model)) return next()
    if (!exec.agent) throw new Error('Subagent model selection requires a calling agent')
    const llm = this.ctx.get('llm')
    if (!llm) throw new Error('All-model selection requires the LLM service')
    const providers = llm.listProviders()
    if (provider && !providers.some(p => p.id === provider)) {
      throw new Error(`LLM provider "${provider}" is not registered`)
    }
    let selected: ModelRoute[]
    if (provider && model) {
      // Exact IDs can be unadvertised; DSH still validates them with the adapter.
      selected = [{ provider, model }]
    } else if (provider) {
      const models = await llm.listModels(provider)
      selected = models.length ? models.map(item => ({ provider, model: item.id })) : [{ provider, model: '*' }]
    } else {
      // In provider discovery the native tool filters by provider only.
      selected = providers.map(item => ({ provider: item.id, model: '*' }))
    }
    exec.signal.throwIfAborted()
    return this.current.run(selected, next)
  }
}
