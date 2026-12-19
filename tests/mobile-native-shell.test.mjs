import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
const read=p=>readFileSync(new URL(p,import.meta.url),'utf8')
test('mobile settings use shrinkable grids and input widths, without disabling accessible pinch zoom',()=>{
 const css=read('../src/mobile-app.css'),html=read('../index.html'),main=read('../src/main.tsx')
 assert.match(html,/width=device-width, initial-scale=1\.0/)
 assert.doesNotMatch(html,/user-scalable=no|maximum-scale=1/)
 assert.match(main,/import '\.\/mobile-app\.css'/)
 assert.match(css,/\.stack-form[^{}]+\{grid-template-columns:minmax\(0,1fr\)/)
 assert.match(css,/\.stack-form input\[type=file\]\{width:100%;min-width:0;max-width:100%/)
 assert.match(css,/font-size:16px/)
 assert.match(css,/\.app-shell:not\(\.jk-messages-shell\)>\.main-area\{width:100%;padding-bottom:calc\(76px/)
})
test('profile photos use an independent button and a full-screen uncut photo dialog',()=>{
 const app=read('../src/App.tsx'),photo=read('../src/ProfilePhoto.tsx'),css=read('../src/mobile-app.css')
 assert.match(app,/<ProfilePhoto src=\{f.avatar_url\}[^>]+\/><button className="person-row"/)
 assert.match(app,/<ProfilePhoto src=\{selected.avatar_url\}/)
 assert.match(app,/<ProfilePhoto className="member-avatar"/)
 assert.match(photo,/createPortal\(/)
 assert.match(photo,/aria-modal="true"/)
 assert.match(photo,/e.key==='Escape'/)
 assert.match(css,/\.jk-profile-overlay\{position:fixed;inset:0/)
 assert.match(css,/\.jk-profile-stage>img\{[^}]+object-fit:contain/)
})
test('offline startup offers shell without circumventing authentication or submitting messages',()=>{
 const app=read('../src/App.tsx'),offline=read('../src/OfflineShell.tsx')
 assert.match(app,/\(!online\|\|authStalled\)&&!session\)return <OfflineShell/)
 assert.match(app,/supabase!\.auth\.getSession\(\)/)
 assert.match(app,/if\(!isOnline\(\)\)\{setError\('You are offline. Your draft has not been sent.'\);return\}/)
 assert.match(app,/disabled=\{!online\|\|busy\|\|voice.active/)
 assert.match(offline,/securely load your account/)
 assert.match(offline,/aria-label="Offline navigation"/)
})
