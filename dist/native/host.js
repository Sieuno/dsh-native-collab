import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const rcDigest = '08166fa893b8634cc4f1ff4554251aefb8bdd25623ae2479f950c31475745509';
const forkStepDigest = 'ded844bd48afdaca9de825de865dcd86271451439ec3d52efa63fdbd71297154';
const liveFiberDigest = '071904d59b21a65ca9051a9708b1693ef516112e3ec92839872fbab6585af72f';
const supported = new Map([
    ['0.3.0-rc.1', rcDigest],
    ['0.3.0-rc.2', rcDigest],
    ['0.3.0-rc.3', rcDigest],
    ['0.3.0-rc.4', rcDigest],
    ['0.3.0-rc.5', rcDigest],
    ['0.4.0-alpha.1', 'a0d4b954b71408e099d59946f9e64b7520b3b9948d3316018a86e2f11eba037f'],
    ['0.4.0-alpha.2', forkStepDigest],
    ['0.4.0-alpha.3', forkStepDigest],
    ['0.4.0-rc.1', forkStepDigest],
    ['0.4.0-rc.2', forkStepDigest],
    ['0.4.1-alpha.1', liveFiberDigest],
    ['0.4.1-alpha.2', liveFiberDigest],
]);
export function assertNativeHost() {
    const target = require('@deepseek-ai/dsh-subagent/package.json').version;
    const expected = supported.get(target);
    if (!expected)
        throw new Error(`Unsupported DSH subagent version: ${target}`);
    for (const name of ['tool-subagent', 'tool-subagent-control']) {
        const { version } = require(`@deepseek-ai/dsh-${name}/package.json`);
        if (version !== target)
            throw new Error(`Native collaboration requires DSH ${target}. Found ${name} ${version}.`);
    }
    const entry = require.resolve('@deepseek-ai/dsh-subagent');
    const digest = createHash('sha256').update(readFileSync(entry)).digest('hex');
    if (digest !== expected) {
        throw new Error(`Unsupported DSH ${target} subagent implementation: ${digest}`);
    }
}
