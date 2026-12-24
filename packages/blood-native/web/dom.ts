import { color, css } from './css'

type Props = Record<string, any>
type Send = (handle: unknown, type: string, event: Props) => void

interface Family {
  tag: number
  view: string
  handle: unknown
  element: HTMLElement | null
  inner: HTMLElement | null
  shown: Node | null
  style: Props
  count: number
}

interface Node {
  family: Family
  props: Props
  children: Node[]
}

export interface Shape {
  top: number
  bottom: number
}

const owner = new WeakMap<Element, Node>()
const BAR = 44
const LARGE = 52
const PRESS_KEYS = ['Enter', ' ']

export class DomFabric {
  private send: Send = () => {}
  private animation: Props | null = null
  private held: Node | null = null
  private keyed: Node | null = null
  private quiet = true

  constructor(
    private readonly root: HTMLElement,
    private readonly shape: Shape,
  ) {
    const touch = (type: string) => (event: PointerEvent) => this.touch(type, event)
    root.addEventListener('pointerdown', touch('topTouchStart'))
    addEventListener('pointermove', touch('topTouchMove'))
    addEventListener('pointerup', touch('topTouchEnd'))
    addEventListener('pointercancel', touch('topTouchCancel'))
    addEventListener('resize', () => this.measure())
    root.addEventListener('keydown', (event) => this.key(event))
    addEventListener('keyup', (event) => {
      if (PRESS_KEYS.includes(event.key)) this.touchKeyed('topTouchEnd')
    })
    root.addEventListener('focusout', () => this.touchKeyed('topTouchCancel'))
  }

  registerEventHandler(send: Send): void {
    this.send = send
  }

  createNode(tag: number, view: string, _root: number, props: Props, handle: unknown): Node {
    return {
      family: { tag, view, handle, element: null, inner: null, shown: null, style: {}, count: 0 },
      props: merge({}, props),
      children: [],
    }
  }

  cloneNodeWithNewProps(node: Node, props: Props): Node {
    return { family: node.family, props: merge(node.props, props), children: node.children }
  }

  cloneNodeWithNewChildren(node: Node, children: Node[]): Node {
    return { family: node.family, props: node.props, children: [...children] }
  }

  cloneNodeWithNewChildrenAndProps(node: Node, children: Node[], props: Props): Node {
    return { family: node.family, props: merge(node.props, props), children: [...children] }
  }

  appendChild(parent: Node, child: Node): void {
    parent.children.push(child)
  }

  createChildSet(): Node[] {
    return []
  }

  appendChildToSet(set: Node[], child: Node): void {
    set.push(child)
  }

  completeRoot(_root: number, set: Node[]): void {
    const animation = this.animation
    this.animation = null
    const before = animation ? this.places() : null
    this.arrange(this.root, set.map((node) => this.show(node)))
    if (before) this.move(before, animation!)
    if (this.quiet) {
      this.quiet = false
      this.measure()
    }
  }

  configureNextLayoutAnimation(config: Props, done: () => void): void {
    this.animation = config
    setTimeout(done, config.duration)
  }

  getBoundingClientRect(node: Node): [number, number, number, number] {
    const rect = node.family.element!.getBoundingClientRect()
    const from = this.root.getBoundingClientRect()
    return [rect.x - from.x, rect.y - from.y, rect.width, rect.height]
  }

  dispatchCommand(node: Node, name: string, args: any[]): void {
    const element = node.family.element as any
    if (!element) return
    if (name === 'focus') setTimeout(() => element.focus({ preventScroll: true }), 0)
    else if (name === 'blur') element.blur()
    else if (name === 'setTextAndSelection') {
      if (args[0] >= node.family.count && args[1] !== null) element.value = args[1]
    } else if (name === 'setValue') element.checked = args[0]
    else if (name === 'scrollTo') element.scrollTo({ left: args[0], top: args[1], behavior: args[2] ? 'smooth' : 'instant' })
  }

  private show(node: Node): HTMLElement {
    const { family } = node
    if (family.shown === node) return family.element!
    const element = (family.element ??= this.make(node))
    owner.set(element, node)
    if (family.shown?.props !== node.props) this.paint(node, element)
    if (family.view === 'RawText') element.textContent = node.props.text ?? ''
    else if (family.view === 'RNSScreen') this.screen(node, element)
    else if (family.view === 'RNSScreenStackHeaderConfig') this.header(node, element)
    else this.arrange(family.inner ?? element, node.children.map((child) => this.show(child)), family.view)
    if (family.view === 'RNSScreenStack') node.children.forEach((child, at) => (child.family.element!.inert = at < node.children.length - 1))
    family.shown = node
    return element
  }

