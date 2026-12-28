import { lstatSync, readdirSync, watch } from 'node:fs'
import { join, relative, sep } from 'node:path'

export function watchFolder(folder, changed, failed) {
  if (process.platform !== 'linux') {
    const watcher = watch(folder, { recursive: true }, (_, name) => changed(name))
    watcher.on('error', failed)
    return () => watcher.close()
  }

  const watchers = new Map()
  const forget = (path) => {
    for (const [followed, watcher] of watchers) {
      if (followed !== path && !followed.startsWith(path + sep)) continue
      watcher.close()
      watchers.delete(followed)
    }
  }
  const follow = (path, told) => {
    const watcher = watch(path, (kind, name) => {
      if (!name) return changed(null)
      const target = join(path, name)
      changed(relative(folder, target))
      if (kind === 'rename') look(target)
    })
    watcher.on('error', failed)
    watchers.set(path, watcher)
    for (const entry of readdirSync(path, { withFileTypes: true })) {
      const target = join(path, entry.name)
      if (told) changed(relative(folder, target))
      if (entry.isDirectory()) attempt(() => follow(target, told))
    }
  }
  const look = (path) => {
    forget(path)
    attempt(() => {
      if (lstatSync(path).isDirectory()) follow(path, true)
    })
  }
  const attempt = (step) => {
    try {
      step()
    } catch (error) {
      if (!['ENOENT', 'ENOTDIR'].includes(error.code)) failed(error)
    }
  }

  try {
    follow(folder, false)
  } catch (error) {
    forget(folder)
    throw error
  }
  return () => forget(folder)
}
