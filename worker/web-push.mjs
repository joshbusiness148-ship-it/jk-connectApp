// RFC 8291 single-record aes128gcm encryption and RFC 8292 VAPID authentication.
// No external notification provider or message contents are required.
const encoder=new TextEncoder()
export const b64url=bytes=>btoa(String.fromCharCode(...new Uint8Array(bytes))).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'')
export const decode=value=>Uint8Array.from(atob(value.replace(/-/g,'+').replace(/_/g,'/').padEnd(Math.ceil(value.length/4)*4,'=')),c=>c.charCodeAt(0))
const concat=(...arrays)=>{const result=new Uint8Array(arrays.reduce((sum,a)=>sum+a.length,0));let pos=0;for(const a of arrays){result.set(a,pos);pos+=a.length}return result}
const utf=value=>encoder.encode(value)
export function pushEndpoint(value){
  if(typeof value!=='string'||value.length>2048)return null
  try{
    const url=new URL(value)
    const host=url.hostname
    const valid=host==='fcm.googleapis.com'||host==='updates.push.services.mozilla.com'||host==='push.services.mozilla.com'||host==='web.push.apple.com'||host.endsWith('.push.apple.com')||host.endsWith('.notify.windows.com')
    if(!valid||url.protocol!=='https:'||url.port||url.username||url.password||url.hash||url.pathname==='/')return null
    return url
  }catch{return null}
}
export function validSubscription(sub){
  if(!sub||!pushEndpoint(sub.endpoint))return false
  try{
    const p=sub.keys?.p256dh,a=sub.keys?.auth
    if(typeof p!=='string'||typeof a!=='string'||!/^[\w-]{87}$/.test(p)||!/^[\w-]{22}$/.test(a))return false
    const pub=decode(p);return pub.length===65&&pub[0]===4&&decode(a).length===16
  }catch{return false}
}
export function pushKeys(secret){
  const key=JSON.parse(secret||'null')
  if(!key?.privateJwk?.d||!key?.publicKey||decode(key.publicKey).length!==65)throw Error('Web Push not configured')
  return key
}
async function hkdf(material,salt,info,length){
  const key=await crypto.subtle.importKey('raw',material,'HKDF',false,['deriveBits'])
  return new Uint8Array(await crypto.subtle.deriveBits({name:'HKDF',hash:'SHA-256',salt,info},key,length*8))
}
export async function encryptPush(subscription,text){
  const clientPub=decode(subscription.p256dh),auth=decode(subscription.auth)
  const peer=await crypto.subtle.importKey('raw',clientPub,{name:'ECDH',namedCurve:'P-256'},false,[])
  const sender=await crypto.subtle.generateKey({name:'ECDH',namedCurve:'P-256'},true,['deriveBits'])
  const serverPub=new Uint8Array(await crypto.subtle.exportKey('raw',sender.publicKey))
  const shared=new Uint8Array(await crypto.subtle.deriveBits({name:'ECDH',public:peer},sender.privateKey,256))
  const ikm=await hkdf(shared,auth,concat(utf('WebPush: info\0'),clientPub,serverPub),32)
  const salt=crypto.getRandomValues(new Uint8Array(16))
  const cek=await hkdf(ikm,salt,utf('Content-Encoding: aes128gcm\0'),16)
  const nonce=await hkdf(ikm,salt,utf('Content-Encoding: nonce\0'),12)
  const key=await crypto.subtle.importKey('raw',cek,'AES-GCM',false,['encrypt'])
  const plaintext=concat(utf(text),new Uint8Array([2]))
  if(plaintext.length>3993)throw Error('Push payload too large')
  const encrypted=new Uint8Array(await crypto.subtle.encrypt({name:'AES-GCM',iv:nonce,tagLength:128},key,plaintext))
  const header=new Uint8Array(21)
  header.set(salt);new DataView(header.buffer).setUint32(16,4096);header[20]=serverPub.length
  return concat(header,serverPub,encrypted)
}
export async function vapidAuthorization(endpoint,keys,subject){
  const url=pushEndpoint(endpoint)
  if(!url)throw Error('Invalid push endpoint')
  const key=await crypto.subtle.importKey('jwk',keys.privateJwk,{name:'ECDSA',namedCurve:'P-256'},false,['sign'])
  const head=b64url(utf(JSON.stringify({typ:'JWT',alg:'ES256'})))
  const claim=b64url(utf(JSON.stringify({aud:url.origin,exp:Math.floor(Date.now()/1000)+3600,sub:subject})))
  const unsigned=head+'.'+claim
  const signature=await crypto.subtle.sign({name:'ECDSA',hash:'SHA-256'},key,utf(unsigned))
  return 'vapid t='+unsigned+'.'+b64url(signature)+', k='+keys.publicKey
}
export async function deliverPush(sub,keys,subject,fetcher=fetch,{payload={type:'message'},ttl=3600,urgency='normal'}={}){
  const url=pushEndpoint(sub.endpoint)
  if(!url)return 410
  const body=await encryptPush(sub,JSON.stringify(payload))
  const authorization=await vapidAuthorization(sub.endpoint,keys,subject)
  const res=await fetcher(url.href,{method:'POST',redirect:'manual',headers:{Authorization:authorization,'Content-Encoding':'aes128gcm','Content-Type':'application/octet-stream',TTL:String(ttl),Urgency:urgency},body,signal:AbortSignal.timeout(8000)})
  return res.status
}