  private arrange(parent: HTMLElement, wanted: HTMLElement[], view = ''): void {
    const keep = new Set<Element>(wanted)
    for (const child of [...parent.children]) {
      if (keep.has(child) || (child as HTMLElement).dataset.leaving) continue
      if (view === 'RNSScreenStack') this.slide(child as HTMLElement, false)
      else child.remove()
    }
    let at = parent.firstElementChild
    for (const child of wanted) {
      while (at && (at as HTMLElement).dataset.leaving) at = at.nextElementSibling
      if (child === at) {
        at = at.nextElementSibling
        continue
      }
      const fresh = !child.isConnected
      parent.insertBefore(child, at)
      if (fresh && view === 'RNSScreenStack' && !this.quiet && parent.children.length > 1) this.slide(child, true)
    }
  }

  private slide(screen: HTMLElement, enter: boolean): void {
    const sheet = screen.dataset.sheet === '1'
    const away = sheet ? 'translateY(100%)' : 'translateX(100%)'
    const under = screen.previousElementSibling as HTMLElement | null
    const timing = { duration: sheet ? 420 : 380, easing: 'cubic-bezier(0.32, 0.72, 0, 1)', fill: 'backwards' as const }
    const frames = [{ transform: away }, { transform: 'none' }]
    if (!enter) screen.dataset.leaving = '1'
    const run = screen.animate(enter ? frames : frames.reverse(), { ...timing, fill: enter ? 'backwards' : 'forwards' })
    if (!enter) run.finished.finally(() => screen.remove())
    if (under && !sheet) {
      const shift = [{ transform: 'none' }, { transform: 'translateX(-28%)' }]
      under.animate(enter ? shift : shift.reverse(), timing)
    }
  }

  private make(node: Node): HTMLElement {
    const { family, props } = node
    const make = (name: string, kind: string): HTMLElement => {
      const element = document.createElement(name)
      element.className = `bn-${kind}`
      return element
    }
    switch (family.view) {
      case 'Paragraph':
        return make('div', 'text')
      case 'VirtualText':
        return make('span', 'span')
      case 'RawText':
        return make('span', 'raw')
      case 'Image':
        return make('div', 'image')
      case 'ActivityIndicatorView':
        return make('div', 'spinner')
      case 'ScrollView': {
        const element = make('div', props.horizontal ? 'strip' : 'scroll')
        element.addEventListener('scroll', () => this.scrolled(family, element), { passive: true })
        return element
      }
      case 'TextInput': {
        const element = make(props.multiline ? 'textarea' : 'input', 'input') as HTMLInputElement
        element.value = props.text ?? ''
        if (props.autoFocus) setTimeout(() => element.focus(), 400)
        const say = (type: string, event: Props) => this.send(family.handle, type, event)
        element.addEventListener('input', () => say('topChange', { text: element.value, eventCount: ++family.count }))
        element.addEventListener('focus', () => say('topFocus', { eventCount: family.count }))
        element.addEventListener('blur', () => say('topBlur', { eventCount: family.count }))
        element.addEventListener('keydown', (event) => {
          if (event.key !== 'Enter' || family.shown?.props.multiline) return
          event.preventDefault()
          say('topSubmitEditing', { text: element.value, eventCount: family.count })
          if (family.shown?.props.submitBehavior === 'blurAndSubmit') element.blur()
        })
        return element
      }
      case 'Switch': {
        const element = make('input', 'switch') as HTMLInputElement
        element.type = 'checkbox'
        element.addEventListener('change', () => this.send(family.handle, 'topChange', { value: element.checked }))
        return element
      }
      default:
        return make('div', family.view === 'RNSScreen' ? 'screen' : family.view === 'RNSScreenStack' ? 'stack' : 'view')
    }
  }

