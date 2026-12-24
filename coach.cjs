const http=require('node:http')
const {createRequire}=require('node:module')
const fs=require('node:fs')
const path=require('node:path')
const resolve=fs.existsSync(path.resolve(__dirname,'node_modules/nodemailer'))?require:createRequire(path.resolve(__dirname,'.cpu/package.json'))
const {current,tracker}=require('./progress.cjs')
const hints={
 late:'Contact your lender about missed payments and check overdue amounts',
 reduce:'Reduce card balances when affordable and review spending',
 pause:'Space out new applications for credit',
 reminders:'Set alerts before bills and loan payments are due',
 age:'Review your statements each month and make payments on time',
 low:'Monitor your card balances weekly',
 report:'Review your credit report for errors and flag unfamiliar entries'
}
const cache=new Map()
let queue=Promise.resolve()
async function generate(ids){
 const key=ids.join(',')
 if(cache.has(key))return cache.get(key)
   const actions=ids.length?ids.map(id=>hints[id]):['All tasks are complete. Keep monitoring statements and check your progress next month']
   const response=await fetch('http://127.0.0.1:8087/generate',{method:'POST',headers:{'Content-Type':'application/json'},body:'Make a short weekly plan for the reader in two or three sentences. Start with the first action. '+actions.join('. ')+'.',signal:AbortSignal.timeout(75000)})
   if(!response.ok)throw Error('Model not ready')
   const text=(await response.text()).trim()
   if(!text||/guarantee|[%₹$]|\d{2}|credit score will|http|ignore |skip |new loan|borrow |[<>]/i.test(text))throw Error('Plan needs review')
   cache.set(key,text)
   return text

}
function smtpSettings(){
 const file=path.join(__dirname,'.env')
 const local=fs.existsSync(file)?require('node:util').parseEnv(fs.readFileSync(file,'utf8')):{}
 const config=local.SMTP_PASS?local:process.env
 return config
}
function isRecipient(email){
 const c=smtpSettings()
 return !!(email&&c.SMTP_USER&&c.SMTP_PASS&&c.SMTP_HOST&&c.SMTP_FROM&&email===c.SMTP_TO?.toLowerCase())
}
async function deliver({subject,body,email,id}){
 const mailer=resolve('nodemailer')
 const {SMTP_HOST,SMTP_USER,SMTP_PASS,SMTP_TO,SMTP_FROM,SMTP_PORT}=smtpSettings()
 const external=isRecipient(email)
 const message={from:external?SMTP_FROM:'CreditWise <coach@creditwise.test>',to:external?SMTP_TO:'inbox@creditwise.test',subject,text:body,messageId:'<'+id+'@creditwise.test>'}
 if(external){
   const port=Number(SMTP_PORT||465)
   await mailer.createTransport({host:SMTP_HOST,port,secure:port===465,requireTLS:true,auth:{user:SMTP_USER,pass:SMTP_PASS},connectionTimeout:10000}).sendMail(message)
   return 'SMTP'
 }
 const {SMTPServer}=resolve('smtp-server')
 const {simpleParser}=resolve('mailparser')
 let received=false
 const sink=new SMTPServer({disabledCommands:['AUTH','STARTTLS'],disableReverseLookup:true,onData(stream,session,done){
   simpleParser(stream).then(mail=>{
     received=mail.messageId===message.messageId&&mail.subject===subject&&mail.text.trim()===body.trim()
     done(received?null:Error('Message mismatch'))
   },done)
 }})
 try{
   await new Promise((ok,fail)=>{sink.on('error',fail);sink.listen(0,'127.0.0.1',ok)})
   await mailer.createTransport({host:'127.0.0.1',port:sink.server.address().port,secure:false,ignoreTLS:true}).sendMail(message)
   if(!received)throw Error('No message')
   return 'Local SMTP'
 }finally{sink.close()}
}
function start(db){
 const progress=tracker(db,deliver)
 const local=http.createServer(async(req,res)=>{
   res.setHeader('Content-Type','application/json')
   const reply=data=>res.end(JSON.stringify(data))
   if(req.method!=='POST'||req.headers.origin||!req.headers['content-type']?.startsWith('application/json')){res.statusCode=403;return reply({error:'Local workflow only'})}
   try{
     let body=''
     for await(const chunk of req){body+=chunk;if(body.length>4096)throw Error('Too large')}
     if(req.url==='/snapshot')return reply(progress.snapshot())
     if(req.url==='/dispatch')return reply(await progress.dispatch())
     if(req.url!=='/plan')throw Error('Unknown operation')
     const {ids,focus}=JSON.parse(body)
     if(!Array.isArray(ids)||ids.length>7||ids.some(id=>!Object.hasOwn(hints,id)))throw Error('Invalid tasks')
     const pending=queue.then(()=>generate(ids))
     queue=pending.catch(()=>{})
     try{return reply({ids,focus,plan:await pending,model:'Qwen 2.5 · 0.5B'})}
     catch(e){console.error('Local model:',e.message);return reply({ids,focus,plan:null,model:null})}
   }catch(e){res.statusCode=400;reply({error:'Workflow request failed'})}
 })
 local.listen(3041,'127.0.0.1')
 return progress
}
module.exports={start,generate,deliver,current,isRecipient}
