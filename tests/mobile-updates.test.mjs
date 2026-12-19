import test from 'node:test'
import assert from 'node:assert/strict'
import vm from 'node:vm'
import {readFileSync} from 'node:fs'
import worker from '../worker/index.mjs'
const source=readFileSync(new URL('../src/sw.js',import.meta.url),'utf8')
function serviceWorker(){
  const handlers=new Map(),stored=new Map()
  let offline=false,serverError=false,stalled=false,claimed=false,skipped=false,network=[]
  const self={__WB_MANIFEST:[{url:'index.html',revision:'new'},{url:'assets/new.js',revision:null}],registration:{scope:'https://example.test/'},addEventListener:(name,fn)=>handlers.set(name,fn),skipWaiting:async()=>{skipped=true},clients:{claim:async()=>{claimed=true},matchAll:async()=>[]}}
  const cache={async addAll(reqs){for(const req of reqs)stored.set(req.url,new Response('cached '+req.url))},async match(req){return stored.get(typeof req==='string'?req:req.url)?.clone()}}
  const caches={open:async()=>cache,keys:async()=>[],delete:async()=>true,match:async req=>cache.match(req)}
  vm.runInNewContext(source,{self,caches,URL,Request,Response,Set,AbortController,setTimeout:(fn,ms)=>setTimeout(fn,Math.min(ms,10)),clearTimeout,fetch:async(req,options)=>{network.push({url:req.url,options});if(offline)throw Error('offline');if(serverError)return new Response('Server unavailable',{status:503});if(stalled)return new Promise((_,reject)=>options.signal.addEventListener('abort',()=>reject(Error('timed out')),{once:true}));return new Response('latest '+req.url)}})
  const lifecycle=async name=>{let promise;handlers.get(name)({waitUntil:p=>{promise=p}});await promise}
  const request=(url,mode='navigate',method='GET')=>{let result;handlers.get('fetch')({request:{url:'https://example.test'+url,mode,method},respondWith:p=>{result=p}});return result}
  return {lifecycle,request,network,offline:()=>{offline=true},serverError:()=>{serverError=true},stall:()=>{stalled=true},get claimed(){return claimed},get skipped(){return skipped}}
}
test('installed app serves fresh shell online, cached shell offline, and leaves API/version/recovery uncached',async()=>{
 const sw=serviceWorker()
 await sw.lifecycle('install');await sw.lifecycle('activate')
 assert.equal(sw.skipped,true);assert.equal(sw.claimed,true)
 assert.match(await (await sw.request('/')).text(),/^latest/)
 assert.equal(sw.network.at(-1).options.cache,'no-store')
 assert.equal(sw.request('/.netlify/jk-connect-update'),undefined)
 assert.equal(sw.request('/version.json','cors'),undefined)
 assert.equal(sw.request('/api/call-history','cors','POST'),undefined)
 assert.equal(sw.request('/api/health','cors'),undefined)
 assert.equal(sw.request('/update.html'),undefined)
 assert.equal(sw.request('/update'),undefined)
 sw.offline()
 assert.match(await (await sw.request('/')).text(),/^cached .*index.html$/)
 assert.match(await (await sw.request('/assets/new.js','cors')).text(),/^cached/)
})
test('legacy-cache bypass URL serves the recovery page without account credentials or caching',async()=>{
 const res=await worker.fetch(new Request('https://example.test/.netlify/jk-connect-update'),{ASSETS:{fetch:async request=>{
  assert.equal(new URL(request.url).pathname,'/update')
  return new Response('Update JK Connect',{headers:{'Content-Type':'text/html'}})
 }}})
 assert.equal(res.status,200)
 assert.match(res.headers.get('cache-control'),/no-store/)
 assert.equal(await res.text(),'Update JK Connect')
})

test('weak networks and failed server responses both open the cached application shell',async()=>{
 const slow=serviceWorker();await slow.lifecycle('install');slow.stall();assert.match(await (await slow.request('/')).text(),/^cached .*index.html$/)
 const failed=serviceWorker();await failed.lifecycle('install');failed.serverError();assert.match(await (await failed.request('/')).text(),/^cached .*index.html$/)
})
