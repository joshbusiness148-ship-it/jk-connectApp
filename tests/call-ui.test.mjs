import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const read = path => readFileSync(new URL(path, import.meta.url), 'utf8')
const calling = read('../src/Calling.tsx')
const callCss = read('../src/calling.css')
const sw = read('../src/sw.js')
const playback = read('../src/StoryPlayback.tsx')
const playbackCss = read('../src/story-playback.css')

test('incoming calls use the app-wide full-screen caller screen with profile and answer/decline controls', () => {
  assert.match(calling, /incoming-call-overlay/)
  assert.match(calling, /incoming-call-screen/)
  assert.match(calling, /<Avatar person=\{person\}\/>/)
  assert.match(calling, /aria-label=\{incoming\?'Incoming call':'JK Connect call'\}/)
  assert.match(calling, /<span>Answer<\/span>/)
  assert.match(calling, /\{incoming\?'Decline'/)
  assert.match(callCss, /\.jk-call-dialog\.incoming-call-screen/)
})

test('foreground push is relayed to the full-screen call UI without a second notification', () => {
  assert.match(sw, /client\.visibilityState==='visible'/)
  assert.match(sw, /JK_INCOMING_CALL_PUSH/)
  assert.match(sw, /self\.registration\.showNotification/)
  assert.match(calling, /JK_OPEN_CALL.*JK_INCOMING_CALL_PUSH/)
})

test('My Day starts video and voice unmuted and requests autoplay', () => {
  assert.match(playback, /\[muted,setMuted\]=useState\(false\)/)
  assert.match(playback, /<video[^\n]*?autoPlay muted=\{muted\}/)
  assert.match(playback, /<audio[^\n]*?autoPlay/)
  assert.match(playback, /setNeedsPlay\(true\)/)
})

test('My Day viewer and media stage occupy the full screen', () => {
  assert.match(playbackCss, /\.jk-playback-overlay\{[^}]*padding:0/s)
  assert.match(playbackCss, /\.jk-playback-card\{[^}]*width:100%;height:100dvh/s)
  assert.match(playbackCss, /\.jk-playback-card>\.jk-playback-stage\{[^}]*position:absolute;[^}]*inset:0/s)
})
