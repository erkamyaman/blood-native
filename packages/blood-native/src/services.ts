import { fetch as expoFetch } from 'expo/fetch'
import { stream } from './stream'
import { requireOptionalNativeModule } from 'expo'
import { AccessibilityInfo, Alert, Appearance, AppState, Linking, Platform, Share, StatusBar, Vibration } from 'react-native'
import { Modules, rebuild, text, type Method, type Module } from './modules'
import { updateMethods } from './updates'
import { loadSaved } from './storage'

const STORE = 'blood-native.json'

class Store {
  private values: Record<string, string> | null = null
  private pending: ReturnType<typeof setTimeout> | null = null
  private dirty = false

  constructor() {
    AppState.addEventListener('change', () => this.flush())
  }

  private file(name = STORE): any {
    const { File, Paths } = require('expo-file-system')
    return new File(Paths.document, name)
  }

  private read(file: any): Record<string, string> | null {
    if (!file.exists) return null
    const data = file.textSync()
    try {
      const value = JSON.parse(data)
      if (value && typeof value === 'object' && !Array.isArray(value) && Object.values(value).every((item) => typeof item === 'string')) return value
    } catch {}
    return null
  }

  private keepUnreadable(file: any, name: string): void {
    if (!file.exists || this.read(file)) return
    const prefix = `${name}.corrupt-${Date.now()}`
    let destination = this.file(prefix)
    for (let i = 1; destination.exists; i++) destination = this.file(`${prefix}-${i}`)
    file.moveSync(destination)
  }

  private open(): Record<string, string> {
    if (this.values) return this.values
    const values = this.read(this.file()) ?? this.read(this.file(`${STORE}.pending`))
    return this.values = Object.assign(Object.create(null), values)
  }

  private save(): void {
    const pendingName = `${STORE}.pending`
    this.keepUnreadable(this.file(), STORE)
    this.keepUnreadable(this.file(pendingName), pendingName)
    const main = this.file()
    if (!main.exists && this.file(pendingName).exists) this.file(pendingName).moveSync(main)
    const pending = this.file(pendingName)
    const data = JSON.stringify(this.values)
    pending.writeSync(data)
    if (pending.textSync() !== data) throw new Error('Incomplete save')
    pending.moveSync(main, { overwrite: true })
  }

  get(name: string): string | undefined {
    return this.open()[name]
  }

  set(name: string, value: string): void {
    this.open()[name] = value
    this.schedule()
  }

  remove(name: string): void {
    const values = this.open()
    if (!Object.hasOwn(values, name) && !this.dirty) return
    delete values[name]
    this.schedule()
  }

  private schedule(): void {
    this.dirty = true
    this.pending ??= setTimeout(() => this.flush(), 100)
    if (AppState.currentState === 'background') this.flush()
  }

  private flush(): void {
    if (!this.pending) return
    clearTimeout(this.pending)
    this.pending = null
    try {
      this.save()
      this.dirty = false
    } catch (error) {
      console.warn(`Blood Native could not save: ${(error as Error).message}`)
    }
  }
}

export const store = new Store()

function clipboard(method: 'copy' | 'read' | 'hasText'): Method {
  return (args, answer) => {
    if (!Array.isArray(args) || (method === 'copy' ? args.length !== 1 || typeof args[0] !== 'string' : args.length !== 0)) {
      return answer(false, 400, '')
    }
    const board = requireOptionalNativeModule<any>('ExpoClipboard')
    if (!board) return answer(false, 404, 'Install expo-clipboard and rebuild the app')
    const failed = (error: unknown) => answer(false, 0, text(error))
    if (method === 'copy') {
      board.setStringAsync(args[0], {}).then((ok: boolean) => answer(ok, ok ? 200 : 0, ''), failed)
      return
    }
    board.hasStringAsync().then(async (has: boolean) => {
      if (method === 'hasText') return answer(true, 200, String(has))
      if (!has) return answer(false, 404, '')
      const value = await board.getStringAsync({})
      answer(true, 200, value)
    }).catch(failed)
  }
}

