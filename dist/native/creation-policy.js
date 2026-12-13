import { CreationPolicyStore } from './creation-policy-store.js';
export const CREATION_DENIED = '用户已禁止使用子代理，请按照和用户的约定或询问用户如何派发任务。';
const NOTICE = '用户已禁止新建子代理。';
const NOTICE_KEY = 'native-collab:subagent-creation';
const CREATION_TOOLS = new Set(['subagent', 'subagent_fork', 'subagent_oar']);
/** The user's per-session restrictions, owned by this Host plugin instance. */
export class CreationPolicy {
    ctx;
    known = new WeakMap();
    store = new CreationPolicyStore();
    closed = false;
    constructor(ctx) {
        this.ctx = ctx;
        ctx.effect(() => () => { this.closed = true; });
        // Warm the cache, but do not assume this effect finishes before a creation request.
        void this.store.ready().catch(error => {
            if (!this.closed)
                ctx.logger.warn('Could not load subagent creation policy', error);
        });
        ctx.on('tools/pre-execute', async (exec, next) => {
            if (exec.agent && CREATION_TOOLS.has(exec.name) && await this.denies(exec.agent, exec.signal)) {
                return { kind: 'deny', reason: CREATION_DENIED };
            }
            return next();
        }, { global: true, prepend: true });
        ctx.inject(['systemPrompt'], scope => {
            // Host runtime snapshots supersede the previous fact when the restriction is removed.
            scope.systemPrompt.context({
                name: NOTICE_KEY, order: scope.systemPrompt.getContextOrder('SUBAGENT_DELEGATION'), interpolate: false, required: true,
                text: ({ agent }) => agent && this.isBlocked(this.known.get(agent) ?? [agent.id]) ? NOTICE : '',
            });
            scope.on('system-prompt/assemble', async (_assembly, context, next) => {
                const { agent, signal } = context;
                // Request admission can refresh the fact synchronously after the first toggle.
                if (agent) {
                    try {
                        await this.store.ready();
                        if (agent.session.header.origin === 'subagent' && !this.known.has(agent))
                            await this.agentLineage(agent, signal);
                    }
                    catch {
                        signal?.throwIfAborted();
                    } // Storage or ancestry failures must not prevent reusing the child.
                }
                const result = await next();
                if (!agent)
                    return result;
                const text = this.isBlocked(this.known.get(agent) ?? [agent.id]) ? NOTICE : '';
                return { ...result, contexts: result.contexts.map(item => item.name === NOTICE_KEY ? { ...item, text } : item) };
            }, { global: true });
        });
    }
    /** Recheck at activation after the official tool's async route validation. */
    protectDelegation(ctx) {
        const native = ctx.subagents;
        const previous = Object.getOwnPropertyDescriptor(ctx, 'subagents');
        const guarded = new Proxy(native, {
            get: (target, key) => {
                if (key === 'startActivation')
                    return async (spec) => {
                        if (await this.denies(spec.parent, spec.signal))
                            throw new Error(CREATION_DENIED);
                        return target.startActivation(spec);
                    };
                const value = Reflect.get(target, key);
                return typeof value === 'function' ? value.bind(target) : value;
            },
        });
        Object.defineProperty(ctx, 'subagents', { value: guarded, configurable: true });
        let active = true;
        const restore = () => {
            if (!active)
                return;
            active = false;
            if (previous)
                Object.defineProperty(ctx, 'subagents', previous);
            else
                Reflect.deleteProperty(ctx, 'subagents');
        };
        try {
            ctx.effect(() => restore, 'nativeCollab.creationAdmission()');
        }
        catch (error) {
            restore();
            throw error;
        }
        return restore;
    }
    async read(sessionId, signal) {
        const lineage = await this.lineage(await this.header(sessionId, signal), signal);
        const saved = await this.store.refresh();
        signal?.throwIfAborted();
        return this.snapshot(lineage, saved);
    }
    async set(sessionId, blocked, signal) {
        const lineage = await this.lineage(await this.header(sessionId, signal), signal);
        signal?.throwIfAborted();
        if (this.closed)
            throw new Error('Subagent creation controls are unavailable');
        return this.snapshot(lineage, await this.store.set(sessionId, blocked, signal));
    }
    /** Await durable policy inside native startup before its synchronous admission checks. */
    async prepareAdmission(creatorChain, signal) {
        signal.throwIfAborted();
        await this.store.refresh();
        signal.throwIfAborted();
        this.assertAllowed(creatorChain);
    }
    /** Read-only final admission at a native creation boundary with verified ancestry. */
    assertAllowed(creatorChain) {
        const saved = this.store.requireSnapshot();
        if (creatorChain.some(id => saved.has(id)))
            throw new Error(CREATION_DENIED);
    }
    async denies(agent, signal) {
        signal.throwIfAborted();
        const saved = await this.store.refresh();
        signal.throwIfAborted();
        if (saved.size === 0)
            return false;
        if (saved.has(agent.id))
            return true;
        const lineage = await this.agentLineage(agent, signal);
        return lineage.some(id => this.store.requireSnapshot().has(id));
    }
    snapshot([id, ...ancestors], saved) {
        return { blocked: saved.has(id), inherited: ancestors.some(ancestor => saved.has(ancestor)) };
    }
    isBlocked(lineage) {
        const saved = this.store.snapshot;
        return saved !== undefined && lineage.some(id => saved.has(id));
    }
    async agentLineage(agent, signal) {
        const known = this.known.get(agent);
        if (known)
            return known;
        const lineage = await this.lineage(agent.session.header, signal);
        this.known.set(agent, lineage);
        return lineage;
    }
    async header(id, signal) {
        signal?.throwIfAborted();
        const live = this.ctx.get('agents')?.get(id);
        if (live)
            return live.session.header;
        const query = this.ctx.get('sessionQuery');
        if (!query)
            throw new Error('Subagent creation controls require Session Query');
        const observation = await query.observeSession(id, { signal, projectionMode: 'none' });
        try {
            return observation.header;
        }
        finally {
            observation[Symbol.dispose]();
        }
    }
    async lineage(header, signal) {
        const ids = new Set();
        for (;;) {
            signal?.throwIfAborted();
            if (ids.has(header.id))
                throw new Error('Invalid subagent creation ancestry');
            ids.add(header.id);
            // Ordinary conversation forks have a parentSession too, but own a new tree.
            if (header.origin !== 'subagent')
                return [...ids];
            if (!header.parentSession)
                throw new Error('Subagent creation ancestry has no parent');
            header = await this.header(header.parentSession, signal);
        }
    }
}
