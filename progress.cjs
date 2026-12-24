const {month,analyze}=require('./rules')
const {randomUUID}=require('node:crypto')
function day(offset=0){
 const d=new Date()
 return new Date(Date.UTC(d.getFullYear(),d.getMonth(),d.getDate()+offset)).toISOString().slice(0,10)
}
function current(p){
 const {tasks,usage}=analyze(p)
 const pending=tasks.filter(t=>!p.done[month()]?.includes(t.id))
 return {pending,summary:{month:month(),score:p.history[month()]??null,usage:usage===null?null:+usage.toFixed(1),done:tasks.length-pending.length,total:tasks.length}}
}
function tracker(db,deliver){
 db.exec(`CREATE TABLE IF NOT EXISTS monthly(account TEXT REFERENCES accounts(id) ON DELETE CASCADE,period TEXT,content TEXT,PRIMARY KEY(account,period));
 CREATE TABLE IF NOT EXISTS preferences(account TEXT PRIMARY KEY REFERENCES accounts(id) ON DELETE CASCADE,enabled INTEGER,dates TEXT DEFAULT '{}',started TEXT);
 CREATE TABLE IF NOT EXISTS letters(account TEXT REFERENCES accounts(id) ON DELETE CASCADE,stamp TEXT,subject TEXT,body TEXT,sent TEXT,kind TEXT,PRIMARY KEY(account,stamp))`)
 function capture(id,p){
   if(p.setup)return
   const s=current(p).summary
   db.prepare('INSERT OR REPLACE INTO monthly VALUES (?,?,?)').run(id,s.month,JSON.stringify(s))
 }
 function snapshot(){
   let recorded=0
   for(const row of db.prepare('SELECT id,data FROM accounts').all()){
     const p=JSON.parse(row.data)
     if(!p.setup){capture(row.id,p);recorded++}
   }
   return {recorded,month:month()}
 }
 function set(id,on,external=false){
   db.prepare("INSERT INTO preferences(account,enabled,started) VALUES(?,?,?) ON CONFLICT(account) DO UPDATE SET enabled=excluded.enabled,started=excluded.started").run(id,on?(external?2:1):0,day())
 }
 function saveDates(id,ids,days){
   const dates=Object.fromEntries(ids.map((key,i)=>[key,day(days[i])]))
   db.prepare('INSERT INTO preferences(account,enabled,dates) VALUES(?,0,?) ON CONFLICT(account) DO UPDATE SET dates=excluded.dates').run(id,JSON.stringify(dates))
 }
 function read(id,p){
   capture(id,p)
   const pref=db.prepare('SELECT enabled,dates FROM preferences WHERE account=?').get(id)
   return {enabled:!!pref?.enabled,dates:JSON.parse(pref?.dates||'{}'),
     months:db.prepare('SELECT content FROM monthly WHERE account=? ORDER BY period DESC LIMIT 12').all(id).map(r=>JSON.parse(r.content)),
     inbox:db.prepare('SELECT subject,body,sent,kind FROM letters WHERE account=? ORDER BY sent DESC LIMIT 12').all(id)}
 }
 function reset(id){
   for(const t of ['letters','preferences','monthly'])db.prepare('DELETE FROM '+t+' WHERE account=?').run(id)
 }
 let running=false
 async function dispatch(){
   if(running)return {busy:true}
   running=true
   let sent=0,failed=0
   try{
     for(const row of db.prepare('SELECT a.id,a.data,CASE WHEN p.enabled=2 THEN a.email END AS email,p.dates,p.started FROM preferences p JOIN accounts a ON a.id=p.account WHERE p.enabled>0').all()){
       const profile=JSON.parse(row.data),{pending,summary}=current(profile)
       const dates=JSON.parse(row.dates)
       const due=pending.filter(t=>dates[t.id]===day())
       const monthly=!db.prepare('SELECT 1 FROM letters WHERE account=? AND stamp LIKE ?').get(row.id,month()+'%')
       if(!monthly&&!due.length)continue
       if(db.prepare('SELECT 1 FROM letters WHERE account=? AND stamp=?').get(row.id,day()))continue
       const subject=monthly?'Your monthly CreditWise check-in':'Your CreditWise reminder'
       const next=due.length?due:pending.slice(0,1)
       const body=['This month you completed '+summary.done+' of '+summary.total+' actions.',
        next.length?'Next step: '+next.map(t=>t.title).join(', ')+'.':'All caught up. Check back next month.',
        'Review your actual payment deadlines first. Open CreditWise to update your progress.'].join('\n\n')
       try{
         const kind=await deliver({subject,body,email:row.email,id:randomUUID()})
         db.prepare('INSERT OR IGNORE INTO letters VALUES(?,?,?,?,?,?)').run(row.id,day(),subject,body,new Date().toISOString(),kind)
         sent++
       }catch(e){failed++;console.warn('Delivery failed:',e.code||'SMTP')}
     }
     return {sent,failed}
   }finally{running=false}
 }
 return {capture,snapshot,dispatch,read,set,saveDates,reset}
}
module.exports={tracker,current,day}
