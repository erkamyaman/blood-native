const one = selector => document.querySelector(selector)
const all = selector => [...document.querySelectorAll(selector)]
const phone = one('.phone')
const capture = one('.phone img')
const menu = one('#menu')
const dialog = one('dialog')
const query = one('input')
const tab = (type, button) => all(`[data-${type}]`).forEach(item => item.setAttribute('aria-pressed', item === button))
const descriptions = {
  springs: 'A red ball traces a bouncing path.',
  style: 'A red shape with its radius and rotation settings.',
  counter: 'A counter at zero with Less and More buttons.',
}
for (const button of all('[data-example],[data-device]')) {
  button.onclick = () => {
    tab(button.dataset.device ? 'device' : 'example',button)
    const example = one('[data-example][aria-pressed="true"]')
    const platform = one('[data-device][aria-pressed="true"]')
    const id = example.dataset.example
    phone.dataset.platform = platform.dataset.device
    capture.src = '/screens/' + platform.dataset.device + '-' + id + '.png'
    capture.alt = example.textContent + ' on ' + platform.textContent + '. ' + descriptions[id]
    one('#preview small').textContent = platform.dataset.device === 'ios' ? 'iOS Simulator screenshot' : 'Android emulator screenshot'
  }
}
for (const button of all('[data-copy]')) {
  button.onclick = async () => {
    const code = button.closest('.snippet').querySelector('code')
    try {
      await navigator.clipboard.writeText(code.textContent)
      button.textContent = 'Copied'
    } catch {
      window.getSelection().selectAllChildren(code)
      button.textContent = 'Selected'
    }
    setTimeout(() => button.textContent = 'Copy',1600)
  }
}
if(location.pathname==='/' && location.hash) {
  const aliases = await fetch('/anchors.json').then(r=>r.json()).catch(()=>({}))
  const key = location.hash.slice(1)
  if(key==='preview') location.replace('/examples/'+location.search)
  else if(Object.hasOwn(aliases,key)) location.replace('/guide/'+aliases[key]+'/'+location.search)
}
const toggle = button => {
  if(!button) return
  const panel = document.getElementById(button.getAttribute('aria-controls'))
  const anchor = button === menu ? button.closest('header') : button
  const position = () => {
    if(panel.classList.contains('open'))
      panel.style.setProperty('--menu-top', anchor.getBoundingClientRect().bottom + 'px')
  }
  window.addEventListener('scroll',position,{passive:true})
  window.addEventListener('resize',position)
  button.onclick = () => {
    const other = button === menu ? one('#topics') : menu
    if(other?.getAttribute('aria-expanded')==='true' && !panel.classList.contains('open')) other.click()
    button.setAttribute('aria-expanded',panel.classList.toggle('open'))
    position()
  }
  document.addEventListener('keydown',event=>{
    if(event.key==='Escape' && panel.classList.contains('open')) button.click()
  })
}
toggle(menu)
toggle(one('#topics'))
const current = one('nav [aria-current]')
if(current) current.parentElement.scrollTop = Math.max(0,current.offsetTop-280)
one('#theme').onclick = ()=>{
  const root = document.documentElement
  root.dataset.theme = root.dataset.theme==='dark'?'light':'dark'
  try{localStorage.theme=root.dataset.theme}catch{}
}
let searchId = 0
async function results() {
  const id = ++searchId
  const list = one('#matches')
  list.replaceChildren()
  const term = query.value.trim()
  let rows = [['Getting started','/guide/getting-started/'],['Plasma','/guide/plasma/'],['Expo','/guide/expo/'],['Native examples','/examples/']]
  if (term) {
    list.textContent='Searching…'
    try {
      const engine=await import('/pagefind/pagefind.js')
      const hits=await engine.search(term)
      const data=await Promise.all(hits.results.slice(0,12).map(hit=>hit.data()))
      rows=data.map(d=>[d.meta.title.split(' | ')[0],d.url])
      rows.sort(([a],[b])=>Number(b.toLowerCase()===term.toLowerCase())-Number(a.toLowerCase()===term.toLowerCase()))
    } catch {
      if(id===searchId) list.textContent='Search could not load. Try again.'
      return
    }
  }
  if(id!==searchId) return
  list.replaceChildren()
  for(const [title,url] of rows){
    const a=document.createElement('a')
    a.textContent=title
    a.href=url
    list.append(a)
  }
  if(!rows.length) list.textContent='No matching pages.'
}
query.oninput = results
query.onkeydown = e => {
  if(e.key==='Enter'){e.preventDefault();one('#matches a')?.click()}
}
one('#search').onclick=()=>{
  query.value=''
  results()
  dialog.showModal()
  query.focus()
}
document.addEventListener('keydown',e=>{
  if ((e.key==='/' || ((e.metaKey||e.ctrlKey)&&e.key==='k')) && !dialog.open) {
    e.preventDefault()
    one('#search').click()
  }
})
