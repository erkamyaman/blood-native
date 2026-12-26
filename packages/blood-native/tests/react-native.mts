type Listener = (...values: any[]) => unknown

interface Fake {
  os: string
  dark: boolean
  width: number
  height: number
  bar?: string
  state: string
  link: string | null
  listeners: { change: Listener[]; appearance: Listener[]; keyboard: Record<string, Listener[]>; accessibility: Record<string, Listener[]>; back: Listener[]; state: Listener[]; url: Listener[] }
  runnables: Record<string, Listener>
  opened: string[]
  alerts: any[][]
  views: string[]
  announced: string[]
  reduceMotion: () => Promise<boolean>
}

const listeners: Fake['listeners'] = { change: [], appearance: [], keyboard: {}, accessibility: {}, back: [], state: [], url: [] }
export const fake: Fake = { os: 'ios', dark: false, width: 393, height: 852, state: 'active', link: null, listeners, runnables: {}, opened: [], alerts: [], views: [], announced: [], reduceMotion: async () => false }
const subscribe = (list: Listener[], listener: Listener) => {
  list.push(listener)
  return { remove: () => void list.splice(list.indexOf(listener), 1) }
}
export const Platform = {
  get OS() {
    return fake.os
  },
  get Version() {
    return fake.os === 'ios' ? '27.2' : 36
  },
}
export const Dimensions = {
  get: () => ({ width: fake.width, height: fake.height, fontScale: 1 }),
  addEventListener: (_: string, listener: Listener) => subscribe(listeners.change, listener),
}
export const PixelRatio = { get: () => 3 }
export const Appearance = {
  getColorScheme: () => (fake.dark ? 'dark' : 'light'),
  addChangeListener: (listener: Listener) => subscribe(listeners.appearance, listener),
}
export const Keyboard = { addListener: (name: string, listener: Listener) => subscribe((listeners.keyboard[name] ??= []), listener) }
export const AccessibilityInfo = {
  announceForAccessibility: (words: string) => void fake.announced.push(words),
  addEventListener: (name: string, listener: Listener) => subscribe((listeners.accessibility[name] ??= []), listener),
  isReduceMotionEnabled: () => fake.reduceMotion(),
}
export const BackHandler = { addEventListener: (_: string, listener: Listener) => subscribe(listeners.back, listener) }
export const AppRegistry = { registerRunnable: (name: string, run: Listener) => void (fake.runnables[name] = run) }
export const TurboModuleRegistry = { get: () => null }
export const UIManager = { hasViewManagerConfig: (name: string) => fake.views.includes(name) }
export const Alert = { alert: (...args: unknown[]) => void fake.alerts.push(args) }
export const Linking = {
  openURL: async (url: string) => void fake.opened.push(url),
  getInitialURL: async () => fake.link,
  addEventListener: (_: string, listener: Listener) => subscribe(listeners.url, listener),
}
export const AppState = {
  get currentState() {
    return fake.state
  },
  addEventListener: (_: string, listener: Listener) => subscribe(listeners.state, listener),
}
export const goTo = (state: string) => {
  fake.state = state
  for (const listener of [...listeners.state]) listener(state)
}
export const openLink = (url: string) => {
  for (const listener of [...listeners.url]) listener({ url })
}
export const Share = { sharedAction: 'sharedAction', share: async () => ({ action: 'sharedAction' }) }
export const Vibration = { vibrate() {} }
export const StatusBar = { setBarStyle: (style: string) => void (fake.bar = style) }
export const Image = { resolveAssetSource: (id: number) => ({ uri: `asset-${id}`, width: 1, height: 1, scale: 1 }) }
const wrapper = {}
export const getFabricUIManager = () => wrapper
