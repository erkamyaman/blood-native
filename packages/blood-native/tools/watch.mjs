import { lstatSync, readdirSync, realpathSync, statSync, watch } from 'node:fs'
import { basename, dirname, join, relative, resolve, sep } from 'node:path'

export function watchFolder(folder, changed, failed) {
  const root = resolve(folder)
  const watchers = new Map()
  let closed = false
  let starting = true
  const forget = (path) => {
    for (const [followed, watcher] of watchers) {
      if (followed !== path && !followed.startsWith(path + sep)) continue
      watcher.close()
      watchers.delete(followed)
    }
  }
  const stop = () => {
    closed = true
    for (const watcher of watchers.values()) watcher.close()
    watchers.clear()
  }
  const listen = (path, directory, event) => {
    const watcher = watch(directory, (kind, name) => {
      if (watchers.get(path) === watcher) event(kind, name)
    })
    watcher.on('error', (error) => {
      if (watchers.get(path) === watcher) failed(error)
    })
    watchers.set(path, watcher)
  }
  const inspect = (path, entry, told, ancestors) => {
    if (closed) return
    if (entry.isDirectory()) return follow(path, told, ancestors)
    if (!entry.isSymbolicLink()) return
    const info = statSync(path)
    if (info.isDirectory()) return follow(path, told, ancestors)
    if (info.isFile()) {
      const target = realpathSync(path)
      listen(path, dirname(target), (_, name) => {
        if (!name || name === basename(target)) changed(relative(root, path))
      })
    }
  }
  const follow = (path, told, ancestors = []) => {
    const directory = realpathSync(path)
    if (ancestors.includes(directory)) return
    const chain = [...ancestors, directory]
    listen(path, path, (kind, name) => {
      if (!name) return changed(null)
      const target = join(path, name)
      changed(relative(root, target))
      if (!closed && kind === 'rename') {
        forget(target)
        attempt(() => inspect(target, lstatSync(target), true, chain))
      }
    })
    for (const entry of readdirSync(path, { withFileTypes: true })) {
      if (closed) return
      const target = join(path, entry.name)
      if (told) changed(relative(root, target))
      attempt(() => inspect(target, entry, told, chain))
    }
  }
  const attempt = (step) => {
    try {
      step()
    } catch (error) {
      if (['ENOENT', 'ENOTDIR'].includes(error.code)) return
      if (starting) throw error
      failed(error)
    }
  }

  try {
    follow(root, false)
    starting = false
  } catch (error) {
    stop()
    throw error
  }
  return stop
}
