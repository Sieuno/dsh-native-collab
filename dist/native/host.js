import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const supported = ['0.3.0-rc.1', '0.3.0-rc.2', '0.3.0-rc.3', '0.3.0-rc.4'];
export function assertNativeHost() {
    const target = require('@deepseek-ai/dsh-subagent/package.json').version;
    if (!supported.includes(target))
        throw new Error(`Unsupported DSH subagent version: ${target}`);
    for (const name of ['tool-subagent', 'tool-subagent-control']) {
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
