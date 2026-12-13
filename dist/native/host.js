import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const target = '0.3.0-rc.1';
export function assertNativeHost() {
    for (const name of ['subagent', 'tool-subagent', 'tool-subagent-control']) {
        const { version } = require(`@deepseek-ai/dsh-${name}/package.json`);
        if (version !== target)
            throw new Error(`Native collaboration requires DSH ${target}. Found ${name} ${version}.`);
    }
    const entry = require.resolve('@deepseek-ai/dsh-subagent');
    const digest = createHash('sha256').update(readFileSync(entry)).digest('hex');
    if (digest !== '08166fa893b8634cc4f1ff4554251aefb8bdd25623ae2479f950c31475745509') {
        throw new Error(`Unsupported DSH ${target} subagent implementation: ${digest}`);
    }
}
