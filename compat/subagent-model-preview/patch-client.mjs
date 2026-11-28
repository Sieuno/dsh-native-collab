import { createHash } from 'node:crypto'
import { Script } from 'node:vm'

export const PREVIEW_CLIENT_PACKAGE = '@sieuno/dsh-client-ui-model-selection-preview'
export const UPSTREAM_CLIENT_SHA256 = '92284b7f585e8252e29b8079279ef8d8584a710592498cc9e1f85133e0d2da05'
const upstreamPackage = '@deepseek-ai/dsh-client-ui-model-selection'

function replaceExactly(source, before, after, count = 1) {
  const spans = source.split(before)
  if (spans.length !== count + 1) {
    throw new Error(`Pinned selector patch anchor mismatch (${spans.length - 1}/${count}): ${before}`)
  }
  return spans.join(after)
}

/** Patch only the published rc.5 /client artifact. Nothing is loaded at build time. */
export function patchClient(source, remoteFactorySource) {
  if (typeof source !== 'string' && !(source instanceof Uint8Array)) {
    throw new TypeError('Expected exact npm rc.5 lib/client.js bytes or UTF-8 text')
  }
  const bytes = Buffer.from(source)
  const hash = createHash('sha256').update(bytes).digest('hex')
  if (hash !== UPSTREAM_CLIENT_SHA256) {
    throw new Error(`Unsupported selector artifact SHA-256 ${hash}; expected ${UPSTREAM_CLIENT_SHA256} (published npm rc.5 lib/client.js)`)
  }
  if (typeof remoteFactorySource !== 'string' || !/^function\s+modelRemote\s*\(/.test(remoteFactorySource.trim())) {
    throw new TypeError('Expected the shared function modelRemote() JavaScript source')
  }
  const factory = remoteFactorySource.trim()
  new Script(`(${factory})`, { filename: 'model-remote-factory.js' })

  let code = bytes.toString('utf8')
  const patch = (before, after, count) => { code = replaceExactly(code, before, after, count) }

  // The Loader takes the manifest name, not a first-party alias. Rewrite its registration
  // and CSS ownership (not the CSS text), so the replacement's unload owns its styles.
  patch(upstreamPackage, PREVIEW_CLIENT_PACKAGE, 3)
  patch('\n//# sourceMappingURL=client.js.map', '')

  // Keep ordinary input untouched and route only eligible children through the extra namespace.
  // The child directory uses Host receipts; the native projection only invalidates a read.
  patch('function apply(ctx){', `
const previewRemoteFactory = (${factory});
function previewAddress(sessions, sessionId) {
  return sessions.binding(sessionId)?.session.getSnapshot().subagent?.address ?? sessions.subagentAddress(sessionId);
}
function previewCanSelect(sessions, sessionId, preview) {
  const address = previewAddress(sessions, sessionId);
  if (address === undefined) return true;
  const snapshot = sessions.binding(sessionId)?.session.getSnapshot();
  return address.mode === 'continuable' && address.childSessionId === sessionId
    && snapshot?.openState === 'open' && !snapshot.removed
    && preview.transport !== undefined;
}
function previewChildState(ctx, binding, preview) {
  const { sessionId, session } = binding;
  let authoritative, readError = null, pending, epoch = 0, notify;
  let poll, watchingWindow = false, wasChild = false, wasAvailable = false;
  const seats = new Set();
  const isChild = () => previewAddress(ctx.sessions, sessionId) !== undefined;
  const available = () => isChild() && previewCanSelect(ctx.sessions, sessionId, preview);
  function accept(seq, selection) {
    // The native cold projection may count synthetic turn closers. Only
    // compare cursors from the preview Host with other preview Host cursors.
    if (!Number.isSafeInteger(seq) || seq < -1 || selection === undefined
      || (authoritative && seq <= authoritative.seq)) return false;
    const old = authoritative?.selection;
    const changed = authoritative === undefined || old?.provider !== selection?.provider
      || old?.model !== selection?.model || old?.reasoningEffort !== selection?.reasoningEffort;
    authoritative = { seq, selection };
    readError = null;
    return changed;
  }
  function clear() {
    const old = pending;
    pending = undefined;
    old?.abort.abort();
    authoritative = undefined;
    readError = null;
    ++epoch;
  }
  function fail(message) {
    if (authoritative || readError === message) return;
    readError = message;
    notify();
  }
  function read(invalidate = false) {
    if (!notify || !available()) return;
    if (pending) {
      // A projection event received during the read may describe a newer cut.
      if (invalidate) pending.dirty = true;
      return pending.promise;
    }
    const operation = { abort: new AbortController(), dirty: false, promise: undefined };
    const active = () => pending === operation && available();
    pending = operation;
    operation.promise = Promise.resolve().then(async () => {
      try {
        do {
          if (!active()) return;
          operation.dirty = false;
          try {
            const signal = AbortSignal.any([operation.abort.signal, AbortSignal.timeout(15_000)]);
            const result = await preview.transport.readModel({ childSessionId: sessionId }, signal);
            if (!active()) return;
            if (!result.ok) fail(result.error.code + ': ' + result.error.message);
            else if (accept(result.value.asOfSeq, result.value.selection)) notify();
          } catch (error) {
            if (!active()) return;
            fail(String(error));
          }
        } while (operation.dirty);
      } finally {
        if (pending === operation) pending = undefined;
      }
    });
    return operation.promise;
  }
  function polling() {
    const visible = watchingWindow && document.visibilityState !== 'hidden';
    if (!visible && poll !== undefined) { clearInterval(poll); poll = undefined; }
    if (visible && poll === undefined) poll = setInterval(() => {
      if (watchingWindow && document.visibilityState !== 'hidden') read();
    }, 10_000);
  }
  function refreshVisible() {
    polling();
    if (watchingWindow && document.visibilityState !== 'hidden') read();
  }
  function observeWindow() {
    const next = notify !== undefined && available() && seats.size > 0;
    if (next === watchingWindow) return;
    watchingWindow = next;
    if (next) {
      document.addEventListener('visibilitychange', refreshVisible);
      window.addEventListener('focus', refreshVisible);
    } else {
      document.removeEventListener('visibilitychange', refreshVisible);
      window.removeEventListener('focus', refreshVisible);
    }
    refreshVisible();
  }
  return {
    isChild,
    current: () => authoritative?.selection ?? null,
    get resolved() { return authoritative !== undefined; },
    get error() { return readError; },
    read,
    watch(changed) {
      notify = changed;
      const update = () => {
        const child = isChild(), next = available();
        if (child === wasChild && next === wasAvailable) return;
        const invalidate = wasChild;
        wasChild = child;
        wasAvailable = next;
        changed(invalidate);
        for (const listener of seats) listener();
        observeWindow();
        if (next) read();
      };
      const unsubscribeSession = session.subscribe(update);
      const unsubscribeTransport = preview.subscribe(update);
      update();
      return () => {
        unsubscribeSession();
        unsubscribeTransport();
        notify = undefined;
        seats.clear();
        observeWindow();
        clear();
      };
    },
    subscribeSeat(listener) {
      if (!notify) return () => {};
      seats.add(listener);
      observeWindow();
      return () => { seats.delete(listener); observeWindow(); };
    },
    get epoch() { return epoch; },
    acknowledge(epochAtRequest, value) {
      return epochAtRequest === epoch && available() && accept(value.asOfSeq, value.selected);
    },
    clear,
  };
}
function previewUnavailable() {
  return { ok: false, error: { code: 'session/agent-busy', message: 'model selection is unavailable for this subagent session', details: {} } };
}
function previewSelectionRemote(ctx, sessionId, preview) {
  return { async selectModel(request, signal) {
    if (previewAddress(ctx.sessions, sessionId) === undefined) return ctx.remote.session.selectModel(request);
    if (!previewCanSelect(ctx.sessions, sessionId, preview)) return previewUnavailable();
    const { provider, model, reasoningEffort } = request;
    try {
      return await preview.transport.selectModel({ childSessionId: sessionId, provider, model,
        ...(reasoningEffort === undefined ? {} : { reasoningEffort }) }, signal);
    } catch (error) {
      return { ok: false, error: { code: 'gateway/internal', message: String(error), details: {} } };
    }
  } };
}
async function apply(ctx) {
  const observers = new Set();
  const preview = {
    transport: undefined,
    subscribe(listener) { observers.add(listener); return () => observers.delete(listener); },
  };
  const setTransport = transport => {
    if (preview.transport === transport) return;
    preview.transport = transport;
    for (const listener of observers) listener();
  };
  let unmount, grant;
  const disposePreview = async () => {
    setTransport(undefined);
    try { await grant?.dispose(); } finally { await unmount?.(); }
  };
  try {
    unmount = await ctx.remote.$mount(previewRemoteFactory());
    grant = ctx.inject(['remote.subagentModelPreview'], scope => {
      scope.effect(() => {
        // A Cordis grant belongs to this scope, not to the picker or its React render.
        const transport = {
          readModel: (...args) => scope.remote.subagentModelPreview.readModel(...args),
          selectModel: (...args) => scope.remote.subagentModelPreview.selectModel(...args),
        };
        setTransport(transport);
        return () => { if (preview.transport === transport) setTransport(undefined); };
      });
    });
    await grant;
  } catch (error) {
    // A missing preview namespace must not take the ordinary picker down with it.
    await disposePreview();
    grant = undefined;
    unmount = undefined;
    console.warn('subagent model preview: could not mount the child Remote', error);
  }
  try {
    applyModelSelection(ctx, preview);
  } catch (error) {
    await disposePreview();
    throw error;
  }
  return unmount === undefined ? undefined : disposePreview;
}
function applyModelSelection(ctx,preview){`)
  patch('ctx.plugin(ModelDirectoryResolver);', 'ctx.plugin(class extends ModelDirectoryResolver { constructor(scope){super(scope,preview)} });')
  patch('constructor(ctx){super(ctx,`modelDirectories`);', 'constructor(ctx,preview){super(ctx,`modelDirectories`);this.preview=preview;')

  patch('const directory=new ModelDirectory(this.ctx.remote.session,sessionId,()=>sessions.subagentAddress(sessionId)===void 0,this.catalog,binding.session.projections.faceOf(`modelSelection`),()=>binding.session.getSnapshot().blank,(name,attributes)=>this.ctx.get(`productAnalytics`)?.track(name,attributes));',
    'const directory=new ModelDirectory(previewSelectionRemote(this.ctx,sessionId,this.preview),sessionId,()=>previewCanSelect(sessions,sessionId,this.preview),this.catalog,binding.session.projections.faceOf(`modelSelection`),()=>binding.session.getSnapshot().blank,(name,attributes)=>this.ctx.get(`productAnalytics`)?.track(name,attributes),previewChildState(this.ctx,binding,this.preview));')
  patch('constructor(sessions,sessionId,available,catalog,projected,isBlank,track){this.sessions=sessions;',
    'constructor(sessions,sessionId,available,catalog,projected,isBlank,track,childState){this.childState=childState;this.sessions=sessions;')
  patch('this.unsubscribeSelection=projected.subscribe(()=>{this.syncInputs()});this.syncInputs()}async load(){this.assertAvailable();await this.catalog.load();',
    'this.unsubscribeSelection=projected.subscribe(()=>{if(childState.isChild())childState.read(true);else this.syncInputs()});this.syncInputs();this.unsubscribePreview=childState.watch(invalidate=>{if(invalidate)this.resetConnected();else this.syncInputs()})}async load(){this.assertAvailable();const previewRead=this.childState.read();await this.catalog.load();if(previewRead)await previewRead;')
  patch('const generation=++this.generation;this.store.update(s=>{s.status=`selecting`;',
    'const generation=++this.generation;const previewEpoch=this.childState.isChild()?this.childState.epoch:void 0;this.store.update(s=>{s.status=`selecting`;')
  patch('if(this.disposed||generation!==this.generation)return result.ok?{ok:true,value:void 0}:result;',
    'const previewAccepted=!this.disposed&&result.ok&&previewEpoch!==void 0&&this.childState.acknowledge(previewEpoch,result.value);if(this.disposed||generation!==this.generation){if(previewAccepted)this.syncInputs();return result.ok?{ok:true,value:void 0}:result;}')
  patch('resetConnected(){if(this.disposed)return;++this.generation;',
    'resetConnected(){if(this.disposed)return;++this.generation;this.childState.clear();if(this.childState.isChild())queueMicrotask(()=>{if(!this.disposed)this.childState.read()});')
  patch('dispose(){this.disposed=true;this.unsubscribeSelection();this.unsubscribeCatalog()}',
    'dispose(){this.disposed=true;this.unsubscribePreview();this.unsubscribeSelection();this.unsubscribeCatalog()}')
  patch('modelSelectionProjection(this.projected.getSnapshot());const intended=projected?.next??catalog.value?.default;',
    'modelSelectionProjection(this.projected.getSnapshot());const isChild=this.childState.isChild();const childSelection=isChild?this.childState.current():null;const intended=isChild?childSelection??void 0:projected?.next??catalog.value?.default;')
  patch('||projected===void 0){this.store.set({current:catalog.value===null?null:this.store.getSnapshot().current,',
    '||(isChild?!this.childState.resolved:projected===void 0)){this.store.set({current:isChild?childSelection:catalog.value===null?null:this.store.getSnapshot().current,')
  patch('status:catalog.status===`error`?`error`:`loading`,pending:this.store.getSnapshot().pending,error:catalog.error',
    'status:isChild&&this.store.getSnapshot().pending!==null?`selecting`:catalog.status===`error`||(isChild&&this.childState.error!==null)?`error`:`loading`,pending:this.store.getSnapshot().pending,error:catalog.error??(isChild?this.childState.error:null)')
  patch('const selection=projected.next??catalog.value.default;const routable=catalog.value.groups.some',
    'const selection=isChild?childSelection:projected.next??catalog.value.default;const routable=selection===null?null:catalog.value.groups.some')

  // Keep both stock controls. Only mounted, eligible composer seats start the visible-window refresh.
  patch('available:session=>sessions.subagentAddress(session.sessionId)===void 0',
    'available:session=>previewCanSelect(sessions,session.sessionId,preview)')
  patch('if(sessions.subagentAddress(session.sessionId)!==void 0)throw new Error(`model selection is unavailable for addressed subagent sessions`);',
    'if(!previewCanSelect(sessions,session.sessionId,preview))throw new Error(`model selection is unavailable for this subagent session`);', 2)
  patch('const available=sessions.subagentAddress(sessionId)===void 0;return{available,directory:directory.store,load:()=>{if(available)directory.load().catch(()=>{})},resolveText:text=>ctx.locale.resolveText(text),select:selection=>available?directory.select(selection):Promise.resolve(void 0)',
    'const available=()=>previewCanSelect(sessions,sessionId,preview);return{available:{getSnapshot:available,subscribe:listener=>directory.childState.subscribeSeat(listener)},directory:directory.store,load:()=>{if(available())directory.load().catch(()=>{})},resolveText:text=>ctx.locale.resolveText(text),select:selection=>available()?directory.select(selection):Promise.resolve(void 0)')
  patch('function ModelSelect({locked,available,directory,load,select,resolveText,t,renderSlot}){const state=',
    'function ModelSelect({locked,available:previewAvailability,directory,load,select,resolveText,t,renderSlot}){const available=(0,react.useSyncExternalStore)(previewAvailability.subscribe,previewAvailability.getSnapshot);const state=')

  // Parse the output without evaluating the browser payload or shared factory.
  new Script(code, { filename: 'subagent-model-preview/client.js' })
  return `${code.trimEnd()}\n`
}
