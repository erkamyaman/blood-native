import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const read = path => readFileSync('dist/' + path, 'utf8')
const page = read('index.html')
const gallery = read('examples/index.html')
const routes = [...read('sitemap.xml').matchAll(/<loc>(.*?)<\/loc>/g)].map(m=>new URL(m[1]).pathname)
assert.ok(routes.length >= 24)
const titles = new Set()
for (const route of routes) {
  const html = read(route+'index.html')
  assert.ok(html.includes('href="https://erkamyaman.dev/" target="_blank" rel="author noopener noreferrer"'))
  const docs = route.startsWith('/guide/')
  assert.doesNotMatch(html, /<iframe|app\.wasm|{{\w+}}/i)
  for (const [tag, href] of html.matchAll(/<a [^>]*href="([^"]+)"[^>]*>/g)) {
    const url = new URL(href, 'https://blood-native.org')
    if (url.origin === 'https://blood-native.org') assert.doesNotMatch(tag, /target="_blank"/)
    else if (['https:', 'http:'].includes(url.protocol)) {
      assert.match(tag, /target="_blank"/)
      assert.match(tag, /rel="(?:author )?noopener noreferrer"/)
    }
  }
  const meta = JSON.parse(html.match(/application\/ld\+json">([^<]+)/)[1])
  assert.equal(meta['@type'], docs ? 'TechArticle' : 'WebPage')
  assert.equal(meta.url,'https://blood-native.org'+route)
  assert.ok(html.includes('rel="canonical" href="'+meta.url+'"'))
  titles.add(meta.headline)
  if (docs) {
    assert.match(read(route+'index.md'),/^# /)
    assert.ok(html.includes('href="'+route+'" aria-current="page"'))
  }
  for (const [,link] of html.matchAll(/(?:href|src)="([/#][^"]*)"/g)) {
    if(link.startsWith('#')) assert.ok(html.includes('id="'+link.slice(1)+'"'),route+link)
    else if(link.endsWith('/')) assert.ok(routes.includes(link),route+' → '+link)
    else readFileSync('dist'+link)
  }
}
assert.equal(titles.size,routes.length)
assert.ok(read('pagefind/pagefind.js'))
for(const slug of Object.values(JSON.parse(read('anchors.json')))) assert.ok(routes.includes('/guide/'+slug+'/'))
for (const os of ['ios','android']) {
  for (const name of ['springs','style','counter']) {
    assert.ok(gallery.includes('data-device="' + os + '"'))
    assert.ok(gallery.includes('data-example="' + name + '"'))
    const shot = readFileSync('dist/screens/' + os + '-' + name + '.png')
    assert.equal(shot.readUInt32BE(0), 0x89504e47)
    assert.ok(shot.readUInt32BE(16) >= 1080)
  }
}
const {prefersMarkdown} = await import('./worker.mjs')
assert.equal(prefersMarkdown('*/*'),false)
assert.equal(prefersMarkdown('text/markdown'),true)
assert.equal(prefersMarkdown('text/markdown;q=0'),false)
assert.equal(prefersMarkdown('text/html, text/markdown'),false)
assert.equal(prefersMarkdown('text/html;q=0.4, text/markdown'),true)
assert.match(page,/rel="canonical" href="https:\/\/blood-native\.org\/"/)
assert.ok(read('robots.txt').includes('https://blood-native.org/sitemap.xml'))
assert.ok(read('sitemap.xml').includes('<loc>https://blood-native.org/</loc>'))
assert.ok(read('llms.txt').includes('https://blood-native.org/index.md'))
assert.ok(read('index.md').includes('## Motion'))
const {default:worker} = await import('./worker.mjs')
for (const host of ['http://blood-native.org','http://www.blood-native.org','https://www.blood-native.org']) {
  const redirect = await worker.fetch(new Request(host + '/index.md?ref=docs'),{})
  assert.equal(redirect.status,308)
  assert.equal(redirect.headers.get('Location'),'https://blood-native.org/index.md?ref=docs')
}
assert.doesNotMatch(read('index.md'),/\]\(\.\.?\//)
assert.ok(read('index.md').includes('/tree/main/examples/calendar)'))
assert.ok(read('index.md').includes('/blob/main/blood/native/style.blood)'))
const image = readFileSync('dist/plasma-docs.png')
for (const tag of ['property="og:image"', 'name="twitter:image"']) {
  assert.ok(page.includes(tag + ' content="https://blood-native.org/plasma-docs.png"'))
}
for (const [key, offset] of [['width',16], ['height',20]]) {
  assert.ok(page.includes(`property="og:image:${key}" content="${image.readUInt32BE(offset)}"`))
}
for (const route of ['/guide','/docs/']) {
  const redirect = await worker.fetch(new Request('https://blood-native.org'+route),{})
  assert.equal(redirect.headers.get('Location'),'https://blood-native.org/guide/getting-started/')
}
for (const path of ['/','/guide/motion/']) {
  const request = new Request('https://blood-native.org'+path,{headers:{Accept:'text/markdown'}})
  const response = await worker.fetch(request,{ASSETS:{fetch:req=>new Response(read(new URL(req.url).pathname))}})
  assert.equal(await response.text(),read(path+'index.md'))
  assert.match(response.headers.get('Content-Type'),/^text\/markdown/)
  assert.equal(response.headers.get('Vary'),'Accept')
}
for (const route of ['/tour','/tour/','/counter','/counter/','/counter/index.html']) {
  const redirect = await worker.fetch(new Request('https://blood-native.org'+route+'?ref=old'),{})
  assert.equal(redirect.status,308)
  assert.equal(redirect.headers.get('Location'),'https://blood-native.org/examples/?ref=old')
}
for (const route of ['','guide/getting-started/']) {
  assert.match(read(route+'index.html'), /class="studio-banner" href="\/guide\/studio\/"/)
}
const studio = read('guide/studio/index.html')
assert.ok(studio.includes('src="/screens/studio-ios.png"'))
assert.ok(read('llms.txt').includes('https://blood-native.org/guide/studio/index.md'))
for (const asset of ['Studio-macOS-arm64.zip','Studio-Windows-x64.zip','Studio-Linux-x86_64.AppImage']) {
  const alpha = asset.includes('macOS') ? 1 : 4
  const link = `https://github.com/erkamyaman/blood-native-studio/releases/download/v0.1.0-alpha.${alpha}/` + asset
  assert.ok(studio.includes('href="' + link + '"'), asset)
  assert.ok(read('guide/studio/index.md').includes(link), asset)
}
