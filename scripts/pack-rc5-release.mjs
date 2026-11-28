import { createHash } from 'node:crypto'
import { spawnSync } from 'node:child_process'
import { cp, glob, lstat, mkdir, readFile, readdir, writeFile } from 'node:fs/promises'
import { basename, dirname, join, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import { gzipSync } from 'node:zlib'
import { buildPreview } from '../compat/subagent-model-preview/build.mjs'
import { HOST_PACKAGE, HOST_TARGET } from '../compat/subagent-model-preview/patch-host.mjs'
import { PREVIEW_CLIENT_PACKAGE } from '../compat/subagent-model-preview/patch-client.mjs'
import { validatePackage } from './native-package.mjs'

const root = fileURLToPath(new URL('..', import.meta.url))
const overlays = [HOST_PACKAGE, PREVIEW_CLIENT_PACKAGE]
const overlayPatch = 'rc5-model-preview.patch.yml'
const inputs = [
  ['dsh-subagent', 'ZuQK0hMB23fimxN+fmpzn4XE6cKYU2QxALxD08bCXNm9ZUooE+ohrr/DBfa3aEuEFQ4rlVDhLoMLyLRHMScYuA=='],
  ['dsh-client-ui-model-selection', 'DxJvcYU/ZZ/wPhyN7oOmsovj4AXMTxMDy7L5PlGZTcaMSPy0cO4UaPMUAxyEdKJAng0/7gt702Pc3Lb31HlX7A=='],
]

function unpack(file, to) {
  // Input bytes are first checked against the pinned registry integrity.
  const result = spawnSync(process.platform === 'win32' ? 'tar.exe' : 'tar', ['-xzf', file, '-C', to], { stdio: 'inherit' })
  if (result.error) throw result.error
  if (result.status !== 0) throw new Error(`Failed to extract pinned npm input: ${basename(file)}`)
}

async function prepareInput(work, [name, digest], offlineInputDir) {
  const filename = `${name}-${HOST_TARGET}.tgz`
  const url = `https://registry.npmjs.org/@deepseek-ai/${name}/-/${filename}`
  let bytes
  if (offlineInputDir) bytes = await readFile(join(offlineInputDir, filename))
  else {
    const response = await fetch(url, { redirect: 'error', signal: AbortSignal.timeout(30_000) })
    if (!response.ok) throw new Error(`Cannot download ${name}@${HOST_TARGET}: HTTP ${response.status}`)
    bytes = Buffer.from(await response.arrayBuffer())
  }
  if (createHash('sha512').update(bytes).digest('base64') !== digest) throw new Error(`Wrong npm integrity for ${name}@${HOST_TARGET}`)
  const archive = join(work, filename), directory = join(work, name)
  await writeFile(archive, bytes, { flag: 'wx' })
  await mkdir(directory)
  unpack(archive, directory)
  return join(directory, 'package')
}

/** Fixed ustar metadata and sorted regular files; no host paths, symlinks or timestamps. */
export async function archivePackage(directory) {
  const files = []
  async function collect(path = '') {
    for (const entry of await readdir(join(directory, path), { withFileTypes: true })) {
      const relative = path ? `${path}/${entry.name}` : entry.name
      if (entry.isDirectory()) await collect(relative)
      else if (entry.isFile()) files.push(relative)
      else throw new Error(`Refusing non-regular package entry: ${relative}`)
    }
  }
  await collect()
  const blocks = []
  for (const path of files.sort()) {
    const data = await readFile(join(directory, path))
    const header = Buffer.alloc(512)
    const put = (value, offset, length) => {
      if (Buffer.byteLength(value) > length) throw new Error(`Invalid ustar field for ${path}`)
      header.write(value, offset, length, 'utf8')
    }
    const octal = (value, offset, length) => put(value.toString(8).padStart(length - 1, '0') + '\0', offset, length)
    const entry = `package/${path}`
    const split = Buffer.byteLength(entry) > 100 ? entry.lastIndexOf('/') : -1
    put(entry.slice(split + 1), 0, 100)
    if (split >= 0) put(entry.slice(0, split), 345, 155)
    octal(0o644, 100, 8); octal(0, 108, 8); octal(0, 116, 8)
    octal(data.length, 124, 12); octal(0, 136, 12)
    header.fill(0x20, 148, 156)
    put('0', 156, 1); put('ustar\0', 257, 6); put('00', 263, 2)
    put(header.reduce((sum, byte) => sum + byte, 0).toString(8).padStart(6, '0') + '\0 ', 148, 8)
    blocks.push(header, data, Buffer.alloc((512 - data.length % 512) % 512))
  }
  return gzipSync(Buffer.concat([...blocks, Buffer.alloc(1024)]), { level: 9 })
}

export async function packRelease(outputDir, offlineInputDir) {
  if (resolve('.') !== resolve(root)) throw new Error('Run the combined release packer from the repository root')
  await validatePackage()
  const manifest = JSON.parse(await readFile(join(root, 'package.json'), 'utf8'))
  if (manifest.name !== '@sieuno/dsh-native-collab' || !/^\d+\.\d+\.\d+$/.test(manifest.version)) throw new Error('Expected a stable release manifest')
  const work = join(outputDir, '.work'), stage = join(work, 'package')
  await mkdir(outputDir) // Never overwrite an earlier package or its evidence.
  await mkdir(work)
  await mkdir(stage)
  const [hostDir, clientDir] = await Promise.all(inputs.map(input => prepareInput(work, input, offlineInputDir)))
  const { hostPackage, clientPackage, bundlePackage } = await buildPreview({ hostDir, clientDir, out: join(work, 'overlay') })
  for (const pattern of manifest.files) {
    let count = 0
    for await (const file of glob(pattern, { cwd: root })) {
      const source = join(root, file), destination = join(stage, file)
      if (!(await lstat(source)).isFile()) throw new Error(`Invalid source package member: ${file}`)
      await mkdir(dirname(destination), { recursive: true })
      await cp(source, destination, { force: false, errorOnExist: true })
      count++
    }
    if (!count) throw new Error(`Empty publish whitelist pattern: ${pattern}`)
  }
  for (const [index, source] of [hostPackage, clientPackage].entries()) {
    const destination = join(stage, 'node_modules', ...overlays[index].split('/'))
    await mkdir(dirname(destination), { recursive: true })
    await cp(source, destination, { recursive: true, force: false, errorOnExist: true })
  }
  await cp(join(bundlePackage, 'cordis.patch.yml'), join(stage, overlayPatch), { force: false, errorOnExist: true })
  delete manifest.private
  delete manifest.scripts
  delete manifest.devDependencies
  manifest.dsh.bundle.patch = ['./cordis.patch.yml', `./${overlayPatch}`]
  manifest.files.push(overlayPatch)
  manifest.exports[`./${overlayPatch}`] = `./${overlayPatch}`
  manifest.dependencies = Object.fromEntries(overlays.map(name => [name, '0.0.0']))
  manifest.bundledDependencies = overlays
  await writeFile(join(stage, 'package.json'), JSON.stringify(manifest, null, 2) + '\n', { flag: 'wx' })
  const artifact = join(outputDir, `sieuno-dsh-native-collab-${manifest.version}.tgz`)
  const bytes = await archivePackage(stage)
  await writeFile(artifact, bytes, { flag: 'wx' })
  return { artifact, bytes: bytes.length, sha256: createHash('sha256').update(bytes).digest('hex') }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [out, inputsDir, ...extra] = process.argv.slice(2)
  if (!out || extra.length) throw new Error('Usage: node scripts/pack-rc5-release.mjs <new-output-dir> [trusted-npm-tarball-input-dir]')
  if (resolve(out) === resolve(root) || resolve(out).startsWith(resolve(root, '.git') + sep)) throw new Error('Unsafe output path')
  console.log(JSON.stringify(await packRelease(resolve(out), inputsDir && resolve(inputsDir))))
}
