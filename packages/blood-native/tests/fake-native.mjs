export class FakeFabric {
  live = new Map()
  commits = []
  commands = []
  calls = { createNode: 0, clone: 0 }
  handler = null
  roots = new Map()

  createNode(tag, view, rootTag, props, handle) {
    this.calls.createNode++
    if (tag % 2) throw new Error(`odd tag ${tag}`)
    return { tag, view, props: clean({}, props), children: [], handle: new WeakRef(handle), sealed: false }
  }

  copy(node, children, props) {
    this.calls.clone++
    return { ...node, props: props ? clean(node.props, props) : node.props, children: children ?? node.children, sealed: false }
  }

  cloneNodeWithNewProps(node, props) {
    return this.copy(node, null, props)
  }

  cloneNodeWithNewChildren(node, children) {
    return this.copy(node, [...children])
  }

  cloneNodeWithNewChildrenAndProps(node, children, props) {
    return this.copy(node, [...children], props)
  }

  appendChild(parent, child) {
    if (parent.sealed) throw new Error('appendChild on a committed node')
    if (!child) throw new Error('appendChild without a child')
    parent.children.push(child)
  }

  createChildSet() {
    return []
  }

  appendChildToSet(set, child) {
    set.push(child)
  }

  completeRoot(rootTag, set) {
    const seen = new Set()
    const seal = (node) => {
      if (seen.has(node.tag)) throw new Error(`tag ${node.tag} is in the tree twice`)
      seen.add(node.tag)
      node.sealed = true
      node.children.forEach(seal)
    }
    set.forEach(seal)
    this.roots.set(rootTag, set)
    this.commits.push(set)
  }

  registerEventHandler(handler) {
    this.handler = handler
  }

  dispatchCommand(node, name, args) {
    this.commands.push({ tag: node.tag, name, args })
  }

  getBoundingClientRect() {
    return [0, 0, 393, 852]
  }

  configureNextLayoutAnimation(config, done) {
    this.animation = config
    done()
  }

  find(match, rootTag = 1) {
    const walk = (node) => {
      if (match(node)) return node
      for (const child of node.children) {
        const found = walk(child)
        if (found) return found
      }
      return null
    }
    for (const node of this.roots.get(rootTag) ?? []) {
      const found = walk(node)
      if (found) return found
    }
    return null
  }

  text(rootTag = 1) {
    const out = []
    const walk = (node) => {
      if (node.view === 'RawText') out.push(node.props.text)
      node.children.forEach(walk)
    }
    ;(this.roots.get(rootTag) ?? []).forEach(walk)
    return out
  }

  sketch(rootTag = 1) {
    const lines = []
    const walk = (node, depth) => {
      const props = Object.fromEntries(Object.entries(node.props).sort(([a], [b]) => (a < b ? -1 : 1)))
      lines.push(`${'  '.repeat(depth)}${node.view} ${JSON.stringify(props)}`)
      node.children.forEach((child) => walk(child, depth + 1))
    }
    ;(this.roots.get(rootTag) ?? []).forEach((node) => walk(node, 0))
    return lines.join('\n')
  }

  send(node, type, event = {}) {
    this.handler(node.handle.deref() ?? null, type, event)
  }

  touch(node, type, x = 10, y = 10) {
    const touch = { pageX: x, pageY: y, locationX: x, locationY: y, identifier: 0 }
    const down = type === 'topTouchStart' || type === 'topTouchMove'
    this.send(node, type, { ...touch, touches: down ? [touch] : [], changedTouches: [touch] })
  }
}

function clean(before, change) {
  const out = { ...before }
  for (const [key, value] of Object.entries(change)) {
    if (value === undefined) continue
    if (value === null) delete out[key]
    else out[key] = value
  }
  return out
}
