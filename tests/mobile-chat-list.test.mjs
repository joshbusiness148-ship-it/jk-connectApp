import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import postcss from 'postcss'

const read=path=>readFileSync(new URL('../'+path,import.meta.url),'utf8')
const root=postcss.parse(read('src/chat-list.css'))
function properties(selector){
  const found={}
  root.walkRules(rule=>{
    if(rule.selectors.includes(selector)){
      assert.equal(rule.parent.type,'atrule')
      assert.match(rule.parent.params,/max-width:\s*680px/)
      rule.walkDecls(d=>{found[d.prop]=d.value})
    }
  })
  return found
}

test('phone route fills its viewport with the main area and navigation in normal flex flow',()=>{
  const outer=properties('.app-shell.jk-messages-shell')
  assert.equal(outer.height,'100dvh')
  assert.equal(outer['flex-direction'],'column')
  const main=properties('.jk-messages-shell > .main-area')
  assert.equal(main.flex,'1 1 0')
  assert.equal(main['min-height'],'0')
  assert.equal(properties('.jk-messages-shell > .mobile-bottom-nav').position,'relative')
  assert.equal(properties('html.jk-messages-document body').overflow,'hidden')
})

test('chat list fills remaining height, and only the contact rows scroll',()=>{
  const panel=properties('.jk-messages-shell .messages-page > .jk-chat-list-panel')
  assert.equal(panel.height,'100%')
  assert.equal(panel.overflow,'hidden')
  const layout=properties('.jk-chat-list-panel > .messages-layout:not(.chat-open)')
  assert.equal(layout.flex,'1 1 0')
  const list=properties('.jk-chat-list-panel .messages-layout:not(.chat-open) > .friends-chat-list')
  assert.equal(list.display,'flex')
  assert.equal(list.flex,'1 1 0')
  assert.equal(list['max-height'],'none')
  const contacts=properties('.jk-chat-list-panel .jk-chat-list-scroll')
  assert.equal(contacts.flex,'1 1 0')
  assert.equal(contacts['min-height'],'0')
  assert.equal(contacts['overflow-y'],'auto')
  assert.equal(contacts['overflow-x'],'hidden')
  const legacy=read('src/styles.css')
  assert.doesNotMatch(legacy,/friends-chat-list\{[^}]*flex:0 0 94px/)
  assert.doesNotMatch(legacy,/friends-chat-list\{[^}]*max-height:(94px|104px|44vh)/)
})

test('tabs and all four filters are pinned above the list, without horizontal scrolling',()=>{
  const sections=properties('.jk-chat-list-panel > .wa-section-tabs')
  const filters=properties('.jk-chat-list-panel .wa-filter-row')
  assert.equal(sections['grid-template-columns'],'repeat(3, minmax(0, 1fr))')
  assert.equal(filters['grid-template-columns'],'repeat(4, minmax(0, 1fr))')
  assert.equal(sections.flex,'0 0 auto')
  assert.equal(filters.flex,'0 0 auto')
  const app=read('src/App.tsx')
  const listStart=app.indexOf('<div className="social-list friends-chat-list"')
  const filtersStart=app.indexOf('<div className="wa-filter-row">',listStart)
  const scrollerStart=app.indexOf('<div className="jk-chat-list-scroll"',filtersStart)
  const rowsStart=app.indexOf('visibleFriends.map',scrollerStart)
  const chatStart=app.indexOf('{selected&&<div className="chat-area"',rowsStart)
  assert.ok(listStart>=0 && listStart<filtersStart && filtersStart<scrollerStart && scrollerStart<rowsStart && rowsStart<chatStart)
  assert.match(app,/'All','Unread','Favorites','Groups'/)
  assert.match(read('src/main.tsx'),/import '\.\/styles\.css'\s*import '\.\/chat-list\.css'/)
})
