import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import postcss from 'postcss'
import {summarizeChat, sortChats} from '../src/lib/chatSummaries.ts'

const app=readFileSync(new URL('../src/App.tsx',import.meta.url),'utf8')
const css=postcss.parse(readFileSync(new URL('../src/home-experience.css',import.meta.url),'utf8'))
const rows=[
  {id:'old',sender_id:'friend',created_at:'2026-01-01T12:00:00Z',body:'Hello'},
  {id:'new',sender_id:'me',created_at:'2026-01-02T12:00:00Z',body:' ',audio_url:'voice.webm'}
]
test('the signed-in home opens conversations, not the old dashboard, and friends are one tap away',()=>{
  assert.match(app,/\[page,setPage\]=useState<Page>\('messages'\)/)
  assert.doesNotMatch(app,/function HomePage|Choose where you want to go/)
  assert.match(app,/Welcome to JK Connect<\/span><h1>Hi,/)
  assert.match(app,/Friends &amp; chats/)
  assert.match(app,/onClick=\{\(\)=>onNavigate\('friends'\)\}><UserPlus size=\{18\}\/><span>Find friends/)
  assert.match(app,/mobileNavItems=navItems.filter\(item=>\['messages','myday','friends','calls','settings'\]/)
  for(const page of ['anonymous','groups','games'])assert.match(app,new RegExp("id:'"+page+"'"))
})
test('previews preserve message privacy, recognize media, and sort recent conversations first',()=>{
  assert.equal(summarizeChat(rows,new Set(),'me')?.preview,'You: Voice message')
  assert.equal(summarizeChat(rows,new Set(['new']),'me')?.preview,'Hello')
  assert.equal(summarizeChat(rows,new Set(['new','old']),'me'),undefined)
  const photo={...rows[0],body:' ',image_url:'picture.jpg'}
  assert.equal(summarizeChat([photo],new Set(),'me')?.preview,'Photo')
  assert.equal(summarizeChat([{...photo,image_url:null,video_url:'clip.mp4'}],new Set(),'me')?.preview,'Video')
  assert.deepEqual(sortChats([{id:'a',full_name:'Alice'},{id:'z',full_name:'Zoe'}],{z:summarizeChat(rows,new Set(),'me')!}).map(x=>x.id),['z','a'])
})
test('story photo and video previews share a clipped, square circular frame',()=>{
  const decl=(selector:string,prop:string)=>{
    let result:string|undefined
    css.walkRules(rule=>{if(rule.selectors.includes(selector))rule.walkDecls(prop,entry=>{result=entry.value})})
    return result
  }
  assert.equal(decl('.myday-ring','width'),decl('.myday-ring','height'))
  assert.equal(decl('.myday-ring','overflow'),'hidden')
  assert.equal(decl('.myday-ring','border-radius'),'50%')
  assert.equal(decl('.myday-ring > .jk-story-thumb','overflow'),'hidden')
  for(const tag of ['img','video']) {
    assert.equal(decl('.myday-ring > .jk-story-thumb > '+tag,'object-fit'),'cover')
    assert.equal(decl('.myday-ring > .jk-story-thumb > '+tag,'object-position'),'center')
  }
  assert.ok(app.includes("jk-story-thumb jk-story-thumb-"))
})
