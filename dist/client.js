/* Uses the Host's module table, settings document, and shared form controls. */
window.__ModuleLoader__.load({
  id: '@sieuno/dsh-native-collab',
  factory(require) {
    const { createElement: h, useEffect, useRef, useState } = require('react')
    const creationRemote = function creationRemote() {
        const codec = (typeSymbol, parse) => ({
            mode: 'strict', typeSymbol, create: () => ({ parse }),
        });
        const session = codec('SessionId', value => {
            if (typeof value !== 'string' || !value.trim())
                throw new TypeError('Expected a session ID');
            return value;
        });
        const boolean = (value) => {
            if (typeof value !== 'boolean')
                throw new TypeError('Expected a boolean');
            return value;
        };
        const toggle = codec('boolean', boolean);
        const methods = ['readCreationPolicy', 'setCreationPolicy'];
        const descriptors = methods.map(method => ({
            id: `@sieuno/dsh-native-collab#collabEnhancements/${method}`,
            service: 'collabEnhancements', namespace: 'collabEnhancements', method,
            invocation: { kind: 'direct' }, cancellation: { parameter: 'signal' },
            parameters: [
                { name: 'sessionId', wire: 'sessionId', source: 'json', codec: session },
                ...method === 'setCreationPolicy' ? [{ name: 'blocked', wire: 'blocked', source: 'json', codec: toggle }] : [],
            ],
            result: codec('CreationPolicyState', value => {
                if (typeof value !== 'object' || value === null || !('blocked' in value) || !('inherited' in value)) {
                    throw new TypeError('Invalid creation policy state');
                }
                return { blocked: boolean(value.blocked), inherited: boolean(value.inherited) };
            }),
        }));
        return { package: '@sieuno/dsh-native-collab', descriptors };
    }
    const { SettingsFormModel, SettingsValueField, Switch } = require('@deepseek-ai/dsh-client-ui-primitives')
    const namespace = 'dsh-native-collab-ui'
    const locale = 'nativeCollab.settings'
    const fields = ['modelSource', 'teamRequestLimit', 'disableWaitAgent']
    const legacyModelFields = ['modelEnhancement', 'nativeModelSelectionCompatibility']
    const dictionaries = {
      zh: {
        description: '配置子代理模型来源、共享自动消息额度与等待工具控制，并提供按会话保存的禁止新建子代理开关。',
        modelSource: '子代理模型来源', modelSourceHint: '默认沿用官方会话模型授权。另可选择每次读取当前子模型设置，或使用所有已注册提供方。仅影响新建子代理，分叉沿用官方继承规则。',
        conversation: '官方默认策略', settings: '当前子模型设置', all: '所有已注册模型提供方',
        teamRequestLimit: '自动唤醒消息上限', teamRequestLimitHint: '默认 32 次，整棵协作树共享。用户输入时重置；发送失败退还，官方完成通知与直属父级结果汇报不计入。',
        disableWaitAgent: '禁用 Agent 等待工具', disableWaitAgentHint: '开启后，禁止 Agent 使用 wait_agent 阻塞轮询，派发任务后将正常结束当前轮次，静待官方完成通知自动唤醒。',
        reset: '恢复默认', overridden: '已覆盖', invalidNumber: '请输入大于或等于 1 的安全整数。',
        unavailable: '插件未运行，暂时无法配置。', readOnly: '当前设置为只读。',
        saving: '正在保存…', saveFailed: '未能自动保存，已显示当前设置。请重新修改。',
        subagentOptions: '子代理', blockCreation: '禁止新建子代理',
        blockCreationHint: '仅对当前会话及其派生的子代理生效，不影响已有子代理。重启 DSH 后仍保留。',
        creationAllowed: '允许新建', creationBlocked: '禁止新建', creationInherited: '上级禁止新建', creationUnknown: '状态未知',
        creationChecking: '读取中…', creationSaving: '保存中…',
        blockInherited: '上级会话已开启此限制，当前无法在这里关闭。', blockBoth: '上级会话和当前会话都开启了此限制；即使上级解除，当前会话的限制仍会保留。',
        blockLoading: '正在读取状态…', blockLoadFailed: '读取失败，请重试。', blockSaveFailed: '更新结果未确认，请重试以刷新状态。',
        blockSaved: '已更新。', retry: '重试', close: '关闭',
      },
      en: {
        description: 'Configure subagent model sources, shared automatic message allowance, wait-tool behavior, and per-session creation limits.',
        modelSource: 'Subagent model source', modelSourceHint: 'Defaults to official session authorization. Alternatively, read current child-model settings on each call or use all registered providers. Applies to new subagents; forks retain official inheritance.',
        conversation: 'Official default policy', settings: 'Current child-model settings', all: 'All registered model providers',
        teamRequestLimit: 'Automatic wake message limit', teamRequestLimitHint: 'Default: 32, shared across the tree. User input resets it; failed sends are refunded. Official completion notices and direct-parent result reports are exempt.',
        disableWaitAgent: 'Disable the agent wait tool', disableWaitAgentHint: 'Prevents agents from using wait_agent to block the turn; encourages ending the turn so official completion notices wake them automatically.',
        reset: 'Reset to default', overridden: 'Overridden', invalidNumber: 'Enter a safe integer of at least 1.',
        unavailable: 'The plugin is not running and cannot be configured.', readOnly: 'These settings are read-only.',
        saving: 'Saving…', saveFailed: 'Could not save automatically. The current settings are shown; please try your change again.',
        subagentOptions: 'Subagents', blockCreation: 'Block new subagents',
        blockCreationHint: 'Applies to this conversation and its subagent descendants, not existing subagent use. The setting persists after DSH restarts.',
        creationAllowed: 'New allowed', creationBlocked: 'New blocked', creationInherited: 'Blocked by parent', creationUnknown: 'Status unknown',
        creationChecking: 'Checking…', creationSaving: 'Saving…',
        blockInherited: 'Blocked by a parent conversation.', blockBoth: "Blocked by both a parent conversation and this conversation. Lifting the parent's block keeps this conversation's block active.",
        blockLoading: 'Loading…', blockLoadFailed: 'Could not load this setting.', blockSaveFailed: 'Could not confirm the change. Retry to refresh.',
        blockSaved: 'Updated.', retry: 'Retry', close: 'Close',
      },
    }
    const limitField = 'teamRequestLimit'
    const limitDebounceMs = 350
    const isLimit = text => /^\d+$/.test(text) && Number.isSafeInteger(Number(text)) && Number(text) >= 1
    const specs = [...fields, ...legacyModelFields].map(field => ({
      field,
      format: value => value === undefined ? '' : String(value),
      parse(text) {
        if (text === '') return { kind: 'clear' }
        if (field === 'modelSource') return ['conversation', 'settings', 'all'].includes(text) ? { kind: 'set', value: text } : undefined
        if (field === limitField) return isLimit(text) ? { kind: 'set', value: Number(text) } : undefined
        return text === 'true' || text === 'false' ? { kind: 'set', value: text === 'true' } : undefined
      },
    }))
    const rowStyle = { display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 16 }
    const hintStyle = { margin: '6px 0 0', fontSize: 12, color: 'var(--dsw-alias-label-secondary)' }
    function SettingsPage(props) {
      const { t } = props
      const state = props.useNativeCollabForm(value => value)
      if (props.view === 'summary') return t('description')
      if (!state.available) return h('p', { role: 'status', style: hintStyle }, t('unavailable'))
      const disabled = !state.writable || state.saving
      const reset = field => state[field].overridden ? h('button', {
        type: 'button', disabled, onClick: () => props.resetField(field),
        style: { border: 0, background: 'transparent', color: 'var(--dsw-alias-label-secondary)', cursor: 'pointer', padding: 0 },
        'aria-label': `${t('reset')}: ${t(field)}`,
      }, t('reset')) : null
      const controls = fields.map(field => {
        const id = `native-collab-${field}`
        if (field === 'teamRequestLimit') return h(SettingsValueField, {
          key: field, id, label: t(field), hint: t(`${field}Hint`), numeric: true,
          disabled, ...state[field], overriddenLabel: t('overridden'), resetLabel: t('reset'), invalidLabel: t('invalidNumber'),
          onEdit: text => props.edit(field, text), onReset: () => props.resetField(field),
        })
        if (field === 'disableWaitAgent') return h('div', { key: field },
          h('div', { style: rowStyle },
            h('span', { style: { fontSize: 13, fontWeight: 500 } }, t(field)),
            h(Switch, { label: t(field), checked: state[field].text === 'true', disabled,
              onChange: checked => props.edit(field, String(checked)) })),
          h('p', { style: hintStyle }, t(`${field}Hint`)), reset(field))
        return h('div', { key: field },
          h('div', { style: rowStyle },
            h('label', { htmlFor: id, style: { fontSize: 13, fontWeight: 500 } }, t(field)),
            h('select', {
              id, value: state[field].text, disabled, onChange: event => props.edit(field, event.target.value),
              style: { padding: '6px 8px', borderRadius: 6, maxWidth: '65%', font: 'inherit', color: 'var(--dsw-alias-label-primary)', background: 'var(--dsw-alias-bg-layer-1)', border: '1px solid var(--dsw-alias-border-l4)' },
            }, ...['conversation', 'settings', 'all'].map(value => h('option', { key: value, value }, t(value))))),
          h('p', { style: hintStyle }, t(`${field}Hint`)), reset(field))
      })
      const status = !state.writable ? 'readOnly' : state.saving ? 'saving' : state.failed ? 'saveFailed' : null
      return h('div', { style: { display: 'grid', gap: 12 } },
        h('div', { style: { display: 'grid', gap: 24 } }, ...controls),
        h('div', { role: 'status' }, status ? h('p', { style: hintStyle }, t(status)) : null))
    }
    function CreationSwitch(props) {
      return h(SessionCreationSwitch, { ...props, key: props.sessionId })
    }
    function SessionCreationSwitch({ sessionId, readCreation, setCreation, observeCreation, t }) {
      const dialog = useRef(null)
      const request = useRef(null)
      const pending = useRef(false)
      const mounted = useRef(false)
      const source = useRef(Symbol())
      const recheck = useRef(false)
      const [open, setOpen] = useState(false)
      const [state, setState] = useState(null)
      const [status, setStatus] = useState('blockLoading')
      function refresh() {
        if (pending.current || !mounted.current) return
        request.current?.abort()
        const current = request.current = new AbortController()
        setStatus('blockLoading')
        void (async () => {
          try {
            const value = await readCreation(sessionId, current.signal)
            if (!current.signal.aborted) { setState(value); setStatus(null) }
          } catch {
            if (!current.signal.aborted) { setState(null); setStatus('blockLoadFailed') }
          }
        })()
      }
      useEffect(() => {
        mounted.current = true
        refresh()
        const off = observeCreation(changedBy => {
          if (changedBy === source.current) return
          if (pending.current) recheck.current = true
          else refresh()
        })
        window.addEventListener('focus', refresh)
        return () => {
          mounted.current = false
          request.current?.abort()
          window.removeEventListener('focus', refresh)
          off()
        }
      }, [readCreation, observeCreation, sessionId])
      async function change(blocked) {
        if (!state || state.inherited || pending.current || status === 'blockLoading') return
        pending.current = true
        request.current?.abort()
        setStatus('saving')
        try {
          const value = await setCreation(sessionId, blocked, source.current)
          if (mounted.current) { setState(value); setStatus('blockSaved') }
        } catch {
          if (mounted.current) { setState(null); setStatus('blockSaveFailed') }
        } finally {
          pending.current = false
          if (recheck.current) { recheck.current = false; refresh() }
        }
      }
      const inherited = state?.inherited === true
      const retry = status === 'blockLoadFailed' || status === 'blockSaveFailed'
      const [label, color] = status === 'saving' ? ['creationSaving', 'label-secondary']
        : !state ? [retry ? 'creationUnknown' : 'creationChecking', 'label-secondary']
          : inherited ? ['creationInherited', 'state-warn-primary']
            : state.blocked ? ['creationBlocked', 'state-error-primary'] : ['creationAllowed', 'state-success-primary']
      const buttonStyle = { font: 'inherit', color: 'inherit', background: 'transparent', border: '1px solid var(--dsw-alias-border-l4)', borderRadius: 6, padding: '3px 7px', cursor: 'pointer' }
      return h('div', null,
        h('button', { type: 'button', style: { ...buttonStyle, borderColor: `var(--dsw-alias-${color})` }, 'aria-haspopup': 'dialog', 'aria-expanded': open,
          onClick: () => { if (dialog.current && !dialog.current.open) { dialog.current.showModal(); setOpen(true); refresh() } } },
        t('subagentOptions'), ' · ', h('span', { style: { fontWeight: 600 } }, t(label))),
        h('dialog', { ref: dialog, 'aria-label': t('subagentOptions'), onCancel: event => { if (pending.current) event.preventDefault() },
          onClose: () => { setOpen(false); if (status === 'blockSaved') setStatus(null) },
          style: { boxSizing: 'border-box', inlineSize: 'min(25rem, calc(100% - 2rem))', padding: 16, borderRadius: 12, color: 'var(--dsw-alias-label-primary)', background: 'var(--dsw-alias-bg-layer-1)', border: '1px solid var(--dsw-alias-border-l4)' } },
          h('h2', { style: { fontSize: 16, margin: '0 0 8px' } }, t('subagentOptions')),
          h('p', { style: hintStyle }, t('blockCreationHint')),
          state && h('label', { style: { ...rowStyle, paddingBlock: 10 } }, t('blockCreation'),
            h('input', { type: 'checkbox', role: 'switch', checked: state.blocked || inherited,
              disabled: inherited || status === 'saving' || status === 'blockLoading', onChange: event => { void change(event.target.checked) } })),
          inherited && h('p', { style: hintStyle }, t(state.blocked ? 'blockBoth' : 'blockInherited')),
          h('p', { style: hintStyle, role: 'status' }, status ? t(status) : null),
          h('div', { style: { display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 8 } },
            retry && h('button', { type: 'button', style: buttonStyle, onClick: refresh }, t('retry')),
            h('button', { type: 'button', style: buttonStyle, disabled: status === 'saving', onClick: () => dialog.current.close() }, t('close')))))
    }
    return {
      inject: ['slots', 'locale', 'configForms', 'remote'],
      apply(ctx) {
        ctx.effect(() => ctx.locale.register(locale, dictionaries))
        ctx.effect(async () => {
          const unmount = await ctx.remote.$mount(creationRemote())
          let ui
          try {
            ui = ctx.inject(['remote.collabEnhancements'], scope => {
              const value = async request => {
                const result = await request
                if (!result.ok) throw new Error(result.error.message)
                return result.value
              }
              const observers = new Set()
              const actions = {
                readCreation: async (sessionId, signal) => value(scope.remote.collabEnhancements.readCreationPolicy(sessionId, signal)),
                async setCreation(sessionId, blocked, changedBy) {
                  try { return await value(scope.remote.collabEnhancements.setCreationPolicy(sessionId, blocked)) }
                  finally {
                    // A parent write can affect any open descendant; even a failed reply may have committed.
                    for (const notify of observers) notify(changedBy)
                  }
                },
                observeCreation(notify) { observers.add(notify); return () => observers.delete(notify) },
              }
              scope.effect(function* () {
                for (const name of ['conversation.session.header.utilities', 'conversation.hero.options']) {
                  yield scope.slots.inject(name, () => scope.slots.register({
                    name, id: 'native-collab-creation', locale, order: 11, inject: () => actions,
                  }, CreationSwitch))
                }
              })
            })
            await ui
          } catch (error) {
            try { await ui?.dispose() } finally { await unmount() }
            throw error
          }
          return async () => { try { await ui.dispose() } finally { await unmount() } }
        })
        const scope = ctx.configForms.get(namespace)
        const form = new SettingsFormModel(scope, specs)
        const original = form.actions()
        let limitDraft, timer, failed = false, disposed = false
        const project = () => {
          const source = form.field('modelSource')
          const enabled = form.field('modelEnhancement')
          const compatibility = form.field('nativeModelSelectionCompatibility')
          const limit = form.field(limitField)
          const draft = limitDraft && { text: limitDraft.text, invalid: !isLimit(limitDraft.text) }
          return { ...form.shell(), failed, teamRequestLimit: { ...limit, ...draft }, disableWaitAgent: form.field('disableWaitAgent'), modelSource: {
            ...source,
            text: enabled.text === 'false' ? 'conversation' : source.text || (compatibility.text === 'false' ? 'settings' : 'conversation'),
            overridden: source.overridden || enabled.overridden || compatibility.overridden,
          } }
        }
        const store = form.bind(project)
        const publish = () => { if (!disposed) store.set(project()) }
        const canWrite = () => {
          const { available, writable, saving } = form.shell()
          return !disposed && available && writable && !saving
        }
        async function commit(stage) {
          if (!canWrite()) return
          failed = false
          clearTimeout(timer)
          if (limitDraft && isLimit(limitDraft.text)) {
            // An intervening document write must not overwrite a newer setting.
            if (scope.getSnapshot().revision === limitDraft.revision) original.edit(limitField, String(Number(limitDraft.text)))
            else failed = true
            limitDraft = undefined
          }
          stage?.()
          await form.save()
          if (disposed) return
          failed ||= form.shell().failed
          original.discard()
          publish()
        }
        const actions = {
          edit(field, text) {
            if (!canWrite()) return
            if (field === limitField) {
              clearTimeout(timer)
              failed = false
              limitDraft = { text, revision: limitDraft && isLimit(limitDraft.text) ? limitDraft.revision : scope.getSnapshot().revision }
              if (isLimit(text)) timer = setTimeout(commit, limitDebounceMs)
              publish()
              return
            }
            void commit(() => {
              original.edit(field, text)
              // Saving a chosen mode supersedes the old master switch and fallback.
              if (field === 'modelSource') for (const legacy of legacyModelFields) original.edit(legacy, 'true')
            })
          },
          resetField(field) {
            if (!canWrite()) return
            if (field === limitField) limitDraft = undefined
            void commit(() => {
              original.resetField(field)
              if (field === 'modelSource') for (const legacy of legacyModelFields) original.resetField(legacy)
            })
          },
        }
        ctx.effect(() => () => {
          disposed = true
          clearTimeout(timer)
          form.dispose()
        })
        ctx.effect(() => ctx.configForms.whileServed([namespace], () => ctx.slots.inject('plugins.bundle.config', () => ctx.slots.register({
          name: 'plugins.bundle.config', key: '@sieuno/dsh-native-collab', locale,
          inject: () => ({ hooks: { nativeCollabForm: store }, ...actions }),
        }, SettingsPage))))
      },
    }
  },
})