  private paint(node: Node, element: HTMLElement): void {
    const { family, props } = node
    const next = css(props, family.view === 'Paragraph')
    if (family.view === 'Image') {
      const uri = props.source?.[0]?.uri
      if (uri) next.backgroundImage = `url(${JSON.stringify(uri)})`
      next.backgroundSize = props.resizeMode === 'stretch' ? '100% 100%' : (props.resizeMode ?? 'cover')
    } else if (family.view === 'TextInput') {
      const input = element as HTMLInputElement
      input.placeholder = props.placeholder ?? ''
      input.readOnly = props.editable === false
      if (props.maxLength) input.maxLength = props.maxLength
      if (!props.multiline) input.type = props.secureTextEntry ? 'password' : 'text'
      input.inputMode = props.keyboardType === 'number-pad' ? 'numeric' : props.keyboardType === 'decimal-pad' ? 'decimal' : 'text'
      if (props.placeholderTextColor !== undefined) next['--hint'] = color(props.placeholderTextColor)
      if (props.selectionColor !== undefined) next.caretColor = color(props.selectionColor)
    } else if (family.view === 'Switch') {
      ;(element as HTMLInputElement).checked = !!props.value
      if (props.onTintColor !== undefined) next['--on'] = color(props.onTintColor)
    } else if (family.view === 'ActivityIndicatorView') {
      if (props.color !== undefined) next.color = color(props.color)
    } else if (family.view === 'ScrollView') {
      delete next.overflow
      element.classList.toggle('bn-bare', props.showsVerticalScrollIndicator === false || props.showsHorizontalScrollIndicator === false)
      if (props.pagingEnabled) next.scrollSnapType = props.horizontal ? 'x mandatory' : 'y mandatory'
    }
    const role = props.accessibilityRole
    if (role) element.setAttribute('role', role === 'header' ? 'heading' : role)
    if (pressable(props)) element.tabIndex = 0
    else element.removeAttribute('tabindex')
    if (props.accessibilityLabel) element.setAttribute('aria-label', props.accessibilityLabel)
    for (const key of Object.keys(family.style)) if (!(key in next)) put(element, key, '')
    for (const [key, value] of Object.entries(next)) if (family.style[key] !== value) put(element, key, value)
    family.style = next
  }

  private screen(node: Node, element: HTMLElement): void {
    const config = node.children.find((child) => child.family.view === 'RNSScreenStackHeaderConfig')
    const sheet = node.props.stackPresentation === 'formSheet'
    const half = sheet && node.props.sheetAllowedDetents?.[0] < 1
    element.dataset.sheet = sheet ? '1' : ''
    const bar = config && !config.props.hidden
    const large = bar && config.props.largeTitle
    if (sheet) {
      put(element, 'top', half ? '50%' : `${this.shape.top + 8}px`)
      put(element, 'borderRadius', '28px 28px 0 0')
      put(element, 'overflow', 'hidden')
    } else {
      put(element, 'paddingTop', bar && !large ? `${this.shape.top + BAR}px` : '')
    }
    this.arrange(element, node.children.map((child) => this.show(child)))
    const scroll = large ? (element.querySelector('.bn-scroll') as HTMLElement | null) : null
    if (scroll) scroll.style.setProperty('--under', `${this.shape.top + BAR + LARGE}px`)
  }

  private header(node: Node, element: HTMLElement): void {
    const { props } = node
    element.className = `bn-header${props.largeTitle ? ' bn-large' : ''}`
    element.style.cssText = `height:${this.shape.top + BAR}px;padding-top:${this.shape.top}px;display:${props.hidden ? 'none' : 'flex'}`
    if (props.backgroundColor !== undefined) element.style.background = color(props.backgroundColor)
    const title = document.createElement('div')
    title.className = 'bn-title'
    title.textContent = props.title ?? ''
    if (props.titleColor !== undefined) title.style.color = color(props.titleColor)
    const back = document.createElement('button')
    back.className = 'bn-back'
    back.setAttribute('aria-label', 'Back')
    if (props.color !== undefined) back.style.color = color(props.color)
    back.onclick = () => {
      const screen = owner.get(element.parentElement!)
      if (screen) this.send(screen.family.handle, 'topDismissed', { dismissCount: 1 })
    }
    const parts = node.children.map((child) => {
      const part = this.show(child)
      part.className = `bn-part bn-${child.props.type}`
      return part
    })
    const big = document.createElement('div')
    big.className = 'bn-big'
    big.textContent = props.title ?? ''
    if (props.largeTitleColor !== undefined) big.style.color = color(props.largeTitleColor)
    element.replaceChildren(back, title, ...parts, big)
  }

