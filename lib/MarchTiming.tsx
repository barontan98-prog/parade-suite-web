"use client";
import {useEffect,useRef,useState} from "react";
import type {Track, BeatRow} from "./types";

import {estimateTempo} from "./estimateTempo";
import {AudioEngine} from "./audio";
import {leftSteps} from "./leftSteps";
import {endingGrid,endingOffsets,preRoll} from "./cueTiming";
import {slowGrid,slowEnding,slowPattern,slowTargets,slowRecording} from "./slowTiming";
import {RepeatEditor} from "./RepeatEditor";
import {cuePatch,profileFor,type Profile,type LoopPatch} from "./playbackSettings";
import {type Calibration, recording, fitTaps, measuredRows, fastMarch} from "./marchMap";
export type {Calibration} from "./marchMap";
export function makeMarch(p:Calibration){
  const {first,bpm,duration}=p;
  if(![first,bpm,duration].every(Number.isFinite)||duration<=0||duration>7200000||bpm<40||bpm>200||first<0||duration-first<240000/bpm)
    throw Error("Check the first LEFT and BPM (40–200). Allow at least four steps in the recording.");
  const interval=60000/bpm, rows:BeatRow[]=[];
  for(let i=0;first+i*interval<duration-35;i+=8)rows.push({start_ms:Math.round(first+i*interval),full_ms:Math.round(interval),half_ms:Math.round(interval/2)});
  rows[0].march=p;
  return rows;
}
export function marchSteps(p:Calibration):[number,number[]]{
  if(p.measured)return [p.duration,p.measured];
  const left:number[]=[];
  if(p.bpm<40||p.bpm>200||p.duration>7200000||p.first<0||![p.bpm,p.first,p.duration].every(Number.isFinite))return [0,[]];
  for(let i=0;p.first+i*120000/p.bpm<p.duration-35;i++)left.push(Math.round(p.first+i*120000/p.bpm));
  return [p.duration,left];
}

