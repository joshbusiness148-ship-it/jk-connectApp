import test from 'node:test'
import assert from 'node:assert/strict'
import {storyKind,storyText,TEXT_STORY} from '../src/lib/storyMedia.ts'
import {readFileSync} from 'node:fs'
test('My Day distinguishes text, voice recordings (including WebM), photos and videos',()=>{
 assert.equal(storyKind(TEXT_STORY),'text')
 for(const ext of ['webm','m4a','ogg','mp3'])assert.equal(storyKind('https://example.test/123-voice.'+ext),'voice')
 assert.equal(storyKind('https://example.test/123.webm'),'video')
 assert.equal(storyKind('https://example.test/123.mp4'),'video')
 assert.equal(storyKind('https://example.test/photo.png'),'image')
 assert.equal(storyText('  Hello  '),'Hello')
 assert.equal(storyText('x'.repeat(1200)).length,1000)
 const app=readFileSync(new URL('../src/App.tsx',import.meta.url),'utf8')
 assert.ok(app.includes('Post to My Day')&&app.includes('Record voice update')&&app.includes('What’s on your mind?'))
 assert.ok(app.includes('storyVoice.blob')&&app.includes('storyKind(viewStory.media_url)'))
})
