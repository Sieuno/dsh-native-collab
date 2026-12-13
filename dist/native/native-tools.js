import { AsyncLocalStorage } from 'node:async_hooks';
import { ModelPolicy } from './model-policy.js';
import { MessagePolicy } from './messages.js';
import { DELEGATION_GUIDANCE, WAKE_GUIDANCE } from './guidance.js';
/** Adapt one official plugin scope, never the shared registry, runtime, or Session projection. */
export function nativeToolContext(ctx, kind, preferences, messages, onDispose) {
    const registry = ctx.tools;
    const models = new ModelPolicy(ctx, preferences);
    const reports = new AsyncLocalStorage();
    const definitions = new Map();
    let closed = false;
    const waitDisabled = () => !closed && preferences().disableWaitAgent;
    const decorate = (definition) => {
        definitions.set(definition, { execute: definition.execute, parameters: definition.parameters, description: definition.description, guidance: definition.guidance });
        const execute = definition.execute.bind(definition);
        if (kind === 'delegation' && (definition.name === 'subagent' || definition.name === 'list_subagent_models')) {
            definition.execute = (args, exec) => models.run(definition.name, args, exec, () => execute(args, exec));
        }
        else if (kind === 'control' && definition.name === 'wait_agent') {
            definition.execute = async (args, exec) => {
                if (waitDisabled())
                    throw new Error('wait_agent is disabled. If only delegated results remain, end the current turn and let completion notifications resume it.');
                return execute(args, exec);
            };
        }
        else if (definition.name === 'send_message') {
            const properties = definition.parameters.properties;
            if (!properties || typeof properties !== 'object')
                throw new Error('Unsupported native send_message schema');
            definition.parameters = { ...definition.parameters, properties: {
                    ...properties,
                    task_result: { type: 'boolean', description: 'True only for a completed-task report to your direct parent; exempts this send from the automatic wake allowance.' },
                } };
            definition.execute = (input, exec) => {
                const args = input !== null && typeof input === 'object' ? input : {};
                if (Object.hasOwn(args, 'delivery'))
                    throw new Error('send_message uses native steer delivery; omit delivery');
                if (args.task_result !== undefined && typeof args.task_result !== 'boolean')
                    throw new Error('task_result must be a boolean');
                return reports.run(args.task_result === true, () => execute(input, exec));
            };
            definition.description += ' Success confirms inbox acceptance, not processing or a reply.';
        }
    };
    const tools = new Proxy(registry, {
        get(target, key) {
            if (key === 'register')
                return (definition) => {
                    if (closed)
                        return target.register(definition);
                    decorate(definition);
                    if (definition.name !== 'send_message' && definition.name !== 'list_subagent_models')
                        return target.register(definition);
                    // Attach to the actual binding: PTC exposes only run_code at its root.
                    const control = definition.name === 'send_message';
                    return target.register(Object.assign(definition, { guidance: {
                            section: control ? 'native-collab:messages' : 'native-collab:delegation',
                            order: 'TOOL_SUBAGENT',
                            text: () => {
                                if (closed)
                                    return '';
                                if (control)
                                    return WAKE_GUIDANCE;
                                return preferences().modelSource === 'all'
                                    ? `${DELEGATION_GUIDANCE} Use list_subagent_models to discover registered providers.`
                                    : DELEGATION_GUIDANCE;
                            },
                        } }));
                };
            const value = Reflect.get(target, key);
            return typeof value === 'function' ? value.bind(target) : value;
        },
    });
    const overrides = { tools };
    if (kind === 'delegation') {
        overrides.get = models.scopedGet();
    }
    else {
        const native = ctx.subagents;
        overrides.subagents = new Proxy(native, {
            get(target, key) {
                if (key === 'sendMessage')
                    return (...args) => {
                        const [sender, targetId, , options] = args;
                        return messages.send(sender, targetId, reports.getStore() === true, options.signal, () => target.sendMessage(...args));
                    };
                const value = Reflect.get(target, key);
                return typeof value === 'function' ? value.bind(target) : value;
            },
        });
    }
    // Own context properties leave the original services and all other consumers untouched.
    const previous = Object.fromEntries(Object.keys(overrides).map(key => [key, Object.getOwnPropertyDescriptor(ctx, key)]));
    for (const [key, value] of Object.entries(overrides))
        Object.defineProperty(ctx, key, { value, configurable: true });
    const dispose = () => {
        if (closed)
            return;
        closed = true;
        for (const [definition, original] of definitions)
            Object.assign(definition, original);
        definitions.clear();
        for (const [key, descriptor] of Object.entries(previous)) {
            if (descriptor)
                Object.defineProperty(ctx, key, descriptor);
            else
                Reflect.deleteProperty(ctx, key);
        }
        ctx.emit('tools/change');
        onDispose();
    };
    ctx.effect(() => dispose, 'nativeCollab.toolContext()');
    return dispose;
}
