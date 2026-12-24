const $=s=>document.querySelector(s)
const icon=(name,size=19)=>`<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${icons[name]}</svg>`
let p,tasks,usage,gap,period=6,busy=false,timer
const offline=location.protocol==='file:'
const dateLabel=(m,long=false)=>new Date(m+'-01T12:00:00').toLocaleDateString('en-GB',long?{month:'long',year:'numeric'}:{month:'short'})
function notify(msg){
  $('#notice').textContent=msg
  clearTimeout(timer)
  timer=setTimeout(()=>$('#notice').textContent='',3500)
}
async function sync(body){
  if(busy)return
  busy=true
  try{
    let data
    if(offline){
      if(!storageKey())return auth()
      guest=storageKey()==='cw-guest'
      let profile=JSON.parse(localStorage.getItem(storageKey()))
      if(body)profile=update(profile,body)
      localStorage.setItem(storageKey(),JSON.stringify(profile))
      data={profile,...(profile.setup?{}:analyze(profile))}
    }else{
      const res=await fetch('/api/profile',body?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}:{})
      if(res.status===401)return auth()
      data=await res.json()
      guest=data.guest
      connected=data.connected
      fullCoach=data.extended
      if(!res.ok)throw Error(data.error)
    }
    ;({profile:p,tasks,usage,gap}=data)
    if(body&&body.action!=='toggle')$('#modal').close()
    document.body.className=''
    if(p.setup)return setup()
    render()
    if(body?.action==='save')notify('Profile and plan updated')
  }catch(e){
    if(!p)$('#main').textContent='Could not load profile. Reload to try again.'
    if($('#error'))$('#error').textContent=e.message
    else notify(e.message)
  }finally{busy=false}
}
function gauge(){
  if(p.score===null)return `<section class="score empty"><h2>Credit score</h2>${icon('ShieldCheck',54)}<h2>No score added</h2><p>Your plan is ready. Enter the score from your credit report whenever you have it.</p><button class="soft" onclick="edit()">Add score</button></section>`
  const point=(n,r=114)=>[145-r*Math.cos(n*Math.PI),144-r*Math.sin(n*Math.PI)]
  const arcs=['#ff8f89','#ffbb6b','#ffe487','#9be7bd','#52efd0'].map((c,i)=>
    `<path d="M${point(i/5+.009)} A114 114 0 0 1 ${point((i+1)/5-.009)}" stroke="${c}" stroke-width="14" fill="none" stroke-linecap="round"/>`).join('')
  const [x,y]=point((p.score-300)/600)
  const label=p.score>=800?'Excellent':p.score>=700?'Good':p.score>=600?'Fair':'Needs attention'
  return `<section class="score"><h2>Credit score <button aria-label="About score" onclick="about()">${icon('Info',17)}</button></h2>
  <div class="dial"><svg viewBox="0 0 290 176">${arcs}<circle cx="${x}" cy="${y}" r="10" fill="#073b9d" stroke="white" stroke-width="5"/>
  <g fill="white" text-anchor="middle"><text x="145" y="119" font-size="54" font-weight="700" letter-spacing="-2">${p.score}</text>
  <text x="145" y="146" font-weight="600" font-size="15">${label}</text>
  <g opacity=".8" font-size="13"><text x="31" y="169">300</text><text x="259" y="169">900</text></g></g></svg></div>
  <div class="scorefoot">${icon('CalendarDays',16)} ${dateLabel(Object.keys(p.history).sort().at(-1),true)} · ${p.demo?'Demo score':'Self-reported'}</div></section>`
}
function chart(){
  const entries=Object.entries(p.history).filter(([m])=>m>=month(1-period)).sort()
  if(!entries.length)return `<section class="guide"><h2>Where do I find my score?</h2><p>1. Open CIBIL and verify your identity there.</p><p>2. Find the three-digit score on your report.</p><p>3. Select Edit profile and enter it here to track monthly changes. Leave it blank if you have no score yet.</p>${bureau}</section>`;const scores=entries.map(a=>a[1]),delta=scores.at(-1)-scores[0]
  const step=Math.max(20,Math.ceil((Math.max(...scores)-Math.min(...scores)+10)/40)*10)
  const base=Math.floor((Math.min(...scores)+Math.max(...scores))/20)*10-2*step
  const pts=scores.map((s,i)=>[entries.length===1?300:10+i*580/(entries.length-1),160-(s-base)*40/step])
  let path='M'+pts[0]
  pts.slice(1).forEach(([x,y],i)=>{const [a,b]=pts[i],d=(x-a)*.42;path+=' C'+[a+d,b,x-d,y,x,y]})
  return `<section class="trend"><div class="row"><h2>Score history</h2><select aria-label="History range" onchange="period=+this.value;render()">${[3,6,12].map(n=>`<option value="${n}" ${n===period?'selected':''}>Last ${n} months</option>`).join('')}</select></div>
  <div class="summary">${scores.length>1?`<b class="${delta<0?'bad':''}">${delta>=0?'+':''}${delta} points</b> since ${dateLabel(entries[0][0],true)}`:'Add a score next month to see your trend.'}</div>
  <div class="plot">${Array.from({length:5},(_,i)=>`<div class="gridline" style="top:${25*i}%"><span>${base+step*(4-i)}</span></div>`).join('')}
  <svg viewBox="0 0 600 160" preserveAspectRatio="none"><defs><linearGradient id="fade" x2="0" y2="1"><stop stop-color="#1975ff" stop-opacity=".28"/><stop offset="1" stop-color="#1975ff" stop-opacity=".01"/></linearGradient></defs>
  <path d="${path} L590 160 H10 Z" fill="${pts.length>1?'url(#fade)':'none'}"/><path d="${path}" stroke="#1464ed" fill="none" stroke-width="3" vector-effect="non-scaling-stroke"/></svg>
  ${pts.map(([x,y],i)=>`<button class="dot" style="left:${x/6}%;top:${y/1.6}%" aria-label="${dateLabel(entries[i][0],true)} score ${scores[i]}"><span>${scores[i]}</span></button><small class="${pts.length>6&&i%2===0?'skip':''}" style="left:${x/6}%">${dateLabel(entries[i][0])}</small>`).join('')}</div></section>`
}
function factors(){
 const rows=[
 ['CalendarDays','Payment history',p.missed?p.missed+' missed':'On time',p.missed>0],
 ['CreditCard','Card utilisation',usage===null?'No limit':+usage.toFixed(1)+'%',gap>0],
 ['Clock3','Credit history',Math.floor(p.age/12)+'y '+p.age%12+'m',p.age<12],
 ['Search','Credit enquiries',p.enquiries+' in 6 mo',p.enquiries>=3],
 ['Landmark','Active loans',p.loans,null]]
 return `<section><h2>Credit factors</h2><div class="factors">${rows.map(([i,l,v,w])=>`<div class="factor">${icon(i)}${l}<b class="${w===null?'gray':w?'warn':''}">${v}</b></div>`).join('')}</div></section>`
}
function plan(){
 const done=p.done[month()]||[],count=tasks.filter(t=>done.includes(t.id)).length
 return `<section id="plan"><div class="row"><h2>Improvement plan</h2><span>${count} of ${tasks.length} done</span></div><progress value="${count}" max="${tasks.length}"></progress><button class="week" onclick="weekly()">${icon("CalendarDays",17)}  ${fullCoach?'AI plan with n8n':connected?'Plan my week with n8n':'Plan my week'}</button>${fullCoach?'<button class="week" onclick="progressView()">Monthly progress &amp; email reminders →</button>':''}
 ${tasks.map(t=>`<label class="task"><input type="checkbox" ${done.includes(t.id)?'checked':''} onchange="sync({action:'toggle',id:'${t.id}'})"><span><strong>${t.title}</strong><small>${t.detail}</small></span></label>`).join('')}</section>`
}
function render(){
 $('#bar').innerHTML=`<a class="logo" href="#"><i>${icon('Layers',25)}</i>CreditWise</a><nav><a href="#">${icon('LayoutDashboard')}Overview</a><a href="#plan">${icon('ListChecks')}My plan</a><button onclick="calculator()">${icon('Calculator')}Calculator</button></nav><button class="soft" onclick="assistant()">${icon('Sparkles')}Ask Wise</button>${exitButton}`
 $('#main').innerHTML=`<div class="row heading"><div><h1>Credit overview</h1><p>${p.demo?'Demo profile':guest?'Guest profile':'My profile'} · ${dateLabel(month(),true)}</p></div><button class="primary" onclick="edit()">${icon('Pencil',16)}Edit profile</button></div>
 <div class="cards">${gauge()}${chart()}${factors()}${plan()}</div>
 <footer><span>Educational demo · Scores depend on bureau data. Improvements aren’t guaranteed.</span><button onclick="about()">How it works</button>${guest?'<button onclick="resetDemo()">Reset demo</button>':''}</footer>`
 highlight()
}
function highlight(){document.querySelectorAll('nav a').forEach(a=>a.classList.toggle('active',a.hash===location.hash))}
window.onhashchange=highlight
function popup(title,content){
 const d=$('#modal')
 d.innerHTML=`<div class="row"><h2>${title}</h2><button aria-label="Close" onclick="this.closest('dialog').close()">${icon('X')}</button></div>${content}<div id="error" role="alert"></div>`
 if(!d.open)d.showModal()
}
function fields(keys){
 const names={score:'Score (300–900)',limit:'Total card limit (₹)',balance:'Card balance (₹)',loans:'Active loans',missed:'Missed payments (12 mo)',enquiries:'Credit enquiries (6 mo)',age:'Credit history (months)'}
 return keys.map(k=>`<label>${names[k]}<input type="number" name="${k}" ${k==="score"?"":"required"} min="${k==='score'?300:0}" max="${({score:900,limit:1e9,balance:1e9,age:1200})[k]||999}" value="${k==='score'&&!p.history[month()]?'':p[k]??''}"></label>`).join('')
}
function edit(){
 popup('Edit profile',`<p>Use sample figures only. Enter a report score to log it this month, or leave it blank to keep your previous entry. Enter zero for both card fields if you have no card.</p>${bureau}<form><div class="fields">${fields(['limit','balance','loans','missed','enquiries','age','score'])}</div>
 ${p.demo?'<label class="fresh"><input type="checkbox" name="fresh"> Start fresh without demo history or tasks completed</label>':''}
 <button class="primary">Save profile</button></form>`)
 $('form').onsubmit=saveForm
}
function calculator(){
 popup('Utilisation calculator',`<p>Try a different balance without changing your profile.</p><form><div class="fields">${fields(['limit','balance'])}</div><div id="result"></div><button class="primary">Apply to profile</button></form>`)
 const f=$('form')
 f.elements.limit.min=1
 f.oninput=()=>{
   const {usage,gap}=analyze({...p,limit:+f.elements.limit.value,balance:+f.elements.balance.value})
   $('#result').innerHTML=f.matches(':valid')?`<h2>${+usage.toFixed(2)}% used</h2><p>${gap?'Reducing your balance by '+money(gap)+' would bring usage to 30% or less.':'Within the demo target of 30%.'} This target is illustrative.</p>`:'Enter a positive limit and a non-negative balance in whole rupees.'
 }
 f.oninput()
 f.onsubmit=e=>{e.preventDefault();sync({...p,history:undefined,done:undefined,recordScore:false,action:'save',limit:+f.elements.limit.value,balance:+f.elements.balance.value})}
}
function assistant(){
 popup('Ask Wise',`<p>Rule-based guide · Choose a topic or type a question.</p><div class="topics">${['How can I improve?','What is utilisation?','Missed EMIs','Why did my score drop?','Credit enquiries'].map(q=>`<button class="soft" onclick="answer(this.textContent)">${q}</button>`).join('')}</div><div id="result" aria-live="polite">What would you like to understand about your credit?</div><form class="row"><input aria-label="Question" maxlength="250" required placeholder="Ask about credit…"><button class="primary" aria-label="Ask">${icon('Send')}</button></form>`)
 $('form').onsubmit=e=>{e.preventDefault();answer($('form input').value)}
}
function answer(q){
 const next=tasks.find(t=>!p.done[month()]?.includes(t.id))
 $('#result').textContent=/utili|balance|limit|card/i.test(q)?'Utilisation is your card balance divided by the total limit, multiplied by 100. '+(usage===null?'No limit entered.':money(p.balance)+' of '+money(p.limit)+' is '+ +usage.toFixed(2)+'%. Lower usage generally helps.'):
 /emi|late|miss|payment/i.test(q)?'Missed payments can hurt your score. You recorded '+p.missed+' in the past year. Check overdue amounts with your lender and schedule due-date alerts.':
 /drop|decreas|fall|down|why/i.test(q)?'Late payments, high balances or several new applications can contribute. Check your report for changes and errors. This demo cannot identify the exact cause.':
 /enquir|inquir|appl/i.test(q)?'You entered '+p.enquiries+' enquiries in six months. Frequent lender checks can affect your score. Apply only when needed.':
 /improv|help|plan|increase|raise/i.test(q)?(next?next.title+'. '+next.detail:'All tasks complete. Keep monitoring your report monthly.'):'Try asking about utilisation, payments, enquiries, a score drop or your plan.'
}
function about(){
 popup('How it works',`<p>Scores are sample or manually entered values from 300 to 900. No bureau connection or score prediction.</p><p>Illustrative labels start at 600 for Fair, 700 for Good and 800 for Excellent. The plan flags usage above 30%, any missed payment, at least three enquiries in six months and history under one year. These are demo rules, not bureau cutoffs.</p><p>The checklist restarts each month. The full app keeps monthly summaries. The optional local n8n workflow receives task categories and the local model drafts suggestions. Data is saved ${offline?'in this browser':'in local SQLite using a browser cookie'}. Use fictional data only.</p><a href="https://www.cibil.com/frequent-queries" target="_blank" rel="noopener">Read CIBIL’s guidance ↗</a>`)
}
function resetDemo(){popup('Restore demo profile?',`<p>This replaces your saved profile, history and checklist with sample data.</p><button class="primary" onclick="sync({action:'reset'})">Restore demo</button>`)}
