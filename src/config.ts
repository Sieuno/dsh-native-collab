import type { Volatile } from '@deepseek-ai/cordis'
import z from '@deepseek-ai/schemastery'
import { SETTINGS_LOCALES } from './settings-locale.ts'

export type ModelSource = 'native' | 'all'
export interface Config {
  modelSource: Volatile<ModelSource>
  teamRequestLimit: Volatile<number>
  disableWaitAgent: Volatile<boolean>
}

export const Config = z.object({
  modelSource: z.union(['native', 'all']).default('native').volatile(),
  teamRequestLimit: z.number().step(1).min(1).max(Number.MAX_SAFE_INTEGER).default(32).volatile(),
  disableWaitAgent: z.boolean().default(false).volatile(),
}).i18n(SETTINGS_LOCALES)

export interface Preferences {
  modelSource: ModelSource
  teamRequestLimit: number
  disableWaitAgent: boolean
}

export function preferences(config: Config): Preferences {
  const limit = config.teamRequestLimit.get()
  if (!Number.isSafeInteger(limit) || limit < 1) throw new Error('teamRequestLimit must be a positive safe integer')
  return {
    modelSource: config.modelSource.get(),
    teamRequestLimit: limit,
    disableWaitAgent: config.disableWaitAgent.get(),
  }
}