export function MarchTiming({track,save,close,verified,verify}:{verified:boolean;verify:()=>void;track:Track;save:(patch:LoopPatch|ReturnType<typeof cuePatch>)=>Promise<void>;close:()=>void}){
 const old=track.timing_map?.[0]?.march;
 const [profile,C]=useState<Profile>(profileFor(track));
 const slow=profile==="Slow March"?slowRecording(track):undefined;
 const ref=profile==="Slow March"&&!slow?undefined:slow?[slow[0],slow[1].filter((_,i)=>i%2===0)] as [number,number[]]:recording(track);
 const [manual,setManual]=useState(!ref||(!slow&&!fastMarch(track))||!!(old&&!old.measured));
 const player=useRef<HTMLAudioElement>(null),dialog=useRef<HTMLDialogElement>(null);
 const [first,F]=useState(old?String(old.first/1000):""),[bpm,B]=useState(old?String(old.bpm):"");
 const [repeat,R]=useState(false);
 const [editing,edit]=useState(!track.timing_map?.length||!!old||!!ref);
 const [duration,D]=useState(0),[time,T]=useState(0),[taps,A]=useState<number[]>([]),[msg,M]=useState(""),[busy,W]=useState(false);

 useEffect(()=>{const d=dialog.current!;d.showModal();const id=setInterval(()=>T(player.current?.currentTime??0),35);return ()=>{clearInterval(id);d.close()}},[]);
 const ms=(s:string)=>Math.round(Number(s)*1000);
 const measured=!manual&&ref&&Math.abs(duration-ref[0])<=180?ref[1]:null;
 const p:Calibration={version:151,duration,first:ms(first),bpm:Number(bpm)};
 function shift(delta:number){
   F(String(Math.max(0,ms(first)+delta)/1000));A([]);M("");
 }
 const testEngine=useRef<AudioEngine|null>(null);
 const revision=useRef(0);
 function stopTest(){
   revision.current++;
   testEngine.current?.cancelEndingCue();
 }
 useEffect(()=>{
   const a=player.current!;
   a.addEventListener("pause",stopTest);
   a.addEventListener("seeking",stopTest);
   return ()=>{
     a.removeEventListener("pause",stopTest);
     a.removeEventListener("seeking",stopTest);
     stopTest();
     testEngine.current?.disposePreview();
     testEngine.current=null;
   };
 },[]);
 useEffect(()=>{stopTest()},[first,bpm,profile,manual]);
 function jump(fraction:number){
   stopTest();
   const a=player.current!;
   a.currentTime=Math.max(0,fraction===1?a.duration-15:a.duration*fraction);
   M("Press Play, then select a cue.");
 }
 async function preview(kind:string){
   const a=player.current!;
   if(a.paused){M("Press Play in the recording first.");return}
   stopTest();
   const id=revision.current;
   try{
     const engine=testEngine.current??=new AudioEngine();
     const draft=measured?track:{...track,timing_map:cuePatch(track,check(),profile).timing_map};
     await engine.prepareCueAudio();
     if(revision.current!==id||a.paused)return;
     const pos=a.currentTime*1000;
     const pair=kind==="2x Double Beat",ending=kind==="Ending";
     const grid=profile==="Slow March"?(measured?slow:slowGrid(draft)):undefined;
     const map:[number,number[]]=measured?[duration,measured]:marchSteps(p);
     if(ending&&profile==="Fast March"){
       const rows=endingGrid(draft.timing_map??[],map[1],track.title);
       const row=rows.find(r=>r.start_ms>=pos+500);
       if(!row)throw Error("No full phrase left. Move earlier.");
       const buffer=engine.prepareFittedEnding(row.full_ms,endingOffsets(map[1],row.start_ms,row.full_ms));
       if(!buffer)throw Error("Ending audio unavailable.");
       void engine.playFittedEnding(buffer,row.start_ms-pos-preRoll,1);
       M("Fast ending preview · use Manager to test special endings.");
       return;
     }
     const targets=grid?(ending?slowEnding(grid,pos,duration):slowTargets(grid,pos,duration,pair?2:1)):
       leftSteps(track.title,track.source_name??"",pos,duration,pair?2:1,null,map);
     if(!targets?.length)throw Error("No eligible count ahead. Move earlier.");
     const cues=ending?slowPattern(targets):targets.map((t,i)=>({
       filename:kind+".wav"+(pair?"#"+(i+1):""),offsetMs:t-targets[0]
     }));
     const ok=await engine.scheduleWindowsTimedCueSequence(cues,targets[0]-pos-5,1);
     if(id===revision.current)M(ok?kind+" · "+(targets[0]/1000).toFixed(3)+" s":"Audio unavailable. Try Audio check.");
   }catch(e){M(e instanceof Error?e.message:"Cannot preview cue.")}
 }
 const [estimate,suggest]=useState<number>();
 const [analysing,analyse]=useState(false);
 useEffect(()=>{suggest(undefined)},[profile]);
 async function detect(){
   analyse(true);
   try{
     if(duration>600000)throw Error();
     const res=await fetch(track.file_url);
     if(!res.ok)throw Error();
     const buffer=await new OfflineAudioContext(1,1,8000).decodeAudioData(await res.arrayBuffer());
     const value=estimateTempo(buffer.getChannelData(0),buffer.sampleRate,profile==="Slow March");
     suggest(value);
     M(value?"Check this estimate by ear. Set the first LEFT separately.":"No steady tempo detected. Tap LEFT instead.");
   }catch{M("Unable to analyse this recording. Use Tap LEFT.")}
   finally{analyse(false)}
 }
 const phase=(time-Number(first))*Number(bpm)/60;
 function tap(stamp?:number){
   const a=player.current!;
   if(a.paused){M("Press Play first, then tap every LEFT step.");return}
   const age=stamp===undefined?0:performance.now()-stamp;
   const t=Math.max(0,Math.round(a.currentTime*1000-(age>=0&&age<200?age:0))),last=taps.at(-1);
   if(last!=null&&(t-last<580||t-last>3050)){M("Tap consecutive LEFT steps. Reset taps to start again.");return}
   const list=[...taps,t];A(list);M("");
   if(!taps.length){F(String(t/1000));B("")}
   else {
     const fit=fitTaps(list);
     F(String(Math.max(0,fit.first)/1000));B(fit.bpm.toFixed(3));
     if(list.length>=8&&fit.unstable)M("Taps vary by over 120 ms. Reset and try again or switch to recording timing.");
   }
 }
 function check(){
   if(!first.trim()||!bpm.trim()||!duration)throw Error("Load the audio and enter the first LEFT and tempo.");
   if(taps.length&&taps.length<8)throw Error("Tap at least 8 consecutive LEFT steps, or reset taps and enter values manually.");
   if(taps.length>=8&&fitTaps(taps).unstable)throw Error("Uneven taps. Reset or enter the tempo manually.");
   return makeMarch(p)
 }
 async function commit(){
   try{
    let rows=track.timing_map??[];
    if(measured&&slow&&profile==="Slow March"){
      const counts=slow[1];
      const bpm=60000*(counts.length-1)/(counts.at(-1)!-counts[0]);
      rows=measuredRows({version:153,duration,first:counts[0],bpm,measured,counts},track);
    }else if(measured&&old&&!old.measured){
      const restored={version:151,duration,first:measured[0],bpm:120000*(measured.length-1)/(measured.at(-1)!-measured[0]),measured};
      rows=measuredRows(restored,track);
    }else if(!measured&&editing){
      rows=check();
    }
    if(profile==="Slow March"&&editing&&!measured&&!slowGrid({...track,timing_map:cuePatch(track,rows,profile).timing_map})?.[1]?.[3])throw Error("Allow at least four counts in this recording.");
    if(profile==="Standard")throw Error("Choose a Fast March or Slow March profile for marching cues.");
    if(!window.confirm(track.recoveredLoop?"Save the corrected cue timing and restore the original repeat from 0:00 in the shared library?":"Save this cue profile and timing in the shared library? The repeat point and music category will stay unchanged."))return;
    W(true);player.current?.pause();await save(cuePatch(track,rows,profile));close();
   }catch(e){M(e instanceof Error?e.message:"Unable to save timing.");W(false)}
 }
 return <dialog ref={dialog} className="march-editor" onCancel={e=>{e.preventDefault();if(!busy)close()}}>
 <h2>Set Timing</h2><strong>{track.title}</strong>
 <p>{track.category}{track.category!==profileFor(track)?" · "+profileFor(track)+" profile":""}</p>
 {track.recoveredLoop&&<p>The original repeat from 0:00 has been restored for this recording. Saving will keep it unless you choose another repeat point.</p>}
 <div className="timing-tabs">
   <button disabled={busy} aria-pressed={!repeat} onClick={()=>R(false)}>Cue timing</button>
   <button disabled={busy} aria-pressed={repeat} onClick={()=>{player.current?.pause();R(true)}}>Repeat</button>
 </div>
 <audio ref={player} src={track.file_url} controls hidden={repeat} preload="metadata" onLoadedMetadata={e=>D(Math.round(e.currentTarget.duration*1000))} onError={()=>M("Cannot load this recording.")}/>
 {repeat?<RepeatEditor track={track} duration={duration} save={save} close={close} busy={busy} setBusy={W}/>:<>
 <label>Timing profile
   <select disabled={busy||analysing} value={profile} onChange={e=>{C(e.target.value as Profile);setManual(true);edit(true);A([]);M("")}}>
     {profileFor(track)==="Standard"&&<option>Standard</option>}
     <option>Fast March</option><option>Slow March</option>
   </select>
 </label>
 {profile==="Standard"?<p>Standard playback. Select a marching profile only if you need synchronised cues.</p>:!editing?
 <div><p>{track.timing_map?.length} stored markers · preserved for review. You can save the profile without changing these markers.</p>
 <button onClick={()=>edit(true)}>Replace cue timing</button></div>:<>
 {measured?<p className="measured">{slow?"Slow March · "+slow[1].length+" counts":"Measured LEFT · "+measured.length+" steps"}<br/>First LEFT at {(measured[0]/1000).toFixed(3)} s. Timing follows the recording as the tempo changes.{slow&&" Check the first LEFT by ear before parade use."}</p>:<p>Play from the beginning. Wait through the rolls, then tap every LEFT step at least 8 times. For a steady march, use the flashing LEFT to check the start and the end. Use a measured map for changing tempos.</p>}
 {measured?<div className="tap">
   <button onClick={()=>setManual(true)}>Use manual timing</button>
   <b style={{opacity:measured.some(t=>time>=t&&time<t+180)?1:.25}}>● LEFT</b>
 </div>:<>
 {ref&&duration>0&&(slow||fastMarch(track))&&(Math.abs(duration-ref[0])<=180?
   <button onClick={()=>{setManual(false);M("")}}>Use recording timing</button>:<p>Recording duration differs. Check timing manually.</p>)}
 <div className="tap"><button onPointerDown={e=>{if(e.isPrimary&&e.button===0)tap(e.timeStamp)}} onClick={e=>{if(e.detail===0)tap()}} className="primary">Tap LEFT · {taps.length}</button><button onClick={()=>{A([]);F("");B("");M("")}}>Reset taps</button>
 <b style={{opacity:first&&bpm&&phase>=0&&phase%2<.44?1:.25}}>● LEFT</b></div>
 <div className="tap"><button disabled={analysing||!duration} onClick={detect}>{analysing?"Listening…":"Estimate tempo"}</button>
 {estimate&&<button onClick={()=>{A([]);B(estimate.toFixed(2))}}>Use {estimate.toFixed(2)} steps/min</button>}</div>
 <div className="timing-fields">
 <label>First LEFT (s)<input type="number" min="0" step=".001" value={first} onChange={e=>{F(e.target.value);A([])}}/></label>
 <label>Steps per minute<input type="number" step=".001" min="40" max="200" value={bpm} onChange={e=>{B(e.target.value);A([])}}/></label>
 </div>
 <div className="tap">
   <button disabled={!first||taps.length>0&&(taps.length<8||fitTaps(taps).unstable)} onClick={()=>shift(-25)}>25 ms earlier</button>
   <button disabled={!first||taps.length>0&&(taps.length<8||fitTaps(taps).unstable)} onClick={()=>shift(25)}>25 ms later</button>
 </div>
 <p>If LEFT flashes late, move it earlier. Recheck near the end before saving.</p>
 <p>{profile==="Slow March"?"Start on LEFT. Endings start on RIGHT at counts 4, 8, 12 and so on.":"Each phrase starts every eight steps."} For changing tempos, keep a measured timing map. Saving replaces the existing map.</p></>}</>}
 {profile!=="Standard"&&editing&&<section className="cue-lab">
   <strong>Test timing</strong>
   {measured&&<small> · {Math.round(120000*(measured.length-1)/(measured.at(-1)!-measured[0]))} steps/min on average</small>}
   <div>{["Start","Middle","Last 15 s"].map((name,i)=><button key={name} disabled={!duration} onClick={()=>jump(i/2)}>{name}</button>)}</div>
   <div>{["Single Beat","Double Beat","2x Double Beat","Ending"].map(k=><button key={k} onClick={()=>void preview(k)}>{k}</button>)}</div>
   <small>Play the recording, then try a cue. Ending previews the drum pattern for both Next and End. Use Manager for the transition.</small>
   {duration>0&&profile===profileFor(track)&&track.has_timing_map&&
    (measured?(!old||old.measured===measured||old.counts===slow?.[1]&&!!old.counts):old&&!old.measured&&old.first===p.first&&old.bpm===p.bpm&&Math.abs(old.duration-duration)<=180)&&
    <button onClick={verify}>{verified?"Remove verification":"Mark verified on this device"}</button>}
 </section>}
 {msg&&<p role="alert">{msg}</p>}
 <div className="tap"><button disabled={busy} onClick={close}>Cancel</button><button className="primary" disabled={busy||!duration||profile==="Standard"} onClick={()=>void commit()}>{measured&&old&&!old.measured?"Restore measured timing":"Save timing"}</button></div></>}
 </dialog>
}
