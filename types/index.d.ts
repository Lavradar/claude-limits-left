export type Limit = { kind: string; percentUsed: number; resetsAt?: string }

declare module 'claude-code' {
  interface PluginState {
    'limits-left': {
      limits: Shaped<Limit[]>
      now: number
      isHidden: boolean
    }
  }
}
