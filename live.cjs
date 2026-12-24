const fs=require('node:fs')
const path=require('node:path')
const {spawn,spawnSync}=require('node:child_process')
const http=require('node:http')
const {setTimeout:wait}=require('node:timers/promises')
process.chdir(__dirname)
if(fs.existsSync('.env'))process.loadEnvFile('.env')
const base=path.resolve('.automation')
const cli=path.join(base,'node_modules/n8n/bin/n8n')
const app='http://127.0.0.1:3030'
const engine='http://127.0.0.1:5678'
const hook=engine+'/webhook/creditwise-week'
const env={...process.env,N8N_USER_FOLDER:base,N8N_HOST:'127.0.0.1',N8N_LISTEN_ADDRESS:'127.0.0.1',
 N8N_PORT:'5678',N8N_PROTOCOL:'http',WEBHOOK_URL:engine+'/',N8N_EDITOR_BASE_URL:engine,
 N8N_DIAGNOSTICS_ENABLED:'false',N8N_VERSION_NOTIFICATIONS_ENABLED:'false',N8N_PERSONALIZATION_ENABLED:'false',
 N8N_TEMPLATES_ENABLED:'false',N8N_COMMUNITY_PACKAGES_ENABLED:'false',N8N_LOG_LEVEL:'info',
 N8N_RUNNERS_BROKER_LISTEN_ADDRESS:'127.0.0.1',N8N_RUNNERS_ENABLED:'true',
 N8N_ENFORCE_SETTINGS_FILE_PERMISSIONS:'false',GENERIC_TIMEZONE:'Asia/Kolkata'}
function command(args){
 const result=spawnSync(process.execPath,[cli,...args],{env,stdio:'inherit',windowsHide:true})
 if(result.status!==0)throw Error('n8n command failed: '+args[0])
}
async function check(url,options){
 try{return await fetch(url,{...options,signal:AbortSignal.timeout(8000)})}catch{return null}
}
async function probe(){
 const r=await check(hook,{method:'POST',headers:{'content-type':'application/json'},body:'{"count":3}'})
 if(!r?.ok)return false
 return JSON.stringify((await r.json()).days)==='[0,2,4]'
}
const children=[]
function run(args,settings,name){
 const out=fs.openSync(path.join(base,name+'.log'),'a')
 const child=spawn(process.execPath,args,{env:settings,stdio:['ignore',out,out],windowsHide:true})
 fs.closeSync(out)
 children.push(child)
 fs.writeFileSync(path.join(base,name+'.pid'),String(child.pid))
 console.log(name+' starting, PID '+child.pid)
 return child
}
async function main(){
 if(!fs.existsSync(cli))throw Error('Install n8n in .automation first. See README.')
 const ai=await require('./ai-start.cjs')()
 if(ai)children.push(ai)
 if(!await check(app)){
   run(['server.js'],{...process.env,PORT:'3030',N8N_WEBHOOK_URL:hook},'creditwise')
   await wait(1000)
 }
 console.log('Open '+app+' for CreditWise. The weekly planner will use its local fallback until n8n is ready.')
 if(!await check(engine+'/healthz')){
   const flag=path.join(base,'published')
   if(!fs.existsSync(flag)){
     command(['import:workflow','--input='+path.resolve('creditwise-n8n.json')])
     command(['publish:workflow','--id=CreditWiseWeek01'])
     fs.writeFileSync(flag,'CreditWiseWeek01')
   }
   const coachFlag=path.join(base,'coach-published')
   if(!fs.existsSync(coachFlag)){
     command(['import:workflow','--input='+path.resolve('creditwise-coach.json')])
     command(['publish:workflow','--id=CreditWiseCoach2'])
     fs.writeFileSync(coachFlag,'CreditWiseCoach2')
   }
   const child=run([cli,'start'],env,'n8n')
   for(let i=0;i<300;i++){
     if(child.exitCode!==null)throw Error('See .automation/n8n.log')
     if((await check(engine+'/healthz/readiness'))?.ok)break
     await wait(1000)
   }
 }
 for(let i=0;i<6;i++){
   if(await probe())break
   if(i===5)throw Error('Webhook failed. See .automation/n8n.log')
   await wait(2000)
 }
 console.log('Live n8n webhook verified.')
 const r=await check(app+'/api/profile')
 if(r?.status!==401)throw Error('Check port 3030')
 console.log('Open '+app+' and select Plan my week after setup.')
 if(children.length)console.log('Keep this window open. Ctrl+C stops services started here.')
}
function stop(){for(const c of children)if(c.exitCode===null)c.kill()}
process.on('SIGINT',stop)
process.on('SIGTERM',stop)
main().catch(error=>{console.error(error);process.exitCode=1})
