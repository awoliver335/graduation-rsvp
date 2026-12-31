import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import test from 'node:test'
import { createTracker } from './backend-fixture.mjs'

const lookup = (t, credential) => t.post({ action: 'lookup', credential })
const revision = t => JSON.parse(t.props.sharedCodes).revision

function invoke(t, friday, saturday, { buttons = [], confirm = () => 'yes', cached = false } = {}) {
  const handler = cached ? 'nativeCodes_' : t.state.menu.get('Manage invitation codes')
  assert.equal(handler, cached ? 'nativeCodes_' : 'codes_')
  const prompts = []
  t.state.prompt = (title, message) => {
    const i = prompts.length
    prompts.push([title, message].join(' '))
    return { text: [friday, saturday][i], button: buttons[i] }
  }
  t.state.confirm = confirm
  t.context[handler]()
  assert.equal(t.state.held, false)
  const output = JSON.stringify([prompts, t.state.alerts, t.state.toasts, t.state.logs, t.data, t.props]).toUpperCase()
  for (const value of [friday, saturday].filter(Boolean)) {
    assert.ok(!output.includes(value.toUpperCase()))
    const compact = t.context.normalize_(value)
    if (compact) assert.ok(!output.includes(compact))
  }
  return prompts
}

test('Manage invitation codes and the cached Sheets shortcut both save directly with a nonblocking receipt', () => {
  const t = createTracker(false)
  t.context.setup_()
  const alerts = t.state.alerts.length
  const prompts = invoke(t, t.codes.Friday, t.codes.Saturday)
  assert.equal(prompts.length, 2)
  assert.match(prompts[0], /Friday/i)
  assert.match(prompts[1], /Saturday/i)
  assert.equal(revision(t), 1)
  assert.equal(t.state.dialog, undefined)
  assert.equal(t.state.alerts.length, alerts + 1, 'only the confirmation may suspend the save')
  assert.equal(t.state.toasts.length, 1)
  assert.match(t.state.toasts[0].message, /codes saved/i)
  assert.equal(t.state.toasts[0].title, 'Graduation')
  assert.equal(t.state.toasts[0].seconds, 30)
  t.configure()
  assert.equal(lookup(t, t.codes.Friday).group, 'Friday')
  assert.equal(lookup(t, t.codes.Saturday).group, 'Saturday')
  const next = randomUUID()
  invoke(t, '', next, { cached: true })
  assert.equal(t.state.toasts.length, 2)
  assert.equal(t.state.alerts.length, alerts + 2)
  assert.equal(revision(t), 2)
  assert.equal(lookup(t, t.codes.Friday).group, 'Friday')
  assert.equal(lookup(t, t.codes.Saturday).error, 'invalid')
  assert.equal(lookup(t, next).group, 'Saturday')
})

test('a timeout at the second prompt writes nothing and the next invocation starts fresh', () => {
  const t = createTracker()
  const original = JSON.stringify(t.props)
  const abandoned = randomUUID()
  let prompts = 0
  let asked = false
  t.state.prompt = () => {
    if (++prompts === 1) return { text: abandoned }
    t.state.now += 360000
    throw new Error('Simulated timeout while awaiting the second input')
  }
  t.state.confirm = () => { asked = true; return 'yes' }
  t.context.codes_()
  assert.equal(prompts, 2)
  assert.equal(asked, false)
  assert.ok(JSON.stringify(t.props) === original)
  assert.equal(t.state.writes.length, 0)
  assert.equal(t.state.toasts.length, 0)
  assert.equal(t.state.held, false)
  const next = randomUUID()
  invoke(t, '', next)
  assert.equal(revision(t), 2)
  assert.equal(lookup(t, t.codes.Friday).group, 'Friday')
  assert.equal(lookup(t, abandoned).error, 'invalid')
  assert.equal(lookup(t, next).group, 'Saturday')
  assert.equal(t.state.toasts.length, 1)
})

