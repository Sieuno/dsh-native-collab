import type { InvocationDescriptor } from '@deepseek-ai/dsh-typert-protocol'

/** Shared by the Host registry and browser mount; no Node dependencies. */
export function creationRemote() {
  const codec = <T>(typeSymbol: string, parse: (value: unknown) => T) => ({
    mode: 'strict' as const, typeSymbol, create: () => ({ parse }),
  })
  const session = codec('SessionId', value => {
    if (typeof value !== 'string' || !value.trim()) throw new TypeError('Expected a session ID')
    return value
  })
  const boolean = (value: unknown) => {
    if (typeof value !== 'boolean') throw new TypeError('Expected a boolean')
    return value
  }
  const toggle = codec('boolean', boolean)
  const methods = ['readCreationPolicy', 'setCreationPolicy'] as const
  const descriptors: InvocationDescriptor[] = methods.map(method => ({
    id: `@sieuno/dsh-native-collab#collabEnhancements/${method}`,
    service: 'collabEnhancements', namespace: 'collabEnhancements', method,
    invocation: { kind: 'direct' }, cancellation: { parameter: 'signal' },
    parameters: [
      { name: 'sessionId', wire: 'sessionId', source: 'json', codec: session },
      ...method === 'setCreationPolicy' ? [{ name: 'blocked', wire: 'blocked', source: 'json' as const, codec: toggle }] : [],
    ],
    result: codec('CreationPolicyState', value => {
      if (typeof value !== 'object' || value === null || !('blocked' in value) || !('inherited' in value)) {
        throw new TypeError('Invalid creation policy state')
      }
      return { blocked: boolean(value.blocked), inherited: boolean(value.inherited) }
    }),
  }))
  return { package: '@sieuno/dsh-native-collab', descriptors }
}
