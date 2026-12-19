import {supabase} from './supabase'
import {resumableUpload} from './resumableUpload'

export type MediaBucket='jk-chat-media'|'jk-my-day'|'jk-avatars'
export const mediaLimits:Record<MediaBucket,number>={'jk-chat-media':50*1024*1024,'jk-my-day':50*1024*1024,'jk-avatars':5*1024*1024}
export type UploadStats={files:number;originalBytes:number;uploadedBytes:number}
const key=(userId:string)=>'jk-media-stats-v1:'+userId
export function readUploadStats(userId:string):UploadStats{
  try{const v=JSON.parse(localStorage.getItem(key(userId))||'null');if(v&&['files','originalBytes','uploadedBytes'].every(k=>Number.isSafeInteger(v[k])&&v[k]>=0))return v}catch{}
  return {files:0,originalBytes:0,uploadedBytes:0}
}
export function resetUploadStats(userId:string){try{localStorage.removeItem(key(userId))}catch{}}
function remember(userId:string,original:number,uploaded:number){
  try{const s=readUploadStats(userId);localStorage.setItem(key(userId),JSON.stringify({files:s.files+1,originalBytes:s.originalBytes+original,uploadedBytes:s.uploadedBytes+uploaded}))}catch{}
}
export function checkMediaSize(bucket:MediaBucket,size:number){
  if(size<=0)return 'Choose a non-empty file.'
  if(size>mediaLimits[bucket])return 'This file exceeds the '+(mediaLimits[bucket]/1024/1024)+' MB upload limit. Choose a smaller file.'
  return ''
}
// Keep JPEG extensions/MIME intact and leave animated, transparent, video and voice content unchanged.
export async function optimizePhoto(blob:Blob):Promise<Blob>{
  if(blob.type.toLowerCase()!=='image/jpeg'||blob.size<350*1024||typeof createImageBitmap!=='function')return blob
  let image:ImageBitmap|undefined
  try{
    image=await createImageBitmap(blob)
    const scale=Math.min(1,1600/Math.max(image.width,image.height))
    const canvas=document.createElement('canvas')
    canvas.width=Math.max(1,Math.round(image.width*scale));canvas.height=Math.max(1,Math.round(image.height*scale))
    const ctx=canvas.getContext('2d');if(!ctx)return blob
    ctx.drawImage(image,0,0,canvas.width,canvas.height)
    const result=await new Promise<Blob|null>(resolve=>canvas.toBlob(resolve,'image/jpeg',0.84))
    return result&&result.size<blob.size?result:blob
  }catch{return blob}finally{image?.close()}
}
// Existing media paths and public URLs stay compatible. R2 is intentionally not activated.
const preparedFiles=new WeakMap<Blob,Promise<Blob>>()
export async function uploadManagedMedia(userId:string,bucket:MediaBucket,path:string,blob:Blob,options:{contentType?:string;upsert?:boolean;hd?:boolean}={},onUploaded?:(blob:Blob)=>void){
  if(!supabase)return {error:new Error('Storage is not connected.')}
  const limit=checkMediaSize(bucket,blob.size);if(limit)return {error:new Error(limit)}
  const {hd,...storageOptions}=options
  let cached=preparedFiles.get(blob);if(!cached&&!hd){cached=optimizePhoto(blob);preparedFiles.set(blob,cached)}
  const prepared=hd?blob:await cached!
  try{
    let result:{error:any}
    if(prepared.size>=6*1024*1024&&!storageOptions.upsert){
      const {data}=await supabase.auth.getSession();if(!data.session?.access_token)return {error:new Error('Sign in to upload.')}
      await resumableUpload({origin:import.meta.env.VITE_SUPABASE_URL,bucket,path,blob:prepared,token:data.session.access_token,contentType:storageOptions.contentType||prepared.type||'application/octet-stream'})
      result={error:null}
    }else result=await supabase.storage.from(bucket).upload(path,prepared,storageOptions)
    if(!result.error)remember(userId,blob.size,prepared.size)
    if(!result.error)onUploaded?.(prepared)
    return result
  }catch(e){return {error:e instanceof Error?e:new Error('Upload failed. Please try again.')}}
}
export function formatBytes(value:number){
  if(value<1024)return value+' B'
  if(value<1024*1024)return (value/1024).toFixed(1)+' KB'
  return (value/1024/1024).toFixed(1)+' MB'
}
