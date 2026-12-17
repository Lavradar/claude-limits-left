import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register } from 'claude-code'

import type { Limit } from '../types'

// Bump the shape tag if Limit's fields change: a value stored by an older
// version then reads as the initial [] instead of a mismatched object.
const limits = atom({ plugin: 'limits-left', key: 'limits' } as const, [], {
  shape: 'limits-1',
})
const now = atom({ plugin: 'limits-left', key: 'now' } as const, 0)
const isHidden = atom({ plugin: 'limits-left', key: 'isHidden' } as const, false)

const NAMES: Record<string, string> = {
  five_hour: '5 ч',
  seven_day: 'Неделя',
  seven_day_opus: 'Неделя Opus',
  seven_day_sonnet: 'Неделя Sonnet',
  spend_limit: 'Расход',
}

// Toast once when a window's remaining share drops below each of these.
const WARN_AT = [20, 5]

const nameOf = (kind: string) => NAMES[kind] ?? kind
const leftOf = (l: Limit) => Math.max(0, Math.round((100 - l.percentUsed) * 10) / 10)

const colorOf = (left: number) =>
  left <= 10 ? 'error' : left <= 30 ? 'warning' : 'success'

// Words that make /limits hide the band; anything else shows it.
const HIDE_WORDS = ['скрыть', 'спрятать', 'hide', 'off']

// Relative, so the cloud container's time zone never shows through.
const resetIn = (resetsAt: string | undefined, at: number) => {
  if (!resetsAt) return ''
  const ms = Date.parse(resetsAt) - at
  if (!Number.isFinite(ms)) return ''
  if (ms <= 0) return 'сброс сейчас'
  const minutes = Math.ceil(ms / 60000)
  const d = Math.floor(minutes / 1440)
  const h = Math.floor((minutes % 1440) / 60)
  const m = minutes % 60
  if (d > 0) return `сброс через ${d} д ${h} ч`
  if (h > 0) return `сброс через ${h} ч ${m} мин`
  return `сброс через ${m} мин`
}

const line = (list: Limit[], at: number) =>
  list
    .map(l => {
      const reset = resetIn(l.resetsAt, at)
      return `${nameOf(l.kind)}: осталось ${leftOf(l)}%${reset ? ` (${reset})` : ''}`
    })
    .join(' · ')

let hasMeasured = false
const warned = new Map<string, number>()

function showStatus($: EngineInterface, list: Limit[], at: number) {
  if (list.length > 0) {
    $.ui.status(`Лимиты — ${line(list, at)}`)
  } else {
    $.ui.status(
      hasMeasured
        ? 'Лимиты: нет данных (их сообщают только для подписки Pro/Max)'
        : 'Лимиты: появятся после первого ответа Claude',
    )
  }
}

async function store($: EngineInterface, list: readonly Limit[]) {
  const copy = list.map(({ kind, percentUsed, resetsAt }) => ({
    kind,
    percentUsed,
    resetsAt,
  }))
  const at = await $.clock.now()
  await update($, limits, () => copy)
  await update($, now, () => at)
  showStatus($, copy, at)

  for (const l of copy) {
    const left = leftOf(l)
    const level = WARN_AT.filter(t => left <= t).pop()
    const before = warned.get(l.kind)
    if (level !== undefined && (before === undefined || level < before)) {
      $.ui.toast(`${nameOf(l.kind)}: осталось всего ${left}% лимита`, {
        timeoutMs: 8000,
      })
    }
    if (level === undefined) warned.delete(l.kind)
    else warned.set(l.kind, level)
  }
}

async function hide($: EngineInterface) {
  await update($, isHidden, () => true)
  $.ui.toast('Полоски лимитов скрыты. Вернуть: /limits', { timeoutMs: 6000 })
}

async function tick($: EngineInterface) {
  const at = await $.clock.now()
  await update($, now, () => at)
  showStatus($, await read($, limits), at)
}

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    await $.command.register({
      name: 'limits',
      description: 'Показать остаток лимитов над полем ввода («/limits скрыть» — убрать)',
      argumentHint: '[скрыть]',
    })

    const { rateLimits } = await $.session.usage()
    await store($, rateLimits)

    // Keep "сброс через …" current between turns.
    $.clock.every(60_000, () => void tick($))

    return next(e)
  })

  on('session.measure', async ($, e, next) => {
    hasMeasured = true
    await store($, e.rateLimits)
    return next(e)
  })

  on('command.run', { command: 'limits' }, async ($, e) => {
    const toHide = HIDE_WORDS.includes(e.args.trim().toLowerCase())
    await update($, isHidden, () => toHide)
    const list = await read($, limits)
    const figures =
      list.length > 0
        ? line(list, await $.clock.now())
        : hasMeasured
          ? 'Данных о лимитах нет: их сообщают только при входе по подписке Pro/Max.'
          : 'Данных о лимитах пока нет: они придут с первым ответом Claude.'
    const band = toHide
      ? 'Полоски над полем ввода скрыты. Вернуть: /limits'
      : 'Полоски над полем ввода включены. Убрать: /limits скрыть'
    return { text: `${figures}\n${band}` }
  })

  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    const list = await read($, limits)
    if (e.props.hasSurvey || list.length === 0 || (await read($, isHidden))) {
      return next(e)
    }

    const at = (await read($, now)) || (await $.clock.now())
    const { Box, Text, Button } = $.ui.resolve(e)
    // The app draws a thin track; the terminal a one-row one.
    const isTerminal = e.surface === 'terminal'
    const track = isTerminal ? 'userMessageBackground' : 'promptBorder'
    const barHeight = isTerminal ? 1 : 0.3

    return (
      <Box gap="sm" justifyContent="space-between">
        <Box flexDirection="column" gap="xs" flexGrow={1}>
          {list.map(l => {
            const left = leftOf(l)
            const reset = resetIn(l.resetsAt, at)
            return (
              <Box key={`row-${l.kind}`} gap="sm" alignItems="center">
                <Box width={12}>
                  <Text dimColor>{nameOf(l.kind)}</Text>
                </Box>
                <Box width={20} height={barHeight} backgroundColor={track}>
                  <Box
                    width={`${Math.round(left)}%`}
                    height={barHeight}
                    backgroundColor={colorOf(left)}
                  />
                </Box>
                <Text>
                  осталось {left}%{reset ? <Text dimColor> · {reset}</Text> : null}
                </Text>
              </Box>
            )
          })}
        </Box>
        <Button key="hide" label="Скрыть" onPress={() => hide($)} />
      </Box>
    )
  })
}
