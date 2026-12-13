import { createHash } from 'node:crypto'
import { cp, glob, lstat, mkdir, readFile, readdir, writeFile } from 'node:fs/promises'
import { dirname, join, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import { gzipSync } from 'node:zlib'
import { validatePackage } from './native-package.mjs'

const root = fileURLToPath(new URL('..', import.meta.url))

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

export async function packRelease(outputDir) {
  if (resolve('.') !== resolve(root)) throw new Error('Run the release packer from the repository root')
  await validatePackage()
  const manifest = JSON.parse(await readFile(join(root, 'package.json'), 'utf8'))
  if (manifest.name !== '@sieuno/dsh-native-collab' || !/^\d+\.\d+\.\d+$/.test(manifest.version)) throw new Error('Expected a stable release manifest')
  const work = join(outputDir, '.work'), stage = join(work, 'package')
  await mkdir(outputDir) // Never overwrite an earlier package or its evidence.
  await mkdir(work)
  await mkdir(stage)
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
  delete manifest.private
  delete manifest.scripts
  delete manifest.devDependencies
  await writeFile(join(stage, 'package.json'), JSON.stringify(manifest, null, 2) + '\n', { flag: 'wx' })
  const artifact = join(outputDir, `sieuno-dsh-native-collab-${manifest.version}.tgz`)
  const bytes = await archivePackage(stage)
  await writeFile(artifact, bytes, { flag: 'wx' })
  return { artifact, bytes: bytes.length, sha256: createHash('sha256').update(bytes).digest('hex') }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [out, ...extra] = process.argv.slice(2)
  if (!out || extra.length) throw new Error('Usage: node scripts/pack-release.mjs <new-output-dir>')
  if (resolve(out) === resolve(root) || resolve(out).startsWith(resolve(root, '.git') + sep)) throw new Error('Unsafe output path')
  console.log(JSON.stringify(await packRelease(resolve(out))))
}
