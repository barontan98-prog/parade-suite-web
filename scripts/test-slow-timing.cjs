require('./test-timing-profiles.cjs');
const assert=require("node:assert/strict");
const {slowTargets,slowEnding,slowGrid}=require('../lib/slowTiming.ts');
const maps=require('../lib/slowMaps.json');
const {profileFor,loopFor}=require('../lib/playbackSettings.ts');
let n=0;
for (const [key,grid] of Object.entries(maps)){
 const [d,a]=grid;
 assert.equal(slowGrid({category:'Slow March',title:key}),grid);
 assert.equal(slowGrid({category:'Fast March',title:key}),undefined);
 assert.equal(slowTargets(grid,0,d+300,1),null);
 assert.equal(slowEnding(grid,0,d+300),null);
 a.forEach((v,i)=>{
  if(i)assert(v-a[i-1]>700&&v-a[i-1]<1250);
  if(i%2===0){
   assert.deepEqual(slowTargets(grid,v-35,d,1),[v]);
   assert.deepEqual(slowTargets(grid,v-35,d,2),i+2<a.length?[v,a[i+2]]:[]);
  }
  if(i%4===0&&i+4<a.length)assert.deepEqual(slowEnding(grid,v-500,d),a.slice(i,i+5));
  assert(v<d);n++;
 });
 const restart=a[0]-50;
 const l={repeatStartMs:restart,repeatEndMs:d};
 assert.deepEqual(slowTargets(grid,d-10,d,2,l),[d+50,d+50+a[2]-a[0]]);
 assert.deepEqual(slowEnding(grid,d-20,d),[]);
}
assert.equal(Object.keys(maps).length,9);
const custom={title:"Triumphant Spirit",category:"Inspection Tunes",timing_map:[{start_ms:1000,full_ms:1000,march:{bpm:60,duration:12000,first:1000}}],repeat_start_ms:2200};
assert.equal(slowGrid(custom)[1][0],1000);
assert.equal(loopFor(custom).start,2200);
assert.equal(profileFor({title:"Slow March - 3 Mins",category:"Drum Solo"}),"Slow March");
console.log(n,'slow counts tested');
