require('./test-timing-profiles.cjs');
const assert=require('node:assert/strict');
const {libraryTrack,integrated,timingSource}=require('../lib/timingLibrary.ts');
const {profileFor,loopFor}=require('../lib/playbackSettings.ts');
const {recording}=require('../lib/marchMap.ts');
const {endingGrid}=require('../lib/cueTiming.ts');
const {slowGrid,slowTargets}=require('../lib/slowTiming.ts');
const {leftSteps}=require('../lib/leftSteps.ts');
const catalog=require('../lib/timingLibrary.json');
const fast=require('./fast-march-fixtures.json');
let n=0;
for(const [key,e] of Object.entries(catalog)){
  const raw={title:key,category:e.category,source_name:key+'.wav',has_lib:false,timing_map:[]};
  const t=libraryTrack(raw);
  assert.equal(timingSource(t),'Integrated',key);
  assert.equal(loopFor(t).start,e.repeat);
  assert.equal(raw.timing_map.length,0);
  assert.equal(t.has_lib,false);
  assert.deepEqual(libraryTrack(t),t);
  assert.equal(libraryTrack({...raw,repeat_start_ms:0}).repeat_start_ms,0);
  const saved={...raw,repeat_start_ms:1200,repeat_end_ms:9000,timing_map:[{start_ms:1100,full_ms:500,half_ms:250}]};
  assert.deepEqual(libraryTrack(saved).timing_map,saved.timing_map);
  assert.deepEqual(loopFor(libraryTrack(saved)),loopFor(saved));
  const slow=slowGrid(t);
  const [duration,marks]=slow||recording(t);
  assert.equal(e.duration,duration);
  assert(e.repeat>=0 && e.repeat<duration);
  const steps=slow?marks.filter((_,i)=>i%2===0):marks;
  const targets=(pos,count,d=duration)=>slow?slowTargets(slow,pos,d,count):leftSteps(t.title,t.source_name,pos,d,count);
  assert.equal(targets(0,1,duration+500),null);
  for(let i=0;i<steps.length;i++){
    const p=steps[i]-40;
    assert.deepEqual(targets(p,1),[steps[i]]);
    const pair=slow?marks.slice(i*2,i*2+2):steps.slice(i,i+2);
    assert.deepEqual(targets(p,2),pair.length===2?pair:[]);
    n++;
  }
  if(!slow){
    const original=fast.find(x=>recording(x)===recording(t));
    assert(original);
    if(/knights|welearn/.test(key)){
      assert.deepEqual(t.timing_map.map(r=>r.start_ms),original.timing_map.map(r=>r.start_ms));
    }else{
      const grid=x=>endingGrid(x.timing_map,marks,key).map(r=>r.start_ms);
      assert.deepEqual(grid(t),grid(libraryTrack({...original,category:t.category})),key);
    }
  }
}
assert.equal(Object.keys(catalog).length,35);
assert.equal(integrated({category:"Others",title:"Colour March"}),undefined);
assert.equal(integrated({category:"Drum Solo",title:"Dressing Roll Original"}),undefined);
console.log('35 integrated recordings without LIB rows, LEFT markers checked:',n);
