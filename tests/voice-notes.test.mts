import test from 'node:test'
import assert from 'node:assert/strict'
import {audioExtension,formatAudioTime,waveform} from '../src/lib/voiceNotes.ts'
test('voice recording retains the browser file format',()=>{
 assert.equal(audioExtension('audio/mp4'),'m4a')
 assert.equal(audioExtension('audio/webm;codecs=opus'),'webm')
 assert.equal(audioExtension('audio/ogg;codecs=opus'),'ogg')
})
test('waveform uses measured amplitudes and preserves peaks',()=>{
 assert.deepEqual(waveform([0.1,0.9,0.2,0.3],2),[0.9,0.3])
 assert.deepEqual(waveform([],3),[0,0,0])
 assert.equal(waveform([0.2,0.5],48).length,48)
 assert.equal(formatAudioTime(62.9),'1:02')
 assert.equal(formatAudioTime(Infinity),'0:00')
})
