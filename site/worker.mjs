export function prefersMarkdown(accept) {
  const types = new Map()
  for (const item of accept.toLowerCase().split(',')) {
    const [type,...params] = item.trim().split(/\s*;\s*/)
    const q = params.find(p => p.startsWith('q='))
    const value = q ? Number(q.slice(2)) : 1
    types.set(type, value >= 0 && value <= 1 ? value : 0)
  }
  const markdown = types.get('text/markdown') ?? 0
  const html = types.get('text/html') ?? types.get('text/*') ?? types.get('*/*') ?? 0
  return markdown > html
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url)
    if (url.hostname === 'www.blood-native.org' || (url.hostname === 'blood-native.org' && url.protocol === 'http:')) {
      url.protocol = 'https:'
      url.hostname = 'blood-native.org'
      return Response.redirect(url.href, 308)
    }
    if (/^\/(docs|guide)\/?$/.test(url.pathname)) {
      url.pathname = '/guide/getting-started/'
      return Response.redirect(url.href, 308)
    }
    if (/^\/(tour|counter)(?:\/index\.html|\/)?$/.test(url.pathname)) {
      url.pathname = '/examples/'
      return Response.redirect(url.href, 308)
    }
    const path = url.pathname.replace(/index\.md$/, '')
    const guide = /^\/(guide\/[a-z0-9-]+\/)?$/.test(path)
    const negotiate = guide && path === url.pathname
    if (negotiate && prefersMarkdown(request.headers.get('Accept') ?? '')) url.pathname += 'index.md'
    const asset = await env.ASSETS.fetch(new Request(url, request))
    if (!guide || !asset.ok) return asset
    const response = new Response(asset.body, asset)
    if (negotiate) response.headers.append('Vary','Accept')
    const canonical = '<https://blood-native.org' + path + '>; rel="canonical"'
    if (url.pathname.endsWith('index.md')) {
      response.headers.set('Content-Type','text/markdown; charset=utf-8')
      response.headers.set('Link',canonical)
    } else {
      response.headers.set('Link',canonical + ', <' + path + 'index.md>; rel="alternate"; type="text/markdown"')
    }
    return response
  }
}
