const http=require('node:http'),fs=require('node:fs'),path=require('node:path')
const {spawn}=require('node:child_process')
const {randomUUID}=require('node:crypto')
async function startAI(){
 try{await fetch('http://127.0.0.1:8087/health');return}catch{}
 const chrome=process.env.CHROME_PATH||'C:/Program Files/Google/Chrome/Application/chrome.exe'
 const lib=fs.existsSync('node_modules/@wllama/wllama')?'node_modules':'.wasm/node_modules'
 if(!fs.existsSync(chrome)||!fs.existsSync('.automation/coach.gguf'))return
 const key=randomUUID()
 let job,ready=false
 const files={'/runtime.js':lib+'/@wllama/wllama/esm/index.js','/runtime.wasm':lib+'/@wllama/wllama/esm/wasm/wllama.wasm','/model':'.automation/coach.gguf','/worker.js':'worker.js'}
 const server=http.createServer(async(req,res)=>{
   const url=req.url
   res.setHeader('Cross-Origin-Embedder-Policy','require-corp')
   res.setHeader('Cross-Origin-Opener-Policy','same-origin')
   if(req.headers.host!=='127.0.0.1:8087'||(req.headers.origin&&req.headers.origin!=='http://127.0.0.1:8087')){res.writeHead(403);return res.end()}
   if(url==='/health')return res.end(JSON.stringify({ready}))
   if(url==='/'+key){res.setHeader('Content-Type','text/html');return res.end('<script type="module" src="/worker.js"></script>')}
   if(Object.hasOwn(files,url)){
     res.setHeader('Content-Type',url.endsWith('.js')?'text/javascript':url.endsWith('wasm')?'application/wasm':'application/octet-stream')
     return fs.createReadStream(files[url]).pipe(res)
   }
   let body=''
   for await(const chunk of req){body+=chunk;if(body.length>4000){res.writeHead(413);return res.end()}}
   if(url==='/generate'&&req.headers['content-type']==='application/json'){
     if(!ready||job){res.writeHead(503);return res.end('Busy or starting')}
     const id=randomUUID()
     job={id,prompt:body,res}
     res.on('close',()=>{if(job?.id===id)job=null})
     return
   }
   if(req.headers['x-worker']!==key){res.writeHead(403);return res.end()}
   if(url==='/log')console.log(body)
   if(url==='/next'){
     ready=true
     return res.end(JSON.stringify(job?{id:job.id,prompt:job.prompt}:null))
   }
   if(job&&url==='/result/'+job.id){job.res.end(body);job=null}
   res.end()
 })
 server.listen(8087,'127.0.0.1')
 const child=spawn(chrome,['--headless=new','--disable-background-networking','--no-first-run','--disable-extensions','--user-data-dir='+path.resolve('.automation/wasm-profile'),'http://127.0.0.1:8087/'+key],{windowsHide:true,stdio:'ignore'})
 child.on('exit',()=>server.close())
 return child
}
module.exports=startAI
if(require.main===module)startAI()
