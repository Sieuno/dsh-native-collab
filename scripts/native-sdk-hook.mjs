import { registerHooks, createRequire } from 'node:module'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
const root = resolve(process.env.DSH_NATIVE_SDK ?? '.github/sdk/rc1')
const require = createRequire(resolve(root, 'package.json'))
// Resolve transitive peers from the importing package, not a stale workspace install.
const direct = require('./package.json').dependencies
let resolving = false
registerHooks({
  resolve(specifier, context, next) {
    if (!resolving && specifier.startsWith('@deepseek-ai/') && Object.hasOwn(direct, specifier.split('/', 2).join('/'))) {
      resolving = true
      try { return { url: pathToFileURL(require.resolve(specifier)).href, shortCircuit: true } }
      catch (error) { if (error.code !== 'MODULE_NOT_FOUND') throw error }
      finally { resolving = false }
    }
    return next(specifier, context)
  },
})
