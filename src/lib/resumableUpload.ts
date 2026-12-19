// TUS: a failed transfer can resume at the server's acknowledged byte offset.
const CHUNK=6*1024*1024
type Transfer={url:string;complete:boolean}
const transfers=new Map<string,Transfer>()
const encode=(s:string)=>btoa(String.fromCharCode(...new TextEncoder().encode(s)))
export async function resumableUpload({origin,bucket,path,blob,token,contentType,fetcher=fetch}:{origin:string;bucket:string;path:string;blob:Blob;token:string;contentType:string;fetcher?:typeof fetch}){
 const base=new URL(origin)
 if(base.protocol!=='https:')throw Error('Secure storage connection required.')
 if(/^[a-z0-9]+\.supabase\.co$/.test(base.hostname))base.hostname=base.hostname.replace('.supabase.co','.storage.supabase.co')
 const endpoint=new URL('/storage/v1/upload/resumable',base)
 const key=endpoint.href+'|'+bucket+'|'+path
 const headers={Authorization:'Bearer '+token,'Tus-Resumable':'1.0.0'}
 let state=transfers.get(key), offset=0
 if(state?.complete)return
 if(state){
  const result=await fetcher(state.url,{method:'HEAD',headers,cache:'no-store'})
  if(result.status===404||result.status===410){transfers.delete(key);state=undefined}
  else if(!result.ok)throw Error('Could not resume upload. Retry the same attachment.')
  else {offset=Number(result.headers.get('Upload-Offset'));if(!result.headers.has('Upload-Offset')||!Number.isSafeInteger(offset)||offset<0||offset>blob.size)throw Error('Invalid upload offset.')}
 }
 if(!state){
  const meta=Object.entries({bucketName:bucket,objectName:path,contentType,cacheControl:'3600'}).map(([k,v])=>k+' '+encode(v)).join(',')
  const started=await fetcher(endpoint.href,{method:'POST',headers:{...headers,'Upload-Length':String(blob.size),'Upload-Metadata':meta,'x-upsert':'false'}})
  if(!started.ok)throw Error('Could not start upload ('+started.status+').')
  const location=started.headers.get('Location');if(!location)throw Error('Storage did not return an upload location.')
  const url=new URL(location,endpoint);if(url.origin!==endpoint.origin||!url.pathname.startsWith(endpoint.pathname+'/'))throw Error('Unexpected upload location.')
  state={url:url.href,complete:false};transfers.set(key,state)
 }
 while(offset<blob.size){
  const end=Math.min(offset+CHUNK,blob.size)
  const response=await fetcher(state.url,{method:'PATCH',headers:{...headers,'Content-Type':'application/offset+octet-stream','Upload-Offset':String(offset)},body:blob.slice(offset,end)})
  if(!response.ok)throw Error('Upload interrupted. Retry to resume from the saved position.')
  const next=Number(response.headers.get('Upload-Offset'))
  if(!response.headers.has('Upload-Offset')||next!==end)throw Error('Storage returned an unexpected offset. Retry to resume.')
  offset=next
 }
 state.complete=true
 // Bounded in-memory cache. Files themselves stay in the selected attachment state.
 if(transfers.size>150){for(const [id,value] of transfers){if(value.complete&&id!==key){transfers.delete(id);break}}}
}
