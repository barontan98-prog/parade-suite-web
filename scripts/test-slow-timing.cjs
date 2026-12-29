require('./test-timing-profiles.cjs');
const assert=require("node:assert/strict");
const {slowTargets,slowEnding,slowGrid,slowPattern}=require('../lib/slowTiming.ts');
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
  assert.deepEqual(slowTargets(grid,v-35,d,1),[v]);
  const j=i+i%2;
  assert.deepEqual(slowTargets(grid,v-35,d,2),j+1<a.length?a.slice(j,j+2):[]);
  const k=i+3-i%4;
  const ending=slowEnding(grid,v-35,d);
  if(k>=a.length)assert.deepEqual(ending,[]);
  else{
    assert.equal(ending[0],a[k]);
    assert.equal(ending.length,5);
    assert.deepEqual(ending.slice(0,a.length-k),a.slice(k,k+5));
    assert.deepEqual(slowPattern(ending).map(c=>c.filename),["Double Beat.wav","Double Beat.wav","Single Beat.wav","Single Beat.wav","Single Beat.wav"]);
  }
  if(i%4===3)assert.equal(slowEnding(grid,v-34,d)[0],a[i+4]);
  assert(v<d);n++;
 });
 const restart=a[0]-50;
 const l={repeatStartMs:restart,repeatEndMs:d};
 assert.deepEqual(slowTargets(grid,d-10,d,2,l),[d+50,d+50+a[1]-a[0]]);
 assert.deepEqual(slowEnding(grid,d-20,d),[]);
}
assert.equal(slowEnding([9000,[1,2,2,4]],0,9000),null);
assert.deepEqual(slowEnding([9000,[1000,2000,3000,4000]],0,9000),[4000,5000,6000,7000,8000]);
assert.equal(Object.keys(maps).length,9);
const custom={title:"Triumphant Spirit",category:"Inspection Tunes",timing_map:[{start_ms:1000,full_ms:1000,march:{bpm:60,duration:12000,first:1000}}],repeat_start_ms:2200};
assert.equal(slowGrid(custom)[1][0],1000);
assert.equal(loopFor(custom).start,2200);
assert.equal(profileFor({title:"Slow March - 3 Mins",category:"Drum Solo"}),"Slow March");
console.log(n,'slow counts tested');
const {estimateTempo}=require('../lib/estimateTempo.ts');
for(const bpm of [60,120]){
 const pcm=new Float32Array(8000*20);
 for(let i=0;i<pcm.length;i+=8000*60/bpm)pcm.fill(.5,i,i+120);
 assert.equal(estimateTempo(pcm,8000,bpm===60),bpm);
}
assert.equal(estimateTempo(new Float32Array(80000),8000,true),undefined);
