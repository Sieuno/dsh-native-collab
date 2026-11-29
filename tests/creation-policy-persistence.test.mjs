import test from 'node:test'
import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import { mkdtempDisposable, readFile, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { promisify } from 'node:util'
import { CreationPolicyStore } from '../dist/native/creation-policy-store.js'

const run = promisify(execFile)
const hostFixture = String.raw`
  import assert from 'node:assert/strict'
  import { fixture } from './tests/native-fixture.mjs'
  const f = await fixture({}, { policyHome: process.env.DSH_HOME })
  try {
    const state = process.argv[1]
    const signal = new AbortController().signal
    const service = f.ctx.get('collabEnhancements')
    const owner = f.ctx.extend({ invocation: { peer: { principal: { kind: 'owner' } } } }).get('collabEnhancements')
    const denial = '用户已禁止使用子代理，请按照和用户的约定或询问用户如何派发任务。'
    if (state === 'enable') {
      assert.deepEqual(await owner.setCreationPolicy('lead', true, signal), { blocked: true, inherited: false })
      assert.deepEqual(await owner.setCreationPolicy('child', true, signal), { blocked: true, inherited: true })
    } else if (state === 'restore') {
      await assert.rejects(service.prepareCreationAllowed(['peer', 'lead'], signal), { message: denial }, 'native startup loads policy before any UI read')
      assert.throws(() => service.assertCreationAllowed(['peer', 'lead']), { message: denial })
      await service.prepareCreationAllowed(['other'], signal)
      const denied = await f.call('subagent', { description: 'Fixture', prompt: 'Test the restriction' })
      assert.equal(denied.error.message, denial)
      assert.equal(f.starts.length, 0)
      const prompt = await f.ctx.systemPrompt.assemble({ agent: f.peer, scope: f.peer, signal })
      assert.equal(prompt.contexts.find(item => item.name === 'native-collab:subagent-creation')?.text, '用户已禁止新建子代理。')
      assert.deepEqual(await owner.readCreationPolicy('lead', signal), { blocked: true, inherited: false })
      assert.deepEqual(await owner.readCreationPolicy('peer', signal), { blocked: false, inherited: true })
      assert.equal((await f.call('send_message', { agent: 'peer', message: 'Continue existing work' })).isError, false)
      await owner.setCreationPolicy('lead', false, signal)
    } else {
      await service.prepareCreationAllowed(['peer', 'lead'], signal)
      assert.throws(() => service.assertCreationAllowed(['child', 'lead']), { message: denial })
      assert.deepEqual(await owner.readCreationPolicy('lead', signal), { blocked: false, inherited: false })
      assert.deepEqual(await owner.readCreationPolicy('child', signal), { blocked: true, inherited: false })
    }
    console.log('POLICY_RESTART_PASS', state)
  } finally { await f.dispose() }
`

test('confirmed creation restrictions and removals survive separate Host processes', async () => {
  await using home = await mkdtempDisposable(join(tmpdir(), 'native-collab-policy-restart-'))
  for (const state of ['enable', 'restore', 'removed']) {
    const { stdout } = await run(process.execPath, ['--import', './scripts/native-sdk-hook.mjs', '--input-type=module', '-e', hostFixture, state], {
      env: { ...process.env, DSH_HOME: home.path }, timeout: 15_000,
    })
    assert.match(stdout, new RegExp(`POLICY_RESTART_PASS ${state}`))
  }
  const file = join(home.path, 'native-collab', 'creation-policy.json')
  assert.deepEqual(JSON.parse(await readFile(file, 'utf8')), { version: 1, blocked: ['child'] })
})

test('independent store writers preserve unrelated settings and invalid files are not overwritten', async () => {
  await using home = await mkdtempDisposable(join(tmpdir(), 'native-collab-policy-writers-'))
  const path = join(home.path, 'creation-policy.json')
  const first = new CreationPolicyStore(path), second = new CreationPolicyStore(path)
  assert.equal((await first.ready()).size, 0)
  assert.equal((await second.ready()).size, 0)
  await Promise.all([first.set('first', true), second.set('second', true)])
  assert.deepEqual([...await first.refresh()].sort(), ['first', 'second'])
  await assert.rejects(first.set('cancelled', true, AbortSignal.abort()), { name: 'AbortError' })
  assert.deepEqual([...first.requireSnapshot()].sort(), ['first', 'second'])
  await writeFile(path, '{"version":42,"blocked":[]}')
  await assert.rejects(first.refresh(), /Unable to confirm/)
  assert.throws(() => first.requireSnapshot(), /Unable to confirm/)
  await assert.rejects(first.set('third', true), /Unable to confirm/)
  assert.equal(await readFile(path, 'utf8'), '{"version":42,"blocked":[]}')
  await writeFile(path, '{"version":1,"blocked":["first"]}')
  assert.deepEqual([...await first.ready()], ['first'])
})
