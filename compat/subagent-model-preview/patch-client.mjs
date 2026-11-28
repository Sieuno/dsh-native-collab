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

  // No globals are patched. Keep ordinary input untouched, and route only the verified child
  // through the extra namespace. The child directory compares the native sequenced
  // projection with the Host's authoritative read/write responses; it never writes a frame.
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
  const key = 'modelSelection';
  let authoritative, pending, epoch = 0, wasAvailable = false;
  const validSeq = seq => Number.isSafeInteger(seq) && seq >= -1;
  const isChild = () => previewAddress(ctx.sessions, sessionId) !== undefined;
  const available = () => isChild() && previewCanSelect(ctx.sessions, sessionId, preview);
  function accept(seq, selection) {
    if (validSeq(seq) && selection !== undefined && (!authoritative || seq >= authoritative.seq)) {
      authoritative = { seq, selection };
      return true;
    }
    return false;
  }
  function clear() {
    const old = pending;
    pending = undefined;
    old?.abort.abort();
    authoritative = undefined;
    ++epoch;
  }
  return {
    isChild,
    current(projected) {
      // seqOf exists on the pinned rc.5 ProjectionValueStore, but isn't promised by
      // ProjectionsFace. Unsequenced cached values cannot displace a Host response.
      const seq = session.projections.seqOf?.(key);
      const next = projected?.next;
      if (next != null && validSeq(seq) && (!authoritative || seq >= authoritative.seq)) return next;
      // A native null next means there is no recorded switch. The Host knows
      // the child's initial descriptor model; the deployment default is unrelated.
      return authoritative ? authoritative.selection : next ?? null;
    },
    read(notify) {
      if (!available()) return;
      if (pending) return pending.promise;
      const operation = { abort: new AbortController(), promise: undefined };
      pending = operation;
      operation.promise = Promise.resolve().then(async () => {
        try {
          if (operation.abort.signal.aborted || !available()) return;
          const result = await preview.transport.readModel({ childSessionId: sessionId }, operation.abort.signal);
          if (pending !== operation || !available() || !result.ok) return;
          if (accept(result.value.asOfSeq, result.value.selection)) notify();
        } catch {
          // A read failure cannot mean there is no selection. Retry on the next
          // open, reconnect or picker activation; do not replace a known value.
        } finally {
          if (pending === operation) pending = undefined;
        }
      });
      return operation.promise;
    },
    watch(notify) {
      const changed = () => {
        const next = available();
        if (next === wasAvailable) return;
        wasAvailable = next;
        notify();
      };
      const unsubscribe = session.subscribe(changed);
      changed();
      return unsubscribe;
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
  const preview = { transport: undefined };
  let unmount, grant;
  const disposePreview = async () => {
    preview.transport = undefined;
    try { await grant?.dispose(); } finally { await unmount?.(); }
  };
  try {
    unmount = await ctx.remote.$mount(previewRemoteFactory());
    grant = ctx.inject(['remote.subagentModelPreview'], scope => {
      scope.effect(() => {
        // A Cordis grant belongs to this scope, not to the picker or its React render.
        preview.transport = {
          readModel: (...args) => scope.remote.subagentModelPreview.readModel(...args),
          selectModel: (...args) => scope.remote.subagentModelPreview.selectModel(...args),
        };
        return () => { preview.transport = undefined; };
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
  patch('this.syncInputs()}async load(){this.assertAvailable();await this.catalog.load();',
    'this.syncInputs();this.unsubscribePreview=childState.watch(()=>{this.syncInputs();childState.read(()=>this.syncInputs())})}async load(){this.assertAvailable();const previewRead=this.childState.isChild()?this.childState.read(()=>this.syncInputs()):void 0;await this.catalog.load();if(previewRead)await previewRead;')
  patch('const generation=++this.generation;this.store.update(s=>{s.status=`selecting`;',
    'const generation=++this.generation;const previewEpoch=this.childState.isChild()?this.childState.epoch:void 0;this.store.update(s=>{s.status=`selecting`;')
  patch('if(this.disposed||generation!==this.generation)return result.ok?{ok:true,value:void 0}:result;',
    'const previewAccepted=!this.disposed&&result.ok&&previewEpoch!==void 0&&this.childState.acknowledge(previewEpoch,result.value);if(this.disposed||generation!==this.generation){if(previewAccepted)this.syncInputs();return result.ok?{ok:true,value:void 0}:result;}')
  patch('resetConnected(){if(this.disposed)return;++this.generation;',
    'resetConnected(){if(this.disposed)return;++this.generation;this.childState.clear();queueMicrotask(()=>{if(!this.disposed)this.childState.read(()=>this.syncInputs())});')
  patch('dispose(){this.disposed=true;this.unsubscribeSelection();this.unsubscribeCatalog()}',
    'dispose(){this.disposed=true;this.unsubscribePreview();this.childState.clear();this.unsubscribeSelection();this.unsubscribeCatalog()}')
  patch('modelSelectionProjection(this.projected.getSnapshot());const intended=projected?.next??catalog.value?.default;',
    'modelSelectionProjection(this.projected.getSnapshot());const isChild=this.childState.isChild();const childSelection=isChild?this.childState.current(projected):null;const intended=isChild?childSelection??void 0:projected?.next??catalog.value?.default;')
  patch('||projected===void 0){this.store.set({current:catalog.value===null?null:this.store.getSnapshot().current,',
    '||(!isChild&&projected===void 0)){this.store.set({current:isChild?childSelection:catalog.value===null?null:this.store.getSnapshot().current,')
  patch('const selection=projected.next??catalog.value.default;const routable=catalog.value.groups.some',
    'const selection=isChild?childSelection:projected.next??catalog.value.default;const routable=selection===null?null:catalog.value.groups.some')

  // Keep both stock controls; the composer subscribes to the existing Session observable
  // so an address initially recorded as unknown can become continuable when history opens.
  patch('available:session=>sessions.subagentAddress(session.sessionId)===void 0',
    'available:session=>previewCanSelect(sessions,session.sessionId,preview)')
  patch('if(sessions.subagentAddress(session.sessionId)!==void 0)throw new Error(`model selection is unavailable for addressed subagent sessions`);',
    'if(!previewCanSelect(sessions,session.sessionId,preview))throw new Error(`model selection is unavailable for this subagent session`);', 2)
  patch('const available=sessions.subagentAddress(sessionId)===void 0;return{available,directory:directory.store,load:()=>{if(available)directory.load().catch(()=>{})},resolveText:text=>ctx.locale.resolveText(text),select:selection=>available?directory.select(selection):Promise.resolve(void 0)',
    'const available=()=>previewCanSelect(sessions,sessionId,preview);const session=sessions.binding(sessionId).session;return{available:{getSnapshot:available,subscribe:listener=>session.subscribe(listener)},directory:directory.store,load:()=>{if(available())directory.load().catch(()=>{})},resolveText:text=>ctx.locale.resolveText(text),select:selection=>available()?directory.select(selection):Promise.resolve(void 0)')
  patch('function ModelSelect({locked,available,directory,load,select,resolveText,t,renderSlot}){const state=',
    'function ModelSelect({locked,available:previewAvailability,directory,load,select,resolveText,t,renderSlot}){const available=(0,react.useSyncExternalStore)(previewAvailability.subscribe,previewAvailability.getSnapshot);const state=')

  // Parse the output without evaluating the browser payload or shared factory.
  new Script(code, { filename: 'subagent-model-preview/client.js' })
  return `${code.trimEnd()}\n`
}
