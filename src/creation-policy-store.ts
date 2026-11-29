import { mkdir, readFile } from 'node:fs/promises'
import { dirname } from 'node:path'
import { withFileLock, writeFileAtomic } from '@deepseek-ai/dsh-atomic-write'
import { dshHomePath } from '@deepseek-ai/dsh-home-paths'

const UNAVAILABLE = 'Unable to confirm the user’s subagent creation restrictions'

/** Host-side preferences keyed by session ID, independent of the conversation log and profile config. */
export class CreationPolicyStore {
  private confirmed: ReadonlySet<string> | undefined
  private tail = Promise.resolve()

  constructor(private readonly path = dshHomePath('native-collab', 'creation-policy.json')) {}

  get snapshot(): ReadonlySet<string> | undefined { return this.confirmed }

  /** Must not interpret unavailable storage as permission to create. */
  requireSnapshot(): ReadonlySet<string> {
    if (!this.confirmed) throw new Error(UNAVAILABLE)
    return this.confirmed
  }

  async ready(): Promise<ReadonlySet<string>> {
    return this.confirmed ?? await this.refresh()
  }

  refresh(): Promise<ReadonlySet<string>> {
    return this.enqueue(async () => {
      try { return this.confirmed = await this.read() }
      catch (error) { this.confirmed = undefined; throw error }
    })
  }

  set(id: string, blocked: boolean, signal?: AbortSignal): Promise<ReadonlySet<string>> {
    return this.enqueue(async () => {
      signal?.throwIfAborted()
      await mkdir(dirname(this.path), { recursive: true, mode: 0o700 })
      return withFileLock(this.path, async () => {
        let latest: Set<string>
        try { latest = await this.read() }
        catch (error) { this.confirmed = undefined; throw error }
        signal?.throwIfAborted()
        if (latest.has(id) !== blocked) {
          if (blocked) latest.add(id)
          else latest.delete(id)
          await writeFileAtomic(this.path, JSON.stringify({ version: 1, blocked: [...latest].sort() }) + '\n', { mode: 0o600 })
        }
        // Publish only after the replacement succeeds. Cancellation cannot roll it back.
        return this.confirmed = latest
      }, { signal })
    })
  }

  private enqueue<T>(operation: () => Promise<T>): Promise<T> {
    const result = this.tail.then(operation)
    this.tail = result.then(() => {}, () => {})
    return result
  }

  private async read(): Promise<Set<string>> {
    let text: string
    try { text = await readFile(this.path, 'utf8') }
    catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') return new Set()
      throw new Error(UNAVAILABLE, { cause: error })
    }
    const value: unknown = JSON.parse(text)
    if (!value || typeof value !== 'object' || !('version' in value) || value.version !== 1
      || !('blocked' in value) || !Array.isArray(value.blocked)
      || !value.blocked.every(id => typeof id === 'string' && id.length > 0)) {
      throw new Error(UNAVAILABLE)
    }
    return new Set<string>(value.blocked)
  }
}
