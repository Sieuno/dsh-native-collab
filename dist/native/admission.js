/** Only the four startup methods run with this view. All other work, especially
 * restoration and disposal, runs on the original manager with its own state. */
function creationView(manager, policy) {
    let chain;
    function check() {
        if (!chain)
            throw new Error('Missing verified creation ancestry');
        policy.assertAllowed(chain);
    }
    return new Proxy(manager, {
        get(target, key) {
            if (key === 'ancestryForChild')
                return (parent) => {
                    const ancestry = target.ancestryForChild(parent);
                    chain = ancestry.ancestors;
                    return ancestry;
                };
            if (key === 'trackStartup')
                return (root, signal, start) => target.trackStartup(root, signal, async (tracked) => {
                    if (!chain)
                        throw new Error('Missing verified creation ancestry');
                    await policy.prepareAdmission(chain, tracked);
                    return start(tracked);
                });
            if (key === 'assertAdmitting')
                return (parent) => {
                    target.assertAdmitting(parent);
                    // The first check precedes ancestry resolution; later ones guard inbox and catalog commits.
                    if (chain)
                        check();
                };
            if (key === 'materialize')
                return (inputs) => {
                    check();
                    const start = inputs.start;
                    return target.materialize(start ? { ...inputs, start: signal => { check(); return start(signal); } } : inputs);
                };
            const value = Reflect.get(target, key);
            if (key === 'startLocal' || key === 'startExternal' || key === 'startLocalNamed' || key === 'startExternalNamed')
                return value;
            return typeof value === 'function' ? value.bind(target) : value;
        },
    });
}
/** Keep the original runtime, settings row and Typert endpoints. No prototype or file edits. */
export function installAdmission(ctx, policy) {
    const runtime = ctx.subagents;
    const key = 'startActivation';
    const previous = Object.getOwnPropertyDescriptor(runtime, key);
    const start = runtime.startActivation;
    function guarded(spec) {
        const view = new Proxy(this, {
            get(target, prop) {
                const value = Reflect.get(target, prop);
                if (prop === 'requireManager')
                    return () => creationView(Reflect.apply(value, target, []), policy);
                return value;
            },
        });
        return Reflect.apply(start, view, [spec]);
    }
    Object.defineProperty(runtime, key, { value: guarded, configurable: true, writable: true });
    return () => {
        if (Object.getOwnPropertyDescriptor(runtime, key)?.value !== guarded)
            return;
        if (previous)
            Object.defineProperty(runtime, key, previous);
        else
            Reflect.deleteProperty(runtime, key);
    };
}
