import { mkdir, readFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import { withFileLock, writeFileAtomic } from '@deepseek-ai/dsh-atomic-write';
import { dshHomePath } from '@deepseek-ai/dsh-home-paths';
const UNAVAILABLE = 'Unable to confirm the user’s subagent creation restrictions';
/** Host-side preferences keyed by session ID, independent of the conversation log and profile config. */
export class CreationPolicyStore {
    path;
    confirmed;
    tail = Promise.resolve();
    constructor(path = dshHomePath('native-collab', 'creation-policy.json')) {
        this.path = path;
    }
    get snapshot() { return this.confirmed; }
    /** Must not interpret unavailable storage as permission to create. */
    requireSnapshot() {
        if (!this.confirmed)
            throw new Error(UNAVAILABLE);
        return this.confirmed;
    }
    async ready() {
        return this.confirmed ?? await this.refresh();
    }
    refresh() {
        return this.enqueue(async () => {
            try {
                return this.confirmed = await this.read();
            }
            catch (error) {
                this.confirmed = undefined;
                throw error;
            }
        });
    }
    set(id, blocked, signal) {
        return this.enqueue(async () => {
            signal?.throwIfAborted();
            await mkdir(dirname(this.path), { recursive: true, mode: 0o700 });
            return withFileLock(this.path, async () => {
                let latest;
                try {
                    latest = await this.read();
                }
                catch (error) {
                    this.confirmed = undefined;
                    throw error;
                }
                signal?.throwIfAborted();
                if (latest.has(id) !== blocked) {
                    if (blocked)
                        latest.add(id);
                    else
                        latest.delete(id);
                    await writeFileAtomic(this.path, JSON.stringify({ version: 1, blocked: [...latest].sort() }) + '\n', { mode: 0o600 });
                }
                // Publish only after the replacement succeeds. Cancellation cannot roll it back.
                return this.confirmed = latest;
            }, { signal });
        });
    }
    enqueue(operation) {
        const result = this.tail.then(operation);
        this.tail = result.then(() => { }, () => { });
        return result;
    }
    async read() {
        let text;
        try {
            text = await readFile(this.path, 'utf8');
        }
        catch (error) {
            if (error.code === 'ENOENT')
                return new Set();
            throw new Error(UNAVAILABLE, { cause: error });
        }
        const value = JSON.parse(text);
        if (!value || typeof value !== 'object' || !('version' in value) || value.version !== 1
            || !('blocked' in value) || !Array.isArray(value.blocked)
            || !value.blocked.every(id => typeof id === 'string' && id.length > 0)) {
            throw new Error(UNAVAILABLE);
        }
        return new Set(value.blocked);
    }
}
