// Run from the project root with node scripts/test-timing-profiles.cjs.
const ts = require("typescript");
const fs = require("node:fs");
const assert = require("node:assert/strict");
require.extensions[".ts"] = (mod,path) => mod._compile(ts.transpileModule(
  fs.readFileSync(path,"utf8"), {compilerOptions:{
    module:ts.ModuleKind.CommonJS, esModuleInterop:true, target:ts.ScriptTarget.ES2022
  }}).outputText,path);
const {profileFor, loopFor, loopPatch, cuePatch} = require("../lib/playbackSettings.ts");
const {resolveRecording,timingStatus} = require("../lib/marchMap.ts");
const row = start_ms => ({start_ms,full_ms:500,half_ms:250});
for(const [title,category,profile] of [
  ["Markers Drum Solo","Drum Solo","Fast March"],
  ["Corp of Drum Solo","Drum Solo","Fast March"],
  ["Slow March - 3 Mins","Drum Solo","Slow March"],
  ["Dressing Roll Original","Drum Solo","Standard"],
  ["Triumphant Spirit","Inspection Tunes","Slow March"],
  ["Bobs Own Slow March","Slow March","Slow March"],
  ["Colour March","Fast March","Fast March"]
]){
  const original={title,category,timing_map:[row(0),row(3143)]};
  assert.equal(profileFor(original),profile);
  assert.equal(loopFor(original).start,3143);
  const edited={...original,...cuePatch(original,[row(4205)],profile)};
  assert.equal(loopFor(edited).start,3143);
  assert.equal(edited.category,category);
  for(const method of ["From Beginning","Custom Repeat","Full Ending"]){
    const changed={...edited,...loopPatch(method,"1.125","15.625",45000)};
    assert.equal(loopFor(changed).mode,method);
    assert.deepEqual(changed.timing_map,edited.timing_map);
    assert.equal(loopFor(changed).start,method==="Custom Repeat"?1125:0);
  }
}
const legacy={title:"Engineer March Bergerak",category:"Fast March",
  repeat_start_ms:4429,repeat_end_ms:45997,
  timing_map:[{...row(4429),march:{first:4429,start:4429,end:45997,duration:45997,bpm:111.811}}]};
const fixed=resolveRecording(legacy);
assert.equal(fixed.timing_map[0].march.first,4205);
assert.equal(loopFor(fixed).start,0);
const reload=resolveRecording({...legacy,...cuePatch(fixed,fixed.timing_map,"Fast March")});
assert.equal(loopFor(reload).start,0);
assert.equal(loopFor(resolveRecording({...legacy,repeat_start_ms:2123})).start,2123);
assert.equal(timingStatus({title:"Triumphant Spirit",category:"Inspection Tunes"}),"Missing timing");
for(const [a,b] of [["","4"],["-1","3"],["1","0"],["1","50"],["bad",""]]){
  assert.throws(()=>loopPatch("Custom Repeat",a,b,45000));
}
console.log("Timing profile and repeat tests passed");
