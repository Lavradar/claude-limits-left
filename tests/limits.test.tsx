import { expect, mock, test } from 'claude-code/testing'
import type { On } from 'claude-code'
import type { Engine } from 'claude-code/testing'

const BAND = {
  plugin: 'limits-left',
  component: 'AbovePrompt',
  props: {
    hasSurvey: false,
    isCollapsed: false,
    isWorking: false,
    maxRows: 10,
    bodyColumns: 80,
    scroll: { offset: 0, bodyRows: 9 },
    view: {},
  },
} as const

const SURFACES = ['terminal', 'desktop', 'vscode', 'mobile'] as const
const HOUR = 3_600_000
const AT = Date.parse('2026-12-17T10:00:00Z')

const COMMAND = {
  command: 'limits',
  origin: { kind: 'composer' },
  presentation: { isFullscreen: false, columns: 80 },
} as const

// Stands for the engine beneath the mod, and gives it one reading.
async function start($: Engine, on: On) {
  const statuses: (string | undefined)[] = []
  const clock = mock.clock(on, { now: AT })

  on('command.register', () => ({ value: { command: 'limits' } }))
  on('session.usage', () => ({
    value: { startedAt: 0, context: {} as never, rateLimits: [] },
  }))
  on('ui.status', (_, e) => (statuses.push(e.text), { value: undefined }))
  on('ui.toast', () => ({ value: undefined }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('session.measure', (_, e) => ({ changed: e.changed }))
  // What the engine draws where the mod passes.
  on('ui.render', ($, e) => {
    const { Text } = $.ui.resolve(e)
    return <Text>engine</Text>
  })

  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  expect(statuses.at(-1)).toBe('Лимиты: появятся после первого ответа Claude')

  await $.session.measure({
    context: {} as never,
    rateLimits: [
      { kind: 'five_hour', percentUsed: 38, resetsAt: new Date(AT + 2 * HOUR + 15 * 60_000).toISOString() },
      { kind: 'seven_day', percentUsed: 12.5, resetsAt: new Date(AT + 3 * 24 * HOUR + 4 * HOUR).toISOString() },
    ],
    changed: ['rateLimits'],
  })

  return { statuses, clock }
}

test('the band and the status line show what is left, on every surface', async ($, on) => {
  const { statuses, clock } = await start($, on)

  expect(statuses.at(-1)).toBe(
    'Лимиты — 5 ч: осталось 62% (сброс через 2 ч 15 мин) · Неделя: осталось 87.5% (сброс через 3 д 4 ч)',
  )

  for (const surface of SURFACES) {
    const ui = await $.ui.mount({ ...BAND, surface })
    expect(await ui.find({ type: 'Text', text: /осталось 62%.*сброс через 2 ч 15 мин/ })).toBeTruthy()
    expect(await ui.find({ type: 'Text', text: /осталось 87.5%/ })).toBeTruthy()

    const boxes = await ui.findAll({ type: 'Box' })
    const fill = boxes.find(b => b.props.width === '62%')
    expect(fill?.props.backgroundColor).toBe('success')
    const track = boxes.find(b => b.key === undefined && b.props.width === 20)
    expect(track?.props.backgroundColor).toBe(
      surface === 'terminal' ? 'userMessageBackground' : 'promptBorder',
    )
    expect(await ui.find({ type: 'Button', key: 'hide' })).toBeTruthy()
    await ui.unmount()
  }

  // A minute later the status line counts down without a new reading.
  await clock.advance(60_000)
  expect(statuses.at(-1)).toMatch(/5 ч: осталось 62% \(сброс через 2 ч 14 мин\)/)
})

test('/limits always brings the band back; "/limits скрыть" and the button hide it', async ($, on) => {
  await start($, on)
  const shown = async () => {
    const ui = await $.ui.mount({ ...BAND, surface: 'desktop' })
    const isShown = (await ui.find({ type: 'Text', text: /осталось 62%/ })) !== undefined
    await ui.unmount()
    return isShown
  }

  const hidden = await $.command.run({ ...COMMAND, args: 'скрыть' })
  expect(hidden.text).toMatch(/скрыты/)
  expect(await shown()).toBe(false)

  // Typed twice, /limits stays shown: it no longer toggles.
  for (let i = 0; i < 2; i++) {
    const back = await $.command.run({ ...COMMAND, args: '' })
    expect(back.text).toMatch(/^5 ч: осталось 62%/)
    expect(back.text).toMatch(/включены/)
    expect(await shown()).toBe(true)
  }

  const ui = await $.ui.mount({ ...BAND, surface: 'desktop' })
  await ui.press({ key: 'hide' })
  await ui.unmount()
  expect(await shown()).toBe(false)
})

test('nothing is drawn before the first reading', async ($, on) => {
  on('ui.render', ($, e) => {
    const { Text } = $.ui.resolve(e)
    return <Text>engine</Text>
  })

  const ui = await $.ui.mount({ ...BAND, surface: 'desktop' })
  expect((await ui.find({ type: 'Text', text: /engine/ }))?.text).toBe('engine')
  await ui.unmount()
})
