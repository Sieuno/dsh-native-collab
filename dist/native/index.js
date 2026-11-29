import {} from '@deepseek-ai/cordis';
import { RemoteError, TypertRemoteService } from '@deepseek-ai/dsh-typert-protocol';
import { CreationPolicy } from './creation-policy.js';
import { creationRemote } from './creation-remote.js';
import * as delegation from '@deepseek-ai/dsh-tool-subagent';
import * as control from '@deepseek-ai/dsh-tool-subagent-control';
import { Config, preferences } from './config.js';
import { MessagePolicy } from './messages.js';
import { nativeToolContext } from './native-tools.js';
import { assertNativeHost } from './host.js';
/** Preferences and scoped adapters over the installed official tools. Owns no Agents or Team state. */
export default class NativeCollab extends TypertRemoteService {
    static Config = Config;
    static inject = [];
    enabled = true;
    creation;
    constructor(ctx, config) {
        super(ctx, 'collabEnhancements');
        assertNativeHost();
        this.creation = new CreationPolicy(ctx);
        const creation = this.creation;
        ctx.inject(['typert'], scope => {
            const { package: name, descriptors: invocations } = creationRemote();
            // The protocol-only SDK contract omits this concrete Host registry method.
            const registry = scope.typert;
            if (!('register' in registry) || typeof registry.register !== 'function') {
                throw new Error('Subagent creation controls require the Host Typert registry');
            }
            registry.register({ package: name, face: 'host', schemas: [], model: { services: [], events: [], objects: [] }, invocations });
        });
        const current = () => preferences(config);
        current();
        const messages = new MessagePolicy(ctx, current);
        const adapted = new WeakSet();
        const contexts = new Set();
        const waitToolUpdates = new Set();
        ctx.on('loader/volatile-update', paths => {
            if (!paths.some(path => path[0] === 'disableWaitAgent'))
                return;
            for (const update of waitToolUpdates)
                update();
        });
        ctx.effect(() => () => {
            for (const dispose of contexts)
                dispose();
            contexts.clear();
        }, 'nativeCollab.nativeToolContexts()');
        ctx.on('internal/config', function (first, next) {
            const raw = next();
            const fiber = this ?? first;
            const callback = fiber?.runtime?.callback;
            if (!fiber || callback !== delegation.apply && callback !== control.apply)
                return raw;
            const value = raw !== null && typeof raw === 'object' ? raw : {};
            const spawn = callback === delegation.apply && value.provider === 'spawn'
                && (value.toolName === undefined || value.toolName === 'subagent');
            const fork = callback === delegation.apply && value.provider === 'fork' && value.toolName === 'subagent_fork';
            if (!adapted.has(fiber)) {
                const release = () => { adapted.delete(fiber); contexts.delete(dispose); };
                const restore = callback === delegation.apply ? creation.protectDelegation(fiber.ctx) : undefined;
                let adapt;
                const dispose = () => { restore?.(); adapt?.(); release(); };
                try {
                    if (spawn || fork || callback === control.apply) {
                        adapt = nativeToolContext(fiber.ctx, callback === delegation.apply ? 'delegation' : 'control', current, messages, callback === control.apply || spawn, waitToolUpdates, release);
                    }
                    else {
                        fiber.ctx.effect(() => release, 'nativeCollab.delegationAdmission()');
                    }
                }
                catch (error) {
                    restore?.();
                    throw error;
                }
                contexts.add(dispose);
                adapted.add(fiber);
            }
            return spawn ? { ...value, modelSelection: true, modelDiscovery: true } : raw;
        }, { global: true, prepend: true });
    }
    /** Load the policy before the pinned native manager starts any new Agent or external backend. */
    prepareCreationAllowed(creatorChain, signal) {
        return this.creation.prepareAdmission(creatorChain, signal);
    }
    /** Internal admission check for the pinned native manager. No RPC exposes this method. */
    assertCreationAllowed(creatorChain) {
        this.creation.assertAllowed(creatorChain);
    }
    readCreationPolicy(sessionId, signal) {
        this.assertOwner();
        return this.creation.read(sessionId, signal);
    }
    setCreationPolicy(sessionId, blocked, signal) {
        this.assertOwner();
        return this.creation.set(sessionId, blocked, signal);
    }
    assertOwner() {
        if (this.ctx.invocation?.peer.principal.kind !== 'owner') {
            throw new RemoteError('native-collab/owner-required', 'Subagent creation policy is available only to the user', {});
        }
    }
}
