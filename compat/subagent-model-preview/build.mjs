import { copyFile, mkdir, readdir, readFile, writeFile } from 'node:fs/promises'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { patchHost, HOST_PACKAGE, HOST_TARGET } from './patch-host.mjs'
import { patchClient, PREVIEW_CLIENT_PACKAGE } from './patch-client.mjs'
import { modelRemote } from './model-remote.mjs'

export const BUNDLE_PACKAGE = '@sieuno/dsh-subagent-model-preview-bundle'
const here = dirname(fileURLToPath(import.meta.url))
const officialHost = '@deepseek-ai/dsh-subagent'
const officialClient = '@deepseek-ai/dsh-client-ui-model-selection'
const common = { version: '0.0.0', private: true, type: 'module', license: 'MIT', engines: { node: '>=24.9.0', dsh: `=${HOST_TARGET}` } }
const readManifest = async (directory, name) => {
  const manifest = JSON.parse(await readFile(join(directory, 'package.json'), 'utf8'))
  if (manifest.name !== name || manifest.version !== HOST_TARGET) throw new Error(`Expected ${name}@${HOST_TARGET}`)
  return manifest
}
const copyLocales = async (from, to) => {
  await mkdir(join(to, 'locale'))
  for (const entry of await readdir(join(from, 'locale'), { withFileTypes: true })) {
    if (entry.isFile() && /^[a-z]+(?:-[A-Z]+)?\.json$/.test(entry.name)) {
      await copyFile(join(from, 'locale', entry.name), join(to, 'locale', entry.name))
    }
  }
}

/** Build only into a new directory, using independently installed exact npm package inputs. */
export async function buildPreview({ hostDir, clientDir, out }) {
  const host = await readManifest(hostDir, officialHost)
  const ui = await readManifest(clientDir, officialClient)
  const hostText = patchHost(await readFile(join(hostDir, 'lib/index.js')))
  const clientText = patchClient(await readFile(join(clientDir, 'lib/client.js')), modelRemote.toString())
  const bundlePatch = await readFile(join(here, 'cordis.patch.yml'))
  await mkdir(out)
  const packages = join(out, 'node_modules', '@sieuno')
  await mkdir(packages, { recursive: true })
  const make = async (name, fields) => {
    const dir = join(packages, name.split('/')[1])
    await mkdir(dir)
    await writeFile(join(dir, 'package.json'), JSON.stringify({ name, ...common, ...fields }, null, 2) + '\n')
    return dir
  }
  const hostPackage = await make(HOST_PACKAGE, {
    description: `Opt-in model-selection overlay for the official DSH ${HOST_TARGET} subagent Host`,
    exports: { '.': './index.mjs', './typert': './typert.mjs', './locale/*.json': './locale/*.json', './package.json': './package.json' },
    dependencies: host.dependencies,
    peerDependencies: { ...host.peerDependencies, [officialHost]: HOST_TARGET },
    peerDependenciesMeta: host.peerDependenciesMeta,
  })
  await writeFile(join(hostPackage, 'index.mjs'), hostText)
  for (const name of ['model-host.mjs', 'model-remote.mjs']) await copyFile(join(here, name), join(hostPackage, name))
  await writeFile(join(hostPackage, 'typert.mjs'), `import { TYPERT as original } from '${officialHost}/typert'\nexport const TYPERT = { ...original, package: '${HOST_PACKAGE}' }\n`)
  await copyFile(join(hostDir, 'LICENSE'), join(hostPackage, 'LICENSE'))
  await copyLocales(hostDir, hostPackage)
  const clientPackage = await make(PREVIEW_CLIENT_PACKAGE, {
    description: `Opt-in overlay of the official DSH ${HOST_TARGET} model chooser`,
    exports: { '.': './index.mjs', './client': './client.js', './locale/*.json': './locale/*.json', './package.json': './package.json' },
    dsh: { client: { ...ui.dsh.client, inject: [...new Set([...ui.dsh.client.inject,
      '@deepseek-ai/dsh-client-ui-conversation', '@deepseek-ai/dsh-client-ui-session', '@deepseek-ai/dsh-client-ui-primitives'])] } },
    peerDependencies: { [officialClient]: HOST_TARGET },
  })
  await writeFile(join(clientPackage, 'index.mjs'), 'export function apply() {}\n')
  await writeFile(join(clientPackage, 'client.js'), clientText)
  await copyFile(join(clientDir, 'LICENSE'), join(clientPackage, 'LICENSE'))
  await copyLocales(clientDir, clientPackage)
  const bundlePackage = await make(BUNDLE_PACKAGE, {
    description: `Local, reversible model-selection overlay for DSH ${HOST_TARGET} Web Profiles`,
    exports: { './package.json': './package.json', './cordis.patch.yml': './cordis.patch.yml' },
    dsh: { bundle: { patch: './cordis.patch.yml' } },
  })
  await writeFile(join(bundlePackage, 'cordis.patch.yml'), bundlePatch)
  return { hostPackage, clientPackage, bundlePackage }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2)
  if (args.length !== 3) throw new Error('Usage: node compat/subagent-model-preview/build.mjs <official-subagent-directory> <official-model-chooser-directory> <new-output-directory>')
  const [hostDir, clientDir, out] = args.map(value => resolve(value))
  const result = await buildPreview({ hostDir, clientDir, out })
  console.log(`Generated ${HOST_TARGET} local-only overlay packages:\n${Object.values(result).join('\n')}`)
}
