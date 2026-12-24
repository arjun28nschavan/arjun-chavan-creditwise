let fullCoach=false, guest=false,connected=false
const brand='<a class="logo" href="#"><i>'+icon('Layers',25)+'</i>CreditWise</a>'
const bureau='<a target="_blank" rel="noopener noreferrer" href="https://www.cibil.com/freecibilscore">Get your score from CIBIL ↗</a>'
const exitButton='<button onclick="logout()">Log out</button>'
const post=body=>({method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)})
function auth(register=false){
  $('#notice').textContent=''
  document.body.className='gate'
  $('#modal').close()
  $('#bar').innerHTML=''
  $('#main').innerHTML=`<div class="entry"><div class="cover">${brand}
    <h1>Take charge of <br>your credit.</h1>
    <p>Understand your score, see what affects it and make a plan for the week ahead.</p>
    <div class="illustration" aria-hidden="true"><div class="plastic">${icon('Layers',32)}<div class="chip"></div>•••• &nbsp; •••• &nbsp; •••• &nbsp; 2048</div>
    <div class="mini">Sample score<strong>742</strong><svg viewBox="0 0 150 46"><path d="M0 42 Q14 42 32 28 T65 26 T96 17 T123 12 L147 3" fill="none" stroke="#1466ee" stroke-width="4"/><circle cx="146" cy="4" r="4" fill="#1466ee"/></svg></div></div>
    </div><section class="signin"><h1>${register?'Create account':'Welcome back'}</h1>
    <p>${register?'Set up a profile to build your first plan.':'Log in to your CreditWise account.'}</p>
    <form><label>Email address<input required type="email" autocomplete="username" maxlength="254" placeholder="name@example.com" name="email"></label>
    <label>Password<input required type="password" autocomplete="${register?'new':'current'}-password" name="password" minlength="10" maxlength="128" placeholder="At least 10 characters"></label>
    <div id="error" role="alert"></div><button class="primary">${register?'Create account':'Log in'} ${icon('ArrowRight')}</button></form>
    <div class="switch">${register?'Already registered?':'New to CreditWise?'} <button onclick="auth(${!register})">${register?'Log in':'Create account'}</button></div>
    <button class="soft" onclick="enter('demo')">Explore demo profile</button>
    <small>${offline?'Browser-only preview. Accounts stay on this device.':'Local assignment demo.'} Use fictional details and a unique test password.</small>
    </section></div>`
  $('form').onsubmit=e=>{e.preventDefault();enter(register?'register':'login',Object.fromEntries(new FormData(e.target)))}
}
function storageKey(){return sessionStorage.getItem('cw-user')}
async function localLogin(action,{email,password}){
  let key='cw-guest'
  if(action==='demo')localStorage.setItem(key,JSON.stringify(sample()))
  else{
    key='cw-profile-'+email.trim().toLowerCase()
    const encoder=new TextEncoder()
    const login=JSON.parse(localStorage.getItem('auth-'+key)||'null')
    const salt=login?.salt||crypto.randomUUID()
    const base=await crypto.subtle.importKey('raw',encoder.encode(password),'PBKDF2',false,['deriveBits'])
    const hash=String(new Uint8Array(await crypto.subtle.deriveBits({name:'PBKDF2',salt:encoder.encode(salt),iterations:600000,hash:'SHA-256'},base,256)))
    if(action==='register'){
      if(login)throw Error('Email already registered. Please log in.')
      localStorage.setItem('auth-'+key,JSON.stringify({salt,hash}))
      localStorage.setItem(key,JSON.stringify(blank()))
    }else if(hash!==login?.hash)throw Error('Incorrect email or password.')
  }
  sessionStorage.setItem('cw-user',key)
}
async function enter(action,body={}){
  const buttons=document.querySelectorAll('.signin button')
  buttons.forEach(b=>b.disabled=true)
  try{
    if(offline)await localLogin(action,body)
    else{
      const r=await fetch('/api/'+action,post(body))
      if(!r.ok)throw Error((await r.json()).error)
    }
    await sync()
  }catch(e){$('#error').textContent=e.message}
  finally{buttons.forEach(b=>b.disabled=false)}
}
async function logout(){
  if(offline)sessionStorage.removeItem('cw-user')
  else if(!(await fetch('/api/logout',post({}))).ok)return notify('Please retry logout.')
  p=null
  location.hash=''
  auth()
}
function setup(){
  $('#bar').innerHTML=brand+exitButton
  $('#main').innerHTML=`<section class="setup"><small>PROFILE SETUP</small>
    <h1>Build your credit plan</h1><p>Use fictional figures for this demo. Enter 0 if a field doesn’t apply.</p>
    <form><h2>1. Add your score <small>Optional</small></h2>
    <p>Enter a score from your report, or leave it blank to get a plan without a score. CreditWise cannot fetch or calculate your CIBIL score.</p>
    ${bureau}<div class="fields">${fields(['score'])}</div>
    <h2>2. Add card totals</h2><p>Combine all your credit cards. Use whole rupees. Never enter a card number, PAN, PIN or OTP.</p>
    <div class="fields">${fields(['limit','balance'])}</div>
    <h2>3. Add repayment and credit history</h2><p>Use lender enquiries from your report and the age of your oldest credit account.</p>
    <div class="fields">${fields(['loans','missed','enquiries','age'])}</div>
    <div id="error" role="alert"></div><button class="primary">Build my plan ${icon('ArrowRight')}</button></form></section>`
  $('form').onsubmit=saveForm
}
function saveForm(e){
  e.preventDefault()
  const body=Object.fromEntries([...new FormData(e.target)].map(([k,v])=>[k,k==='fresh'?true:v===''?null:Number(v)]))
  sync({...body,action:'save'})
}
async function weekly(){
  const pending=tasks.filter(t=>!p.done[month()]?.includes(t.id))
  if(!pending.length&&!fullCoach)return popup('Week ahead','<p>All caught up. Review your credit report again next month.</p>')
  popup('Week ahead','<p><span id="generating">Preparing your plan… The first local AI run may take a minute.</span></p>')
  let data={source:'Local',days:schedule(pending.length)}
  if(!offline){
    try{
      const r=await fetch('/api/week',post({}))
      if(!r.ok)throw Error()
      data=await r.json()
      if(data.days.length!==pending.length)throw Error()
    }catch{return popup('Week ahead','<p>Reload your profile and try again.</p>')}
  }
  if(!$('#generating'))return
  popup('Week ahead',(fullCoach?'<div id="draft"></div>':'')+'<p>'+data.source+' schedule · Review your actual payment deadlines first. Never postpone a due payment.</p>'+pending.map((t,i)=>{
    const d=new Date()
    d.setDate(d.getDate()+data.days[i])
    return '<div class="task"><b>'+d.toLocaleDateString('en-GB',{day:'numeric',month:'short'})+'</b><span><strong>'+t.title+'</strong><small>'+t.detail+'</small></span></div>'
  }).join(''))
  if(fullCoach){
    $('#draft').textContent=data.plan?'AI draft · '+data.model+' — '+data.plan:'AI unavailable. Showing the rule-based plan.'
    if(!pending.length)$('#draft').after(document.createTextNode('All actions complete. Check back next month.'))
  }
}
async function progressView(options={}){
  try{
    const res=await fetch('/api/progress',post(options))
    const info=await res.json()
    if(!res.ok)throw Error(info.error)
    popup('Monthly progress',`<p>Monthly snapshots update as you change your profile or complete tasks. Scores are self-reported.</p>
      <table class="months"><thead><tr><th>Month</th><th>Score</th><th>Usage</th><th>Done</th></tr></thead><tbody>
      ${info.months.map(s=>'<tr><td>'+dateLabel(s.month,true)+'</td><td>'+(s.score??'—')+'</td><td>'+(s.usage===null?'—':s.usage+'%')+'</td><td>'+s.done+'/'+s.total+'</td></tr>').join('')}</tbody></table>
      <h2>Email reminders</h2>
      <p>${info.external?'Delivery to your configured account email.':'Local test inbox only. No external email is sent.'} Enable for a monthly check-in and reminders on scheduled days. At most one per day while services run.</p>
      <div class="topics"><button id="opt" class="primary">${info.enabled?'Turn off reminders':'Enable reminders'}</button><button class="soft" onclick="progressView()">Refresh inbox</button></div>
      <p>${info.enabled?'On · n8n checks every minute.':'Off'} · ${info.inbox.length?'Recent messages':'Inbox empty'}</p><div id="letters"></div>`)
    $('#opt').onclick=()=>progressView({enabled:!info.enabled,external:info.external})
    for(const mail of info.inbox){
      const item=document.createElement('article')
      item.textContent=mail.subject+' · '+mail.kind+' · '+new Date(mail.sent).toLocaleString('en-IN')+'\n\n'+mail.body
      $('#letters').append(item)
    }
  }catch(e){popup('Monthly progress','<p>Could not load progress. Refresh and sign in again.</p>')}
}
sync()
