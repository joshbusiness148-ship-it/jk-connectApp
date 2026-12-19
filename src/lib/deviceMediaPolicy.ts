export type MediaKind='image'|'video'|'audio'
export const DEVICE_FILE_LIMIT=50*1024*1024
export const DEVICE_LIBRARY_LIMIT=250*1024*1024
export const DEVICE_ITEM_LIMIT=400
export const mimeForExtension:Record<string,string>={jpg:'image/jpeg',jpeg:'image/jpeg',png:'image/png',webp:'image/webp',gif:'image/gif',avif:'image/avif',bmp:'image/bmp',heic:'image/heic',heif:'image/heif',mp4:'video/mp4',m4v:'video/mp4',mov:'video/quicktime',webm:'video/webm',m4a:'audio/mp4',mp3:'audio/mpeg',aac:'audio/aac',wav:'audio/wav',ogg:'audio/ogg',opus:'audio/ogg',flac:'audio/flac'}
const allowed=new Set([...Object.values(mimeForExtension),'audio/webm','audio/x-wav','audio/x-m4a','audio/mp3','audio/mp4','video/ogg','audio/opus'])
export function allowedChatUrl(value:string,base:string|undefined){
  try{
    if(!base)return false
    const url=new URL(value),origin=new URL(base).origin
    const path=decodeURIComponent(url.pathname)
    return url.protocol==='https:'&&url.origin===origin&&!url.username&&!url.password&&!url.search&&!url.hash&&path.startsWith('/storage/v1/object/public/jk-chat-media/')&&path.length>42&&!/%|\\/.test(path)&&!path.split('/').some(part=>part==='..'||part==='.')
  }catch{return false}
}
export function safeMediaType(value:string,kind:MediaKind){
  const mime=value.toLowerCase().split(';')[0].trim()
  return allowed.has(mime)&&mime.startsWith(kind+'/')?mime:''
}
export function suggestedMime(url:string,kind:MediaKind){
  const ext=new URL(url).pathname.split('.').pop()?.toLowerCase()||''
  const mime=ext==='webm'&&kind==='audio'?'audio/webm':ext==='mp4'&&kind==='audio'?'audio/mp4':mimeForExtension[ext]||''
  return safeMediaType(mime,kind)
}
export function mediaFileName(url:string,kind:MediaKind,mime:string){
  const ext=Object.keys(mimeForExtension).find(e=>mimeForExtension[e]===mime)||(mime==='audio/webm'?'webm':'bin')
  let name=''
  try{name=decodeURIComponent(new URL(url).pathname.split('/').pop()||'')}catch{}
  const stem=name.replace(/\.[^.]*$/,'').replace(/[^a-zA-Z0-9_-]/g,'_').slice(0,70)||'media'
  return 'JK-Connect-'+kind+'-'+stem+'.'+ext
}
export function canKeepMedia(total:number,count:number,newSize:number,previousSize=0,exists=false){
  return newSize>0&&newSize<=DEVICE_FILE_LIMIT&&total-previousSize+newSize<=DEVICE_LIBRARY_LIMIT&&count+(exists?0:1)<=DEVICE_ITEM_LIMIT
}
