import { copyFileSync, mkdirSync, rmSync, readFileSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import MarkdownIt from 'markdown-it'

process.chdir(fileURLToPath(new URL('.', import.meta.url)))
const read = file => readFileSync(file, 'utf8')
const out = 'dist/'
mkdirSync(out, { recursive: true })
// Remove old generated demos when rebuilding a previous checkout.
for (const name of ['counter','tour','guide','examples','pagefind']) rmSync(out + name, { recursive:true, force:true })
mkdirSync(out+'screens', {recursive:true})
for (const os of ['android','ios']) {
  for (const name of ['springs','style','counter']) {
    const file = 'screens/' + os + '-' + name + '.png'
    copyFileSync(file, out+file)
  }
}
copyFileSync('screens/studio-ios.png',out+'screens/studio-ios.png')
for (const name of ['pulse','lists','controls']) {
  const file = 'screens/ios-' + name + '.png'
  copyFileSync(file, out+file)
}
copyFileSync('../assets/logo-drip.svg', out+'logo-drip.svg')
copyFileSync('node_modules/@fontsource-variable/geist/files/geist-latin-wght-normal.woff2', out+'geist.woff2')
copyFileSync('node_modules/@fontsource-variable/geist/LICENSE', out+'geist-license.txt')
const fonts = 'node_modules/@fontsource-variable/jetbrains-mono/'
copyFileSync(fonts + 'files/jetbrains-mono-latin-wght-normal.woff2', out + 'mono.woff2')
copyFileSync(fonts + 'LICENSE', out + 'font-license.txt')
for (const file of ['screen.css','reader.js','../assets/logo-drip-dark.svg','../assets/mark-dark.svg']) {
  copyFileSync(file, out + file.split('/').pop())
}

const repo = 'https://github.com/erkamyaman/blood-native/'
const md = new MarkdownIt()
const escape = md.utils.escapeHtml
const sourceLink = href => {
  const view = /\.[\w-]+$/.test(href.split(/[?#]/)[0]) ? 'blob' : 'tree'
  return new URL(href, repo + view + '/main/docs/').href
}
md.renderer.rules.link_open = (tokens,i,options,env,self) => {
  const token = tokens[i]
  const href = token.attrGet('href')
  if (href.startsWith('#')) token.attrSet('href', '/guide/' + href.slice(1) + '/')
  else if (!href.startsWith('/') && !/^[a-z]+:/i.test(href)) token.attrSet('href', sourceLink(href))
  const url = new URL(token.attrGet('href'), origin)
  if (['http:', 'https:'].includes(url.protocol) && url.origin !== origin) {
    token.attrSet('target', '_blank')
    token.attrSet('rel', 'noopener noreferrer')
  }
  return self.renderToken(tokens,i,options)
}
md.renderer.rules.fence = (tokens, i) => {
  const {content, info} = tokens[i]
  const code = escape(content.trimEnd()).replace(/(&quot;.*?&quot;|\b(?:pub|fn|let|mut|if|else|struct|enum|match|namespace|move|test|assert|const|import|return)\b)/g, word => word.startsWith('&') ? '<i>' + word + '</i>' : '<b>' + word + '</b>')
  return `<div class="snippet"><div>${escape(info || 'code')}<button data-copy>Copy</button></div><pre tabindex="0"><code>${code}</code></pre></div>`
}

const origin = 'https://blood-native.org'
const template = read('index.html')
const slug = s => s.toLowerCase().replace(/[^a-z0-9 ]/g,'').replaceAll(' ','-')
const paths = []
function publish(path,kind,title,description,content) {
  if (paths.includes(path)) throw Error('Duplicate URL ' + path)
  paths.push(path)
  const url = origin + path
  const schema = {
    '@context':'https://schema.org', '@type':kind === 'docs' ? 'TechArticle' : 'WebPage',
    headline:title, url, description, image:origin+'/plasma-docs.png', inLanguage:'en',
    author:{'@type':'Person',name:'Erkam Yaman',url:'https://github.com/erkamyaman'},
    about:{'@type':'SoftwareSourceCode',name:'Blood Native',programmingLanguage:'Blood',codeRepository:repo}
  }
  const banner = path === '/' || path === '/guide/getting-started/' ? read('studio-banner.html') : ''
  const values = {banner,title:escape(title),url,description:escape(description),kind,content,
    type:kind === 'docs' ? 'article' : 'website', schema:JSON.stringify(schema).replace(/</g,'\\u003c'),
    markdown:kind === 'docs' ? path+'index.md' : '/index.md'}
  const folder = 'dist'+path
  mkdirSync(folder,{recursive:true})
  writeFileSync(folder+'index.html', template.replace(/\{\{(\w+)\}\}/g, (_,key)=>values[key]))
}
for (const file of ['social.png','plasma-docs.png']) copyFileSync('../assets/social.png',out+file)
const counter = read('../examples/counter/src/main.blood').match(/pub fn on[\s\S]+?\n}/)[0]
publish('/','home','Blood Native | Native apps written in Blood','Build iOS and Android apps in Blood with Plasma. Expo is also supported.',
  read('home.html').replace('{{counter}}',()=>md.renderer.rules.fence([{content:counter, info:'main.blood'}],0)))
publish('/examples/','examples-page','Native examples | Blood Native','Compare Springs, Style and Counter on iOS and Android.',read('examples.html'))
const guide = read('../docs/GUIDE.md').replace(/<!--[\s\S]*?-->/g,'').split(/^## /m).slice(1)
const sources = [
  ...['getting-started','start','expo'].map((name,i)=>[read(name+'.md').slice(3),['getting-started','plasma','expo'][i]]),
  [read('studio.md').slice(3),'studio'],
  ...guide.map(section=>[section]),
  [read('questions.md').slice(3),'questions']
]
const topics = sources.map(([section,key])=>{
  const title = section.split('\n')[0].trim()
  const id = key || slug(title)
  const path = '/guide/'+id+'/'
  const body = section.slice(title.length).trim()
  const text = body.replace(/\]\((?!https?:)([^)]+)\)/g,(_,target)=>{
    const link = target.startsWith('/') ? origin+target : target.startsWith('#') ? origin+'/guide/'+target.slice(1)+'/' : sourceLink(target)
    return ']('+link+')'
  })
  return {id,title,path,body,text}
})
const groups = {'getting-started':'Guide','the-shape-of-an-app':'Writing apps','the-outside-world':'Platform APIs',motion:'App behavior',tests:'Testing and release',questions:'Resources'}
const aliases = {intro:'getting-started',plasma:'plasma',expo:'expo',questions:'questions'}
for(const t of topics) aliases['guide-'+t.id]=t.id
writeFileSync(out+'anchors.json',JSON.stringify(aliases))
for (const [i,t] of topics.entries()) {
  const sidebar = topics.map(item=>
    (groups[item.id] ? '<small>'+groups[item.id]+'</small>' : '')+
    `<a href="${item.path}"${item===t?' aria-current="page"':''}>${escape(item.title)}</a>`).join('')
  const outline = []
  const body = md.render(t.body).replace(/<h3>(.*?)<\/h3>/g,(_,label)=>{
    const id = slug(label)
    outline.push(`<a href="#${id}">${label}</a>`)
    return `<h2 id="${id}">${label}</h2>`
  })
  const desc = t.body.split('\n')[0].replace(/\[([^\]]+)\]\(.*?\)/g,'$1').replace(/[*`#]/g,'').trim()
  const next = (page,label)=>page?`<a href="${page.path}"><small>${label}</small>${escape(page.title)}</a>`:'<span></span>'
  const main = `<main id="main">
    <button id="topics" aria-controls="navigation" aria-expanded="false">Browse docs <span>＋</span></button>
    <nav id="navigation" aria-label="Documentation">${sidebar}</nav>
    <article><div data-pagefind-body><h1 id="overview">${escape(t.title)}</h1>${body}</div>
    <div class="paging">${next(topics[i-1],'Previous')}${next(topics[i+1],'Next')}</div></article>
    <aside>${outline.length?'<small>On this page</small><a href="#overview">Overview</a>'+outline.join(''):''}
    <small>Resources</small><a href="${t.path}index.md">Markdown</a><a href="/examples/">Native examples</a>
    <a href="${repo}tree/main/examples" target="_blank" rel="noopener noreferrer">Source code ↗</a></aside>
  </main>`
  publish(t.path,'docs',t.title+' | Blood Native docs',desc.length>35?desc.slice(0,185):t.title+' in Blood Native. Read the guide and try the examples.',main)
  writeFileSync('dist'+t.path+'index.md','# '+t.title+'\n\n'+t.text+'\n')
}
writeFileSync(out+'index.md','# Blood Native\n\n'+topics.map(t=>'## '+t.title+'\n\n'+t.text).join('\n\n'))
writeFileSync(out+'llms.txt','# Blood Native\n\n> Build native iOS and Android apps in Blood using Plasma or Expo.\n\n## Documentation\n\n- [Full guide]('+origin+'/index.md)\n- [Native screenshots]('+origin+'/examples/)\n'+topics.map(t=>'- ['+t.title+']('+origin+t.path+'index.md)').join('\n')+'\n')
writeFileSync(out+'robots.txt','User-agent: *\nAllow: /\nSitemap: '+origin+'/sitemap.xml\n')
writeFileSync(out+'sitemap.xml','<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">'+paths.map(path=>'<url><loc>'+origin+path+'</loc></url>').join('\n')+'</urlset>\n')
