const call=(path,body='')=>fetch('/'+path,{method:'POST',headers:{'X-Worker':location.pathname.slice(1)},body})
try{
 const {Wllama}=await import('/runtime.js')
 const model=new Wllama({default:location.origin+'/runtime.wasm'})
 await call('log','Loading model')
 await model.loadModel([await (await fetch('/model')).blob()],{n_threads:4,n_ctx:1024,n_gpu_layers:0})
 await call('log','Qwen ready')
 for(;;){
   const job=await (await call('next')).json()
   if(!job){await new Promise(resolve=>setTimeout(resolve,500));continue}
   try{
     const r=await model.createChatCompletion({messages:[{role:'system',content:'Write concise, practical instructions in plain English. Use only supplied actions. No amounts, promises, new advice or introductions.'},{role:'user',content:job.prompt}],max_tokens:112,temperature:0})
     await call('result/'+job.id,r.choices[0].message.content)
   }catch(e){await call('log',String(e));await call('result/'+job.id,'')}
 }
}catch(e){await call('log',String(e)+' '+e.stack)}
