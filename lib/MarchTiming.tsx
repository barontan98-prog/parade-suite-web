"use client";
import {useEffect,useRef,useState} from "react";
import type {Track, BeatRow} from "./types";

import {slowRecording} from "./slowTiming";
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

export function MarchTiming({track,save,close}:{track:Track;save:(patch:LoopPatch|ReturnType<typeof cuePatch>)=>Promise<void>;close:()=>void}){
 const old=track.timing_map?.[0]?.march;
 const slow=profileFor(track)==="Slow March"?slowRecording(track):undefined;
 const ref=slow?[slow[0],slow[1].filter((_,i)=>i%2===0)] as [number,number[]]:recording(track);
 const [manual,setManual]=useState(!ref||(!slow&&!fastMarch(track))||!!(old&&!old.measured));
 const player=useRef<HTMLAudioElement>(null),dialog=useRef<HTMLDialogElement>(null);
 const [first,F]=useState(old?String(old.first/1000):""),[bpm,B]=useState(old?String(old.bpm):"");
 const [repeat,R]=useState(false);
 const [profile,C]=useState<Profile>(profileFor(track));
 const [editing,edit]=useState(!track.timing_map?.length||!!old||!!ref);
 const [duration,D]=useState(0),[time,T]=useState(0),[taps,A]=useState<number[]>([]),[msg,M]=useState(""),[busy,W]=useState(false);

 useEffect(()=>{const d=dialog.current!;d.showModal();const id=setInterval(()=>T(player.current?.currentTime??0),35);return ()=>{clearInterval(id);d.close()}},[]);
 const ms=(s:string)=>Math.round(Number(s)*1000);
 const measured=!manual&&ref&&Math.abs(duration-ref[0])<=180?ref[1]:null;
 const p:Calibration={version:151,duration,first:ms(first),bpm:Number(bpm)};
 function shift(delta:number){
   F(String(Math.max(0,ms(first)+delta)/1000));A([]);M("");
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
      const restored={version:151,duration,first:measured[0],bpm:old.bpm,measured};
      rows=measuredRows(restored,track);
    }else if(!measured&&editing){
      rows=check();
    }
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
   <select disabled={busy} value={profile} onChange={e=>C(e.target.value as Profile)}>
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
 <div className="timing-fields">
 <label>First LEFT (s)<input type="number" min="0" step=".001" value={first} onChange={e=>{F(e.target.value);A([])}}/></label>
 <label>Steps per minute<input type="number" step=".001" min="40" max="200" value={bpm} onChange={e=>{B(e.target.value);A([])}}/></label>
 </div>
 <div className="tap">
   <button disabled={!first||taps.length>0&&(taps.length<8||fitTaps(taps).unstable)} onClick={()=>shift(-25)}>25 ms earlier</button>
   <button disabled={!first||taps.length>0&&(taps.length<8||fitTaps(taps).unstable)} onClick={()=>shift(25)}>25 ms later</button>
 </div>
 <p>If LEFT flashes late, move it earlier. Recheck near the end before saving.</p>
 <p>Each phrase starts every eight steps. For changing tempos, keep a measured timing map. Saving replaces the existing map.</p></>}</>}
 {msg&&<p role="alert">{msg}</p>}
 <div className="tap"><button disabled={busy} onClick={close}>Cancel</button><button className="primary" disabled={busy||!duration||profile==="Standard"} onClick={()=>void commit()}>{measured&&old&&!old.measured?"Restore measured timing":"Save timing"}</button></div></>}
 </dialog>
}
