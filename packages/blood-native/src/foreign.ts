import type { Device, FoundView } from './device'
import { hasMember } from './modules'

export class Foreign {
  private readonly found: FoundView | null
  private readonly events = new Map<string, number>()
  private readonly objects = new Map<string, any>()

  constructor(
    private readonly name: string,
    private readonly tag: number,
    private readonly device: Device,
  ) {
    this.found = device.view(name)
  }

  get view(): string {
    return this.found?.view ?? 'View'
  }

  get missing(): boolean {
    return !this.found
  }

  event(type: string): number | undefined {
    return this.events.get(type)
  }

  prop(key: string, id: number, value: unknown, described: boolean): unknown {
    this.objects.get(key)?.release?.()
    this.objects.delete(key)
    const type = `top${key.slice(2)}`
    if (key.startsWith('on') && value === true) this.events.set(type, id)
    else this.events.delete(type)
    if (!described) return value
    const object: any = this.found && this.device.object(value as string)
    if (!object) return null
    this.objects.set(key, object)
    const shared = object.__expo_shared_object_id__
    return typeof shared === 'number' ? shared : object
  }

  async call(name: string, json: string, dispatch: (args: unknown[]) => void): Promise<void> {
    if (!this.found) return
    const { functions } = this.found
    const parts = name.split('.')
    const [prop, method] = parts
    const object = parts.length === 2 ? this.objects.get(prop) : undefined
    try {
      const args = JSON.parse(json)
      if (!Array.isArray(args)) throw new Error('arguments must be an array')
      if (object && hasMember(object, method)) {
        if (typeof object[method] === 'function') await object[method](...args)
        else object[method] = args[0]
      } else if (object && (method === '__proto__' || method === 'constructor' || method === 'prototype' || Object.hasOwn(Object.prototype, method))) {
        throw new Error('there is no such function')
      } else if (!functions) {
        dispatch(args)
      } else if (Object.hasOwn(functions, name)) {
        await functions[name].apply({ nativeTag: this.tag }, args)
      } else {
        throw new Error('there is no such function')
      }
    } catch (error) {
      console.warn(`Blood Native: ${name} of ${this.name} failed: ${(error as Error).message}`)
    }
  }

  close(): void {
    for (const object of this.objects.values()) object.release?.()
    this.objects.clear()
  }
}