const builtIn: Record<string, Record<string, Method>> = {
  http: {
    fetch([url, options], answer) {
      const abort = new AbortController()
      fetch(url, { ...options, signal: abort.signal })
        .then(async (response) => answer(response.ok, response.status, await response.text()))
        .catch((error) => answer(false, 0, text(error)))
      return () => abort.abort()
    },
  },
  storage: {
    load: loadSaved((name) => store.get(name)),
    set([name, value]) {
      store.set(name, value)
    },
    remove([name]) {
      store.remove(name)
    },
    get([name], answer) {
      const value = store.get(name)
      setTimeout(() => answer(value !== undefined, value === undefined ? 404 : 200, value ?? ''), 0)
    },
  },
  haptics: {
    play([kind]) {
      const haptics = requireOptionalNativeModule<any>('ExpoHaptics')
      if (!haptics) Vibration.vibrate(10)
      else if (kind === 'select') haptics.selectionAsync()
      else if (kind === 'success' || kind === 'warning' || kind === 'error') haptics.notificationAsync(kind)
      else haptics.impactAsync(kind)
    },
  },
  linking: {
    canOpenURL(args, answer) {
      if (!Array.isArray(args) || args.length !== 1 || typeof args[0] !== 'string' || !/^[a-z][a-z0-9+.\-]*:/i.test(args[0])) {
        return answer(false, 400, '')
      }
      Linking.canOpenURL(args[0]).then(
        (available) => answer(true, 200, String(available)),
        (error) => answer(false, 0, text(error)),
      )
    },
    openSettings(args, answer) {
      if (!Array.isArray(args) || args.length !== 0) return answer(false, 400, '')
      Linking.openSettings().then(
        () => answer(true, 200, ''),
        (error) => answer(false, 0, text(error)),
      )
    },
    openURL(args, answer) {
      if (!Array.isArray(args) || args.length !== 1 || typeof args[0] !== 'string') return answer(false, 400, '')
      const scheme = args[0].replace(/[\u0000-\u0020]+/g, '').match(/^([a-z][a-z0-9+.\-]*):/i)?.[1]?.toLowerCase()
      if (scheme === 'javascript' || scheme === 'vbscript' || scheme === 'data') return answer(false, 400, '')
      Linking.openURL(args[0]).then(
        () => answer(true, 200, ''),
        (error) => answer(false, 0, text(error)),
      )
    },
  },
  share: {
    text([message], answer) {
      Share.share({ message }).then(
        (result) => answer(result.action === Share.sharedAction, 200, result.action),
        (error) => answer(false, 0, text(error)),
      )
    },
  },
  clipboard: {
    copy: clipboard('copy'),
    read: clipboard('read'),
    hasText: clipboard('hasText'),
  },
  console: {
    log([line]) {
      console.log(line)
    },
  },
  'blood-native:screen-reader': {
    announce([words]) {
      AccessibilityInfo.announceForAccessibility(words)
    },
  },
  statusbar: {
    style([style]) {
      const dark = Appearance.getColorScheme() === 'dark'
      if (style === 'auto' && Platform.OS === 'ios') StatusBar.setBarStyle('default', true)
      else StatusBar.setBarStyle(style === 'light' || (style === 'auto' && dark) ? 'light-content' : 'dark-content', true)
    },
  },
  alert: {
    ask([title, message, choices], answer) {
      const buttons = choices.map(([label, style]: [string, 'default' | 'cancel' | 'destructive'], index: number) => ({
        text: label,
        style,
        onPress: () => answer(true, index, label),
      }))
      if (Platform.OS === 'android' && buttons.length > 3) {
        const missing = buttons.slice(3).map((button: { text: string }) => button.text)
        console.warn(`Blood Native: a question on Android has room for three choices. Missing: ${missing.join(', ')}`)
      }
      Alert.alert(title, message, buttons.length > 0 ? buttons : undefined)
      if (buttons.length === 0) answer(true, 0, '')
    },
  },
}

const events: Record<string, Module> = {
  app: {
    addListener: (_: string, run: (state: string) => void) => AppState.addEventListener('change', run),
  },
  linking: {
    addListener(_: string, run: (url: string) => void, first: boolean) {
      if (first) Linking.getInitialURL().then((url) => url && run(url), () => {})
      return Linking.addEventListener('url', ({ url }) => run(url))
    },
  },
}

export class Services extends Modules {
  constructor() {
    const updates = updateMethods()
    super({
      name: 'this app',
      events: (module, event) => (module === 'http' && event === 'stream' ? stream(expoFetch) : undefined),
      advice: (module) => Object.hasOwn(builtIn, module) ? '' : rebuild,
      builtIn: (module, method) => {
        if (module === 'ExpoUpdates' && Object.hasOwn(updates, method)) return updates[method]
        return Object.hasOwn(builtIn, module) && Object.hasOwn(builtIn[module], method) ? builtIn[module][method] : undefined
      },
      find: (module) => {
        if (Object.hasOwn(events, module)) return events[module]
        if (Object.hasOwn(Object.prototype, module)) return undefined
        return requireOptionalNativeModule<any>(module)
      },
    })
  }
}
