import { expect, mock, test } from 'claude-code/testing'

const BAND = {
  plugin: 'limits-left',
  component: 'AbovePrompt',
  props: {
    hasSurvey: false,
    isWorking: false,
    maxRows: 10,
    bodyColumns: 80,
    scroll: { offset: 0, bodyRows: 9 },
    view: {},
  },
} as const

const HOUR = 3_600_000

test('the band shows what is left of each window, on every surface', async ($, on) => {
  const statuses: (string | undefined)[] = []
  const at = Date.parse('2026-11-05T10:00:00Z')
  const clock = mock.clock(on, { now: at })

  on('command.register', () => ({ value: { command: 'limits' } }))
  on('session.usage', () => ({
    value: { startedAt: 0, context: {} as never, rateLimits: [] },
  }))
  on('ui.status', (_, e) => (statuses.push(e.text), { value: undefined }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('session.measure', (_, e) => ({ changed: e.changed }))

  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  expect(statuses.at(-1)).toBe('Лимиты: появятся после первого ответа Claude')

  await $.session.measure({
    context: {} as never,
    rateLimits: [
      { kind: 'five_hour', percentUsed: 38, resetsAt: new Date(at + 2 * HOUR + 15 * 60_000).toISOString() },
      { kind: 'seven_day', percentUsed: 12.5, resetsAt: new Date(at + 3 * 24 * HOUR + 4 * HOUR).toISOString() },
    ],
    changed: ['rateLimits'],
  })

  expect(statuses.at(-1)).toMatch(/^Лимиты — 5 ч: осталось 62% \(сброс через 2 ч 15 мин\) · Неделя: осталось 87.5% \(сброс через 3 д 4 ч\)$/)

  for (const surface of ['terminal', 'desktop', 'vscode', 'mobile'] as const) {
    const ui = await $.ui.mount({ ...BAND, surface })
    const five = await ui.find({ type: 'Text', text: /5 ч.*осталось 62%/ })
    expect(five).toBeTruthy()
    const week = await ui.find({ type: 'Text', text: /Неделя.*осталось 87.5%/ })
    expect(week).toBeTruthy()
    await ui.unmount()
  }

  // A minute later the status line counts down without a new reading.
  await clock.advance(60_000)
  expect(statuses.at(-1)).toMatch(/5 ч: осталось 62% \(сброс через 2 ч 14 мин\)/)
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