  private scrolled(family: Family, element: HTMLElement): void {
    const screen = element.closest('.bn-screen') as HTMLElement | null
    if (screen) screen.classList.toggle('bn-scrolled', element.scrollTop > 36)
    if (screen) screen.style.setProperty('--slide', `${-element.scrollTop}px`)
    if (this.held) {
      const held = this.held
      this.held = null
      this.send(held.family.handle, 'topTouchCancel', { pageX: 0, pageY: 0 })
    }
    this.send(family.handle, 'topScroll', {
      contentOffset: { x: element.scrollLeft, y: element.scrollTop },
      layoutMeasurement: { width: element.clientWidth, height: element.clientHeight },
      contentSize: { width: element.scrollWidth, height: element.scrollHeight },
    })
  }

  private touch(type: string, event: PointerEvent): void {
    if (type === 'topTouchStart') {
      let at = event.target as Element | null
      while (at && !owner.has(at)) at = at.parentElement
      this.held = at ? (owner.get(at) ?? null) : null
    }
    const node = this.held
    if (!node) return
    if (type === 'topTouchEnd' || type === 'topTouchCancel') this.held = null
    const from = this.root.getBoundingClientRect()
    const zoom = from.width / this.root.offsetWidth || 1
    const pageX = (event.clientX - from.x) / zoom
    const pageY = (event.clientY - from.y) / zoom
    this.touched(node, type, pageX, pageY)
  }

  private key(event: KeyboardEvent): void {
    const node = owner.get(event.target as Element)
    if (!node || !pressable(node.props) || !PRESS_KEYS.includes(event.key)) return
    event.preventDefault()
    if (event.repeat || this.keyed || this.held) return
    this.keyed = node
    this.touchKeyed('topTouchStart')
  }

  private touchKeyed(type: string): void {
    const node = this.keyed
    if (!node) return
    if (type !== 'topTouchStart') this.keyed = null
    const [x, y, width, height] = this.getBoundingClientRect(node)
    this.touched(node, type, x + width / 2, y + height / 2)
  }

  private touched(node: Node, type: string, pageX: number, pageY: number): void {
    this.send(node.family.handle, type, { pageX, pageY, identifier: 0, touches: [], changedTouches: [{ pageX, pageY, identifier: 0 }] })
  }

  private measure(): void {
    const node = owner.get(this.root.firstElementChild!)
    if (!node) return
    this.send(node.family.handle, 'topInsetsChange', {
      insets: { top: this.shape.top, right: 0, bottom: this.shape.bottom, left: 0 },
      frame: { x: 0, y: 0, width: this.root.offsetWidth, height: this.root.offsetHeight },
    })
  }

  private places(): Map<Element, DOMRect> {
    const map = new Map<Element, DOMRect>()
    for (const element of this.root.querySelectorAll('.bn-view, .bn-text, .bn-image')) map.set(element, element.getBoundingClientRect())
    return map
  }

  private move(before: Map<Element, DOMRect>, config: Props): void {
    const easing = config.update.type === 'spring' ? 'cubic-bezier(0.3, 1.5, 0.5, 1)' : 'ease-in-out'
    const shifted = new Map<Element, [number, number]>()
    for (const element of this.root.querySelectorAll('.bn-view, .bn-text, .bn-image')) {
      const old = before.get(element)
      if (!old) {
        if (config.create && before.has(element.parentElement!)) element.animate([{ opacity: 0 }, { opacity: 1 }], { duration: config.duration })
        continue
      }
      const now = element.getBoundingClientRect()
      const [px, py] = shifted.get(element.parentElement!) ?? [0, 0]
      const x = old.x - now.x
      const y = old.y - now.y
      shifted.set(element, [x, y])
      if (Math.abs(x - px) < 0.5 && Math.abs(y - py) < 0.5) continue
      element.animate([{ translate: `${x - px}px ${y - py}px` }, { translate: '0px 0px' }], { duration: config.duration, easing })
    }
  }
}

const pressable = (props: Props): boolean => props.accessible === true && props.collapsable === false

function merge(before: Props, change: Props): Props {
  const out = { ...before }
  for (const [key, value] of Object.entries(change)) {
    if (value === undefined) continue
    if (value === null) delete out[key]
    else out[key] = value
  }
  return out
}

function put(element: HTMLElement, key: string, value: string): void {
  if (key.startsWith('--')) element.style.setProperty(key, value)
  else (element.style as any)[key] = value
}
