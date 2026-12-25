require('./test-timing-profiles.cjs');
const {leftSteps}=require('../lib/leftSteps.ts');
const {endingGrid,endingOffsets}=require('../lib/cueTiming.ts');
const {resolveRecording,recording}=require('../lib/marchMap.ts');
const {loopFor}=require('../lib/playbackSettings.ts');
const assert=require('node:assert/strict');
let count=0,markers=0,phrases=0;
for(const row of require('./fast-march-fixtures.json')){
 const t=resolveRecording({...row,category:row.title.includes('Solo')?'Drum Solo':'Fast March'});
 const [dur,steps]=recording(t),loop=loopFor(t),before=JSON.stringify(t);
 const grid=endingGrid(t.timing_map,steps,t.title);
 assert(grid.length>0);
 if(t.title.includes("Solo"))assert.equal(grid[0].start_ms,steps[0]);
 if(t.title.startsWith('Escort'))assert(grid.at(-1).start_ms>74000);
 for(const r of grid){
   assert(steps.includes(r.start_ms)&&r.full_ms>=400&&r.full_ms<=650,t.title);
   const offsets=endingOffsets(steps,r.start_ms,r.full_ms);
   assert.equal(offsets.length,7);
   assert(offsets.every((x,i)=>!i||x>offsets[i-1]));
   for(let i=0;i<4;i++){
    let hit=steps[steps.indexOf(r.start_ms)+i];if(hit)assert.equal(r.start_ms+offsets[i*2],hit);
   }
   phrases++;
 }
 assert.equal(JSON.stringify(t),before);
 for(const [i,hit] of steps.entries()){
  assert(!i||hit>steps[i-1]);markers++;
  for(const delta of [-36,-35,-34,0,200,450]){
   for(const n of [1,2]){
    let position=hit+delta,k=steps.findIndex(x=>x>=position+35);
    let result=leftSteps(t.title,t.source_name,position,dur,n);
    assert.deepEqual(result,k<0||k+n>steps.length?[]:steps.slice(k,k+n));count++;
    if(result.length===0){
     const repeated=leftSteps(t.title,t.source_name,position,dur,n,{action:'Repeat',repeatStartMs:loop.start,repeatEndMs:loop.end});
     assert.equal(repeated.length,n,t.title);assert(repeated[0]>=position+35);
     if(n===2)assert(Math.abs(repeated[1]-repeated[0]-1000)<=250,t.title);
     count++;
    }
   }
  }
 }
 assert.equal(leftSteps(t.title,t.source_name,0,dur+500,1),null);
}
console.log({markers,phrases,count});