test('Cancel, window close, or declining final confirmation never activates a change', () => {
  for (const button of ['cancel', 'close']) {
    for (const index of [0, 1]) {
      const t = createTracker()
      const before = t.props.sharedCodes
      let asked = false
      const prompts = invoke(t, randomUUID(), randomUUID(), {
        buttons: index ? ['ok', button] : [button],
        confirm() { asked = true; return 'yes' },
      })
      assert.equal(prompts.length, index + 1)
      assert.equal(asked, false)
      assert.equal(t.state.toasts.length, 0)
      assert.ok(t.props.sharedCodes === before)
    }
  }
  for (const button of ['no', 'close']) {
    const t = createTracker()
    const before = t.props.sharedCodes
    let asked = false
    invoke(t, randomUUID(), randomUUID(), {
      confirm() { asked = true; return button },
    })
    assert.ok(asked)
    assert.equal(t.state.toasts.length, 0)
    assert.ok(t.props.sharedCodes === before)
  }
})

test('native prompts cannot activate an incomplete pair, equivalent codes, or a blank rotation', () => {
  const t = createTracker(false)
  t.context.setup_()
  invoke(t, randomUUID(), '')
  assert.ok(!t.props.sharedCodes)
  const next = randomUUID()
  invoke(t, next, next.toUpperCase().replaceAll('-', ' '))
  assert.ok(!t.props.sharedCodes)
  t.configure()
  const before = t.props.sharedCodes
  invoke(t, '', '')
  invoke(t, t.codes.Saturday, '')
  invoke(t, randomUUID().replaceAll('-', '') + '1', '')
  assert.ok(t.props.sharedCodes === before)
  assert.equal(t.state.toasts.length, 0)
})

test('the native route checks owner and tracker before showing inputs and again after confirmation', () => {
  const deny = [
    t => { t.state.user = 'editor' },
    t => { t.state.user = '' },
    t => { t.props.trackerId = 'other' },
    t => { t.props.sharedReady = 'no' },
    t => { t.state.active = false },
  ]
  for (const change of deny) {
    for (const duringPrompt of [false, true]) {
      const t = createTracker()
      const before = t.props.sharedCodes
      if (!duringPrompt) change(t)
      const prompts = invoke(t, randomUUID(), randomUUID(), {
        confirm() { change(t); return 'yes' },
      })
      assert.equal(prompts.length, duringPrompt ? 2 : 0)
      assert.equal(t.state.toasts.length, 0)
      assert.ok(t.props.sharedCodes === before)
    }
  }
})

test('a newer revision, an expired epoch or lock contention during the prompts blocks the native save', () => {
  for (const reason of ['revision', 'epoch', 'busy']) {
    const t = createTracker()
    const other = randomUUID()
    let before
    invoke(t, randomUUID(), '', {
      confirm() {
        if (reason === 'revision') t.changeCodes(other)
        if (reason === 'epoch') t.props.hostEpoch = '1'
        if (reason === 'busy') t.context.LockService.getScriptLock = () => ({ tryLock: () => false })
        before = t.props.sharedCodes
        return 'yes'
      },
    })
    assert.ok(t.props.sharedCodes === before)
    assert.equal(t.state.toasts.length, 0)
    if (reason === 'revision') assert.equal(lookup(t, other).group, 'Friday')
    if (reason === 'busy') assert.match(t.state.alerts.at(-1), /busy/i)
  }
})

test('a native save reconciles a service exception before or after commit without a second write', () => {
  for (const committed of [false, true]) {
    const t = createTracker()
    const next = randomUUID()
    const store = t.context.PropertiesService.getScriptProperties()
    const save = store.setProperty
    let attempts = 0
    store.setProperty = (key, value) => {
      if (key !== 'sharedCodes') return save(key, value)
      attempts++
      assert.ok(t.state.held)
      if (committed) save(key, value)
      throw new Error(next)
    }
    t.context.PropertiesService.getScriptProperties = () => store
    invoke(t, next, '')
    assert.equal(attempts, 1)
    assert.equal(revision(t), committed ? 2 : 1)
    assert.equal(lookup(t, next).ok, committed)
    assert.equal(lookup(t, t.codes.Friday).ok, !committed)
    assert.equal(t.state.toasts.length, committed ? 1 : 0)
    if (committed) assert.match(t.state.toasts.at(-1).message, /codes saved/i)
    else {
      assert.equal(t.props.hostEpoch, '1')
      assert.doesNotMatch(t.state.alerts.at(-1), /codes saved/i)
    }
  }
})
