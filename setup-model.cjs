const fs=require('node:fs')
const {createHash}=require('node:crypto')
const {pipeline}=require('node:stream/promises')
async function run(){
 fs.mkdirSync('.automation',{recursive:true})
 const filename='.automation/coach.gguf'
 if(!fs.existsSync(filename)){
   const response=await fetch('https://huggingface.co/Qwen/Qwen2.5-0.5B-Instruct-GGUF/resolve/main/qwen2.5-0.5b-instruct-q4_k_m.gguf')
   if(!response.ok)throw Error('Model download failed')
   await pipeline(response.body,fs.createWriteStream(filename+'.part'))
 }
 const file=fs.existsSync(filename)?filename:filename+'.part'
 const hash=createHash('sha256')
 for await(const chunk of fs.createReadStream(file))hash.update(chunk)
 if(hash.digest('hex')!=='74a4da8c9fdbcd15bd1f6d01d621410d31c6fc00986f5eb687824e7b93d7a9db')throw Error('Model checksum mismatch')
 if(file!==filename)fs.renameSync(file,filename)
 console.log('Qwen model verified')
}
run()
