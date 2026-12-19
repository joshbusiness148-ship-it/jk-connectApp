import test from 'node:test'
import assert from 'node:assert/strict'
import {resumableUpload} from '../src/lib/resumableUpload.ts'
test('large upload resumes after interruption from verified offset',async()=>{
 const chunk=6*1024*1024,blob=new Blob([new Uint8Array(chunk+5)]),seen:string[]=[]
 let offset=0,failed=false
 const fetcher:typeof fetch=async(_url,opts)=>{const method=opts?.method||'GET';seen.push(method)
  if(method==='POST')return new Response(null,{status:201,headers:{Location:'https://abc.storage.supabase.co/storage/v1/upload/resumable/id'}})
  if(method==='HEAD')return new Response(null,{headers:{'Upload-Offset':String(offset)}})
  if(offset===chunk&&!failed){failed=true;return new Response(null,{status:503})}
  assert.equal(Number(new Headers(opts?.headers).get('Upload-Offset')),offset);offset+=(opts?.body as Blob).size
  return new Response(null,{status:204,headers:{'Upload-Offset':String(offset)}})
 }
 const args={origin:'https://abc.supabase.co',bucket:'media',path:'file',blob,token:'test',contentType:'image/jpeg',fetcher}
 await assert.rejects(resumableUpload(args),/interrupted/)
 await resumableUpload(args);assert.equal(offset,blob.size);assert.deepEqual(seen,['POST','PATCH','PATCH','HEAD','PATCH'])
 await resumableUpload(args);assert.equal(seen.length,5)
})
test('rejects a cross-origin upload location before sending credentials',async()=>{
 const args={origin:'https://abc.supabase.co',bucket:'media',path:'other',blob:new Blob(['x']),token:'test',contentType:'text/plain',fetcher:async()=>new Response(null,{status:201,headers:{Location:'https://other.test/leak'}})}
 await assert.rejects(resumableUpload(args),/Unexpected/)
})
