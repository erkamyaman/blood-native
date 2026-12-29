import { spawn, spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, realpathSync, writeFileSync, mkdtempSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { fileURLToPath } from 'node:url'

const script = fileURLToPath(import.meta.url)
const repo = fileURLToPath(new URL('../../', import.meta.url))
const cli = join(repo, 'packages/blood-native/bin/blood-native.mjs')
const plasma = join(repo, 'standalone/plasma')
const [action, input, dest, ios, android] = process.argv.slice(2)
const file = 'project.json'

function commands(app, devices) {
  const rows = []
  const add = (id, label, ...args) => rows.push({ id, label, args })
  if (existsSync(join(app,'verify.json'))) add('verify','Find UI bugs',process.execPath,cli,'verify','--project',app)
  add('test','Run regression tests',process.execPath,cli,'test','--project',app)
  for (const [os, device] of Object.entries(devices)) {
    if (!device || device === '-') continue
    const name = os === 'ios' ? 'iPhone' : 'Android'
    add('run-'+os,'Launch on '+name,plasma,'run',os,app,device)
    if (existsSync(join(app,'verify.json'))) {
      const path = JSON.parse(readFileSync(join(app,'verify.json'),'utf8')).expect?.[0]
      if (typeof path === 'string' && /^[a-zA-Z0-9_./-]{1,160}$/.test(path)) add('record-'+os,'Record taps on '+name,plasma,'record',os,app,path,device)
    }
    add('trace-'+os,'Inspect '+name+' trace',plasma,'trace',os,app,device)
    if (existsSync(join(app,'regression.yaml'))) add('replay-'+os,'Replay on '+name,'maestro','--device',device,'test',join(app,'regression.yaml'))
  }
  return rows
}

function failureScreen(folder) {
  try {
    const flow = join(folder,'regression')
    const steps = JSON.parse(readFileSync(join(flow,'commands.json'),'utf8'))
    const failed = steps.findLast(step => step.metadata?.status === 'FAILED')
    if (!failed?.command?.assertConditionCommand) return
    const image = failed.metadata.artifacts?.find(a => a.type === 'SCREENSHOT')
    if (!image || !/^screenshots\/[^/]+\.png$/.test(image.path)) return
    const path = join(flow,image.path)
    if (realpathSync(path) !== join(realpathSync(folder),'regression',image.path)) return
    if (readFileSync(path).subarray(0,8).toString('hex') === '89504e470d0a1a0a') return path
  } catch {}
}

if (action === 'create' && input && dest) {
  const app = realpathSync(input)
  if (!existsSync(join(app,'src/main.blood'))) throw Error('Expected a Blood app with src/main.blood')
  const folder = resolve(dest)
  const config = join(folder,file)
  const devices = {ios,android}
  const rows = commands(app,devices)
  const encode = value => {
    if (/[{}\r\n]/.test(value)) throw Error('Unsupported placeholder in path')
    return JSON.stringify(value)
  }
  const manifest = ['schema = 1','slug = "blood-native"','title = "Blood Native"','tint = "red"','','[capabilities]','exec = true']
  for (const {id,label} of rows) {
    const argv = [process.execPath,script,id,config].map(encode)
    manifest.push('','[[commands]]','name = '+encode(id),'title = '+encode('Blood Native • '+label),'argv = ['+argv.join(', ')+']')
  }
  mkdirSync(folder,{recursive:true})
  const path = join(folder,'switchblade.toml')
  if (existsSync(path)) throw Error('Choose an unused pack folder')
  const env = Object.fromEntries(['PATH','ANDROID_HOME','ANDROID_NDK_HOME','BUILD_TOOLS','JAVA_HOME','BLOOD_TOOLCHAIN'].filter(k=>process.env[k]).map(k=>[k,process.env[k]]))
  writeFileSync(config,JSON.stringify({app,devices,env}),{flag:'wx',mode:0o600})
  writeFileSync(path,manifest.join('\n')+'\n',{flag:'wx'})
  console.log(path)
} else if (input && action !== 'create') {
  const {app,devices,env} = JSON.parse(readFileSync(input,'utf8'))
  const row = commands(app,devices).find(r=>r.id===action)
  if (!row) throw Error('Unavailable command')
  const [bin,...args] = row.args
  if (!process.env.BN_NO_OPEN && /^(run|record|replay)-/.test(action) && dest !== 'worker') {
    const child = spawn(process.execPath,[script,action,input,'worker'],{detached:true,stdio:'ignore'})
    child.unref()
    console.log(row.label+' started')
    process.exit(0)
  }
  const folder = mkdtempSync(join(tmpdir(),'blood-native-'))
  const log = join(folder,'result.txt')
  const replay = action.startsWith('replay-')
  if (replay) args.push('--debug-output',folder,'--flatten-debug-output')
  const run = spawnSync(bin,args,{cwd:repo,encoding:'utf8',env:{...process.env,...env},timeout:300000,maxBuffer:16777216})
  let summary = row.label + (run.status === 0 ? ' completed' : ' failed')
  let found = false
  if (action === 'verify' && run.status === 1) {
    try {
      const result = JSON.parse(run.stdout)
      const count = result.results.filter(r=>r.status==='failed').length
      if (count && existsSync(result.output)) {
        summary = 'Regression tests saved for '+count+' platform'+(count===1?'':'s')
        found = true
      }
    } catch {}
  }
  const screen = replay && run.status === 1 && failureScreen(folder)
  const report = [summary,app,screen && 'Screenshot: '+screen,'Exit '+run.status,run.error?.message,run.stdout,run.stderr].filter(Boolean).join('\n')
  writeFileSync(log,report,{mode:0o600})
  console.log(summary+'\n'+log)
  if (!process.env.BN_NO_OPEN) {
    spawnSync('/usr/bin/open',['-t',log])
    if (screen) spawnSync('/usr/bin/open',['-a','Preview',screen])
  }
  process.exitCode = found ? 0 : run.status ?? 2
} else throw Error('Usage: node pack.mjs create APP NEW_FOLDER [IOS_UDID|-] [ANDROID_SERIAL]')
