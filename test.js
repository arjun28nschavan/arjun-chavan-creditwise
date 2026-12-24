const test=require('node:test')
const assert=require('node:assert/strict')
const {sample,update,analyze,month}=require('./rules')
test('60% utilisation and amount to reach demo target',()=>{
 const result=analyze({...sample(),balance:60000})
 assert.equal(result.usage,60)
 assert.equal(result.gap,30000)
})
test('no card and over-limit balances',()=>{
 assert.equal(analyze({...sample(),limit:0,balance:0}).usage,null)
 assert.equal(analyze({...sample(),balance:120000}).usage,120)
})
test('reject invalid score, negative amounts and inconsistent inputs',()=>{
 for(const invalid of [{score:901},{score:299},{limit:0},{balance:-1},{missed:1.5}]){
   assert.throws(()=>update(sample(),{...sample(),action:'save',...invalid}))
 }
})
test('fresh start removes sample records and prioritises missed payments',()=>{
 const p=update(sample(),{...sample(),action:'save',fresh:true,score:655,missed:1})
 assert.deepEqual(p.history,{[month()]:655})
 assert.equal(analyze(p).tasks[0].id,'late')
 assert.deepEqual(p.done,{})
})
test('checklist can be toggled and rejects unknown actions',()=>{
 const p=sample()
 const toggle={action:'toggle',id:'report'}
 update(p,toggle)
 assert.ok(p.done[month()].includes('report'))
 update(p,toggle)
 assert.deepEqual(p.done,sample().done)
 assert.throws(()=>update(p,{...toggle,id:'unknown'}))
})
test('account boundaries, webhook payload and fallback',async t=>{
 const http=require('node:http')
 const {spawn}=require('node:child_process')
 const {once}=require('node:events')
 const workflow=require('./creditwise-n8n.json')
 let payload
 const hook=http.createServer(async(req,res)=>{
   let body=''
   for await(const c of req)body+=c
   payload=JSON.parse(body)
   res.end(JSON.stringify({days:[0,3,6]}))
 })
 hook.listen(0,'127.0.0.1')
 await once(hook,'listening')
 t.after(()=>hook.close())
 const port=31878
 const child=spawn(process.execPath,['server.js'],{env:{...process.env,PORT:port,DB_FILE:':memory:',N8N_WEBHOOK_URL:'http://127.0.0.1:'+hook.address().port+'/webhook/'+workflow.nodes[0].parameters.path}})
 t.after(()=>child.kill())
 await once(child.stdout,'data')
 const api=(route,body,cookie='')=>fetch('http://127.0.0.1:'+port+'/api/'+route,{method:body?'POST':'GET',headers:{'Content-Type':'application/json',cookie},body:body?JSON.stringify(body):undefined})
 assert.equal((await api('profile')).status,401)
 const user={email:'demo@example.invalid',password:'unrelated-test-987'}
 const account=await api('register',user)
 const cookie=account.headers.get('set-cookie').split(';')[0]
 assert.equal((await api('login',{...user,password:'wrong-test-password'})).status,401)
 assert.equal((await (await api('profile',null,cookie)).json()).profile.setup,true)
 const demo=(await api('demo',{})).headers.get('set-cookie').split(';')[0]
 assert.deepEqual(await (await api('week',{},demo)).json(),{source:'n8n',days:[0,3,6]})
 assert.deepEqual(payload,{count:3})
 assert.equal((await (await api('profile',null,cookie)).json()).profile.setup,true)
 hook.close()
 assert.match((await (await api('week',{},demo)).json()).source,/unavailable/)
 await api('logout',{},cookie)
 assert.equal((await api('profile',null,cookie)).status,401)
})
test('optional score stays empty until submitted',()=>{
 const {blank}=require('./rules')
 const profile=update(blank(),{...sample(),score:null,action:'save'})
 assert.deepEqual(profile.history,{})
 assert.equal(profile.score,null)
 assert.ok(analyze(profile).tasks.length)
})
test('monthly snapshots and automatic email are opt-in, scoped and deduplicated',async()=>{
 const db=new (require('node:sqlite').DatabaseSync)(':memory:')
 db.exec('CREATE TABLE accounts(id TEXT PRIMARY KEY, email TEXT, data TEXT)')
 const p=sample(),m=month()
 db.prepare('INSERT INTO accounts VALUES (?,?,?)').run('a','example@example.invalid',JSON.stringify(p))
 const messages=[]
 const t=require('./progress.cjs').tracker(db,async data=>{messages.push(data);return 'Mock'})
 t.snapshot()
 assert.equal((await t.dispatch()).sent,0)
 t.set('a',true)
 assert.equal((await t.dispatch()).sent,1)
 assert.equal(messages[0].email,null)
 assert.equal((await t.dispatch()).sent,0)
 assert.equal(t.read('a',p).months[0].done,1)
 p.done[m].push('report')
 t.capture('a',p)
 assert.equal(t.read('a',p).months[0].done,2)
 assert.equal(t.read('a',p).months.length,1)
 assert.equal(t.read('a',p).inbox.length,1)
 t.set('a',false)
 assert.equal(t.read('a',p).enabled,false)
 db.close()
})
test('local SMTP accepts a real message without external delivery',async()=>{
 const result=await require('./coach.cjs').deliver({id:'sample',subject:'Sample plan',body:'Monthly check-in'})
 assert.equal(result,'Local SMTP')
})
