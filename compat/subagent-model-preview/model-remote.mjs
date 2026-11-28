/** Wire contribution shared by the generated Host and Client packages. */
export function modelRemote() {
  // The Loader already registers the overlay package's native subagent Host face.
  // Own the separately mounted preview methods under a distinct contribution key.
  const pkg = '@sieuno/dsh-subagent-model-preview-rpc'
  const codec = (typeSymbol, parse) => ({ mode: 'strict', typeSymbol, create: () => ({ parse }) })
  const record = (value, keys) => {
    if (value === null || typeof value !== 'object' || Array.isArray(value)
      || Object.keys(value).some(key => !keys.includes(key))) throw new TypeError('Invalid model preview record')
    return value
  }
  const required = value => {
    if (typeof value !== 'string' || !value.trim()) throw new TypeError('Expected a nonempty model preview field')
    return value
  }
  const fields = ['provider', 'model', 'reasoningEffort']
  const selection = value => {
    const { provider, model, reasoningEffort } = record(value, fields)
    return { provider: required(provider), model: required(model),
      ...reasoningEffort === undefined ? {} : { reasoningEffort: required(reasoningEffort) } }
  }
  const descriptors = ['readModel', 'selectModel'].map(method => {
    const read = method === 'readModel'
    const key = read ? 'selection' : 'selected'
    return {
      id: `${pkg}#subagentModelPreview/${method}`,
      service: 'subagentModelPreview', namespace: 'subagentModelPreview', method,
      invocation: { kind: 'direct' }, cancellation: { parameter: 'signal' },
      parameters: [{ name: 'request', wire: 'request', source: 'json', codec: codec(read ? 'ChildModelRead' : 'ChildModelSelect', value => {
        const { childSessionId, ...rest } = record(value, read ? ['childSessionId'] : ['childSessionId', ...fields])
        return { childSessionId: required(childSessionId), ...read ? {} : selection(rest) }
      }) }],
      result: codec(read ? 'ChildModelState' : 'ChildModelSelected', value => {
        const { [key]: route, asOfSeq } = record(value, [key, 'asOfSeq'])
        if (!Number.isSafeInteger(asOfSeq) || asOfSeq < -1) throw new TypeError('Invalid Session sequence')
        return { [key]: read && route === null ? null : selection(route), asOfSeq }
      }),
    }
  })
  return { package: pkg, descriptors }
}
