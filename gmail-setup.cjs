// Local, short-lived setup page. Only the account owner submits the form.
const http=require('node:http')
const fs=require('node:fs')
const {parseEnv}=require('node:util')
const mail=require('nodemailer')
const origin='http://127.0.0.1:3043'
const file=__dirname+'/.env'
let busy=false,finished=false
const page=`<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>CreditWise · Gmail setup</title>
<style>body{background:#f1f6ff;font:16px/1.5 Segoe UI,Arial;color:#152647;margin:0}main{box-sizing:border-box;max-width:530px;margin:5vh auto;padding:30px;background:white;border-radius:22px;box-shadow:0 16px 55px #12427912}a,b{color:#145dd2}h1{font-size:26px;margin:12px 0}li{margin:8px 0}ol{padding-left:22px}input,button{display:block;width:100%;box-sizing:border-box;padding:13px;border-radius:9px;font:inherit;border:1px solid #aec1dc;margin:6px 0 15px}button{background:#135ce2;color:white;font-weight:600;border:0;cursor:pointer}small{display:block;color:#435978;margin-bottom:15px}label{font-weight:600}p{background:#edf5ff;padding:13px;border-radius:10px}</style>
<main><b>CreditWise · Local setup</b><h1>Connect Gmail</h1>`
const form=`<ol><li>Turn on <a href="https://myaccount.google.com/signinoptions/two-step-verification" target="_blank" rel="noreferrer">Google 2-Step Verification</a>.</li><li>Open <a href="https://myaccount.google.com/apppasswords" target="_blank" rel="noreferrer">App passwords</a>, name one CreditWise and click Create.</li><li>Enter the 16-character app password below. Keep your normal Google password private.</li></ol>
<form method="post" action="/connect" autocomplete="off">
<label>Gmail address<input type="email" name="address" required placeholder="you@gmail.com" maxlength="120"></label>
<label>Google app password<input type="password" name="password" required autocomplete="off" maxlength="30"></label>
<small>Verifies Gmail over TLS and sends one test email to this same address. On success, saves the app password as plain text in your local, Git-ignored .env file. Automatic reminders require a separate opt-in inside CreditWise.</small>
<button>Verify and send me a test email</button></form>`
const server=http.createServer(async(req,res)=>{
 res.setHeader('Content-Type','text/html; charset=utf-8')
 res.setHeader('Cache-Control','no-store')
 res.setHeader('Content-Security-Policy',"default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'")
 const show=(msg='',input=true)=>res.end(page+(msg?'<p>'+msg+'</p>':'')+(input?form:'')+'</main></html>')
 if(req.headers.host!=='127.0.0.1:3043'){res.writeHead(403);return res.end()}
 if(finished)return show('Setup is complete. Return to CreditWise.',false)
 if(req.url==='/'&&req.method==='GET')return show()
 if(req.url!=='/connect'||req.method!=='POST'||req.headers.origin!==origin||!req.headers['content-type']?.startsWith('application/x-www-form-urlencoded')){res.writeHead(403);return res.end()}
 if(busy)return show('A test is already running.',false)
 busy=true
 try{
   let body=''
   for await(const chunk of req){body+=chunk;if(body.length>1024)return show('Check the address and app password.')}
   const data=new URLSearchParams(body)
   const user=(data.get('address')||'').trim().toLowerCase()
   const pass=(data.get('password')||'').replace(/\s/g,'')
   if(!/^[a-z0-9._+\-]+@gmail\.com$/.test(user)||!/^[A-Za-z0-9]{16}$/.test(pass))return show('Enter a Gmail address and the 16-character Google app password.')
   const original=fs.existsSync(file)?fs.readFileSync(file,'utf8'):''
   if(parseEnv(original).SMTP_PASS)return show('SMTP has already been configured. Your settings were left unchanged.',false)
   const transport=mail.createTransport({host:'smtp.gmail.com',port:465,secure:true,auth:{user,pass},connectionTimeout:12000,socketTimeout:20000})
   await transport.verify()
   const result=await transport.sendMail({from:user,to:user,subject:'CreditWise · Gmail test',text:'Your CreditWise SMTP connection works. To receive reminders, sign in to the local CreditWise app with this Gmail address and enable email reminders.'})
   if(!result.accepted.length)return show('Gmail did not accept the test email.')
   const previous=original.split(/\r?\n/).filter(l=>!/^SMTP_(HOST|PORT|USER|PASS|FROM|TO)=/.test(l))
   fs.writeFileSync(file,[...previous,'SMTP_HOST=smtp.gmail.com','SMTP_PORT=465','SMTP_USER='+user,'SMTP_PASS='+pass,'SMTP_FROM='+user,'SMTP_TO='+user,''].join('\n'),{mode:0o600})
   finished=true
   show('Gmail accepted your test email. Check your inbox or Spam. Sign in to <a href="http://127.0.0.1:3030/">local CreditWise</a> with the same Gmail address. Use a separate CreditWise password. Choose Monthly progress &amp; email reminders and enable reminders.',false)
   server.close()
 }catch(e){show(e.code==='EAUTH'?'Gmail rejected the sign-in. Create a fresh app password for that account.':'Setup failed. Check your connection and local file permissions.')}
 finally{busy=false}
})
server.listen(3043,'127.0.0.1',()=>console.log('Open '+origin))
setTimeout(()=>server.close(),30*60*1000).unref()
