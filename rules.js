function month(offset=0){
  const now=new Date()
  return new Date(Date.UTC(now.getFullYear(),now.getMonth()+offset,1)).toISOString().slice(0,7)
}
function sample(){
  const history={}
  ;[651,660,657,673,680,688,694,711,705,723,730,742].forEach((s,i)=>history[month(i-11)]=s)
  return {score:742,limit:100000,balance:42000,loans:2,missed:0,enquiries:3,age:36,history,done:{[month()]:['reminders']},demo:true}
}
function blank(){
  return {score:null,history:{},done:{},demo:false,setup:true}
}
function schedule(count){
  return Array.from({length:count},(_,i)=>Math.floor(i*7/count))
}
const money=n=>'₹'+n.toLocaleString('en-IN')
function analyze(p){
  const usage=p.limit?p.balance*100/p.limit:null
  const target=Math.floor(p.limit*0.3), gap=Math.max(0,p.balance-target)
  const tasks=[]
  function add(id,title,detail){tasks.push({id,title,detail})}
  if(p.missed)add('late','Review missed payments','Check any overdue bills with your lender and agree on a repayment plan.')
  if(gap)add('reduce','Reduce card usage to 30% or less','Pay down '+money(gap)+' when affordable to reach '+money(target)+' outstanding.')
  if(p.enquiries>=3)add('pause','Space out credit applications','Review your '+p.enquiries+' recent enquiries before applying for more credit.')
  add('reminders','Set up payment reminders','Schedule alerts before '+(p.loans?p.loans+' loan EMI due dates and ':'')+'bill due dates.')
  if(p.age<12)add('age','Build a steady payment record','Review your statements each month and keep payments on time.')
  if(p.limit&&!gap)add('low','Keep card balances low','Check balances against your '+money(p.limit)+' combined limit each week.')
  add('report','Check your credit report','Review accounts and flag unfamiliar entries to the lender or bureau.')
  return {usage,gap,tasks}
}
function update(p,b){
  if(b?.action==='reset')return sample()
  if(b?.action==='toggle'){
    if(!analyze(p).tasks.some(t=>t.id===b.id))throw Error('Unknown task')
    const ids=new Set(p.done[month()]||[])
    ids.has(b.id)?ids.delete(b.id):ids.add(b.id)
    p.done[month()]=[...ids]
    return p
  }
  if(b?.action!=='save')throw Error('Invalid action')
  for(const [k,max] of Object.entries({score:900,limit:1e9,balance:1e9,loans:999,missed:999,enquiries:999,age:1200})){
    if(k==='score'&&b.score===null)continue
    if(!Number.isInteger(b[k])||b[k]<(k==='score'?300:0)||b[k]>max)throw Error('Invalid '+k)
  }
  if(!b.limit&&b.balance)throw Error('Enter a credit limit for this balance.')
  const next={...p}
  for(const key of ['limit','balance','loans','score','age','enquiries','missed'])next[key]=b[key]
  if(b.fresh===true){next.history={};next.done={};next.demo=false}
  else if(p.limit!==b.limit||p.balance!==b.balance){
    next.done[month()]=(next.done[month()]||[]).filter(id=>!['low','reduce'].includes(id))
  }
  next.setup=false
  if(next.score!==null && b.recordScore!==false)next.history[month()]=next.score
  else if(next.score===null)next.score=Object.values(next.history).at(-1)??null
  return next
}
if(typeof module!=='undefined')module.exports={sample,update,analyze,month,blank,schedule}
