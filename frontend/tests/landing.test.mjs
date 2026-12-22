import test from 'node:test';
import assert from 'node:assert/strict';
import {INTRODUCTIONS,nextIntroduction,initialTheme} from '../src/landing/agents.mjs';
import {selectAgentVoice,configureAgentUtterance} from '../src/studio/voice.mjs';
test('landing theme respects a stored choice before device preference',()=>{
 assert.equal(initialTheme('light',true),'light');assert.equal(initialTheme('dark',false),'dark');
 assert.equal(initialTheme(null,true),'dark');assert.equal(initialTheme('invalid',false),'light');
});
test('guided introductions cover all departments with captions and bounded navigation',()=>{
 assert.deepEqual(INTRODUCTIONS.map(a=>a.id),['ceo','finance','marketing','hr','operations']);
 assert.ok(INTRODUCTIONS.every(a=>a.speech.length>100&&a.description&&a.example));
 assert.equal(nextIntroduction(4),0);assert.equal(nextIntroduction(0,-1),4);
});
test('female executives pick female voices and male executives pick male voices',()=>{
 const windowsVoices=[
  {name:'Microsoft David - English (United States)',lang:'en-US'},
  {name:'Microsoft Mark - English (United States)',lang:'en-US'},
  {name:'Microsoft Zira - English (United States)',lang:'en-US'},
  {name:'Microsoft Aria Online (Natural) - English (United States)',lang:'en-US'},
  {name:'Microsoft Guy Online (Natural) - English (United States)',lang:'en-US'},
 ];
 for(const id of ['ceo','marketing','hr']){
  const v=selectAgentVoice(windowsVoices,id);
  assert.ok(v&&!/david|mark|guy/i.test(v.name),`${id} should not pick a male voice, got ${v?.name}`);
 }
 for(const id of ['finance','operations']){
  const v=selectAgentVoice(windowsVoices,id);
  assert.ok(v&&!/zira|aria/i.test(v.name),`${id} should not pick a female voice, got ${v?.name}`);
 }
 const utt={lang:'',voice:null,pitch:1,rate:1};
 configureAgentUtterance(utt,'ceo',[{name:'Microsoft David',lang:'en-US'}]);
 assert.ok(utt.pitch>1.05,'female fallback pitch should be elevated when only male voice exists');
});
