const http=require('node:http')
const {readFileSync}=require('node:fs')
const {randomUUID,scrypt,timingSafeEqual}=require('node:crypto')
const {DatabaseSync}=require('node:sqlite')
const {sample,update,analyze,blank,schedule,month}=require('./rules')
const db=new DatabaseSync(process.env.DB_FILE||__dirname+'/profiles.sqlite')
db.exec('CREATE TABLE IF NOT EXISTS profiles (id TEXT PRIMARY KEY, data TEXT NOT NULL)')
db.exec(`CREATE TABLE IF NOT EXISTS accounts (
  id TEXT PRIMARY KEY, email TEXT UNIQUE, salt TEXT, digest BLOB, data TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS sessions (token TEXT PRIMARY KEY, account TEXT, expires INTEGER)`)
const derive=require('node:util').promisify(scrypt)
const hash=(pass,salt)=>derive(pass,salt,64,{N:32768,r:8,p:3,maxmem:67108864})
const hook=process.env.N8N_WEBHOOK_URL
const coach=require('./coach.cjs')
const extended=hook==='http://127.0.0.1:5678/webhook/creditwise-week'
const progress=extended?coach.start(db):null
async function planFor(id,p){
 const ids=coach.current(p).pending.map(t=>t.id)
 try{
   const response=await fetch('http://127.0.0.1:5678/webhook/creditwise-coach',{
     method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({ids}),
     redirect:'error',signal:AbortSignal.timeout(95000)})
   const result=await response.json()
   if(!response.ok||JSON.stringify(result.ids)!==JSON.stringify(ids)||JSON.stringify(result.days)!==JSON.stringify(schedule(ids.length)))throw Error('Invalid schedule')
   const row=db.prepare('SELECT data FROM accounts WHERE id=?').get(id)
   if(!row||JSON.stringify(JSON.parse(row.data))!==JSON.stringify(p))throw Error('Profile changed')
   progress.saveDates(id,ids,result.days)
   return {...result,source:'n8n'}
 }catch(e){console.warn('Coach fallback:',e.message);return week(p)}
}
async function week(profile){
  const count=analyze(profile).tasks.filter(t=>!profile.done[month()]?.includes(t.id)).length
  if(hook&&count){
    try{
      const response=await fetch(hook,{method:'POST',redirect:'error',signal:AbortSignal.timeout(4000),
        headers:{'Content-Type':'application/json',...(process.env.N8N_TOKEN?{'X-Plan-Key':process.env.N8N_TOKEN}:{})},
        body:JSON.stringify({count})})
      const {days}=await response.json()
      if(response.ok&&Array.isArray(days)&&days.length===count&&days.every(n=>Number.isInteger(n)&&n>=0&&n<7))
        return {days,source:'n8n'}
    }catch{}
  }
  return {days:schedule(count),source:hook&&count?'Local · n8n unavailable':'Local'}
}
const files=new Map(['index.html','rules.js','icons.js','app.js','flow.js','style.css'].map(f=>['/'+f,readFileSync(__dirname+'/'+f)]))
http.createServer(async(req,res)=>{
  const path=req.url==='/'?'/index.html':req.url
  res.setHeader('Cache-Control','no-store')
  res.setHeader('X-Content-Type-Options','nosniff')
  function reply(code,data,type='application/json'){
    res.writeHead(code,{'Content-Type':type+'; charset=utf-8'})
    res.end(type==='application/json'?JSON.stringify(data):data)
  }
  if(files.has(path))return reply(200,files.get(path),path.endsWith('.js')?'text/javascript':path.endsWith('.css')?'text/css':'text/html')
  if(!['/api/profile','/api/login','/api/register','/api/logout','/api/demo','/api/week','/api/progress'].includes(path))return reply(404,{error:'Unknown route'})
  try{
    let body=''
    if(req.method==='POST'){
      if(req.headers['content-type']!=='application/json')return reply(415,{error:'JSON required'})
      for await(const chunk of req){body+=chunk;if(body.length>4096)return reply(413,{error:'Too large'})}
    }else if(req.method!=='GET')return reply(405,{error:'Unsupported method'})
    const input=body?JSON.parse(body):{}
    if(req.method!=='POST'&&path!=='/api/profile')return reply(405,{error:'POST required'})
    const token=req.headers.cookie?.match(/(?:^|; *)cw=([a-f0-9-]{36})(?:;|$)/)?.[1]||''
    function end(){
      db.prepare('DELETE FROM sessions WHERE token=? OR expires<=?').run(token,Date.now())
      db.exec('DELETE FROM accounts WHERE email IS NULL AND id NOT IN (SELECT account FROM sessions)')
      res.setHeader('Set-Cookie','cw=; HttpOnly; SameSite=Strict; Max-Age=0; Path=/')
    }
    if(path==='/api/logout'){end();return reply(200,{})}
    if(['/api/login','/api/register','/api/demo'].includes(path)){
      let id=randomUUID()
      if(path==='/api/demo'){
        db.prepare('INSERT INTO accounts(id,data) VALUES (?,?)').run(id,JSON.stringify(sample()))
      }else{
        const email=String(input.email||'').trim().toLowerCase()
        const pass=input.password
        if(!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)||email.length>254||typeof pass!=='string'||pass.length<10||pass.length>128)
          return reply(400,{error:'Use a valid email and 10–128 character password.'})
        const user=db.prepare('SELECT id,salt,digest FROM accounts WHERE email=?').get(email)
        const salt=user?.salt||randomUUID()
        const digest=await hash(pass,salt)
        if(path==='/api/register'){
          if(!db.prepare('INSERT OR IGNORE INTO accounts VALUES (?,?,?,?,?)').run(id,email,salt,digest,JSON.stringify(blank())).changes)
            return reply(409,{error:'Email already registered. Please log in.'})
        }else{
          if(!user||!timingSafeEqual(user.digest,digest))return reply(401,{error:'Incorrect email or password.'})
          id=user.id
        }
      }
      const key=randomUUID()
      db.prepare('INSERT INTO sessions VALUES (?,?,?)').run(key,id,Date.now()+86400000)
      end()
      res.setHeader('Set-Cookie','cw='+key+'; HttpOnly; SameSite=Strict; Max-Age=86400; Path=/')
      return reply(200,{ok:true})
    }
    const row=db.prepare('SELECT id,email,data FROM accounts JOIN sessions ON account=id WHERE token=? AND expires>?').get(token,Date.now())
    if(!row)return reply(401,{error:'Please log in.'})
    let profile=JSON.parse(row.data)
    if(path==='/api/progress'){
      if(!progress||profile.setup)return reply(400,{error:'Start CreditWise with n8n and complete setup.'})
      const external=!!(row.email&&process.env.SMTP_HOST&&process.env.SMTP_FROM&&row.email===process.env.SMTP_TO?.toLowerCase())
      if(typeof input.enabled==='boolean'){
        if(input.enabled&&external&&input.external!==true)return reply(400,{error:'Confirm email delivery.'})
        progress.set(row.id,input.enabled,external)
      }
      return reply(200,{...progress.read(row.id,profile),external})
    }
    if(path==='/api/week'){
      if(profile.setup)return reply(400,{error:'Complete setup first.'})
      return reply(200,progress?await planFor(row.id,profile):await week(profile))
    }
    if(req.method==='POST'){
      if((profile.setup&&input.action!=='save')||(row.email&&(input.action==='reset'||input.fresh)))
        return reply(400,{error:'Invalid profile action.'})
      profile=update(profile,input)
      db.prepare('UPDATE accounts SET data=? WHERE id=?').run(JSON.stringify(profile),row.id)
      if(progress){
        if(input.action==='reset'||input.fresh)progress.reset(row.id)
        if(input.action==='save')progress.saveDates(row.id,[],[])
        progress.capture(row.id,profile)
      }
    }
    reply(200,{profile,guest:!row.email,connected:!!hook,extended,...(profile.setup?{}:analyze(profile))})
  }catch(e){reply(400,{error:e instanceof SyntaxError?'Invalid JSON':e.message})}
}).listen(process.env.PORT||3030,'127.0.0.1',()=>console.log('CreditWise running on http://127.0.0.1:'+(process.env.PORT||3030)))
