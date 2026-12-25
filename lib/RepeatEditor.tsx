"use client";
import {useEffect,useRef,useState} from "react";
import type {Track} from "./types";
import {AudioEngine} from "./audio";
import {loopFor,loopPatch,type Mode,type LoopPatch} from "./playbackSettings";

export function RepeatEditor({track,duration,save,close,busy,setBusy}:{
 track:Track;duration:number;save:(patch:LoopPatch)=>Promise<void>;close:()=>void;
 busy:boolean;setBusy:(v:boolean)=>void;
}){
 const loop=loopFor(track);
 const [mode,setMode]=useState<Mode>(loop.mode);
 const [start,S]=useState(String(loop.start/1000)),[end,E]=useState(loop.end==null?"":String(loop.end/1000));
 const [message,M]=useState(""),[playing,P]=useState(false);
 const engine=useRef<AudioEngine|null>(null),timer=useRef<number|undefined>(undefined);
 function cancel(){
   window.clearTimeout(timer.current);
   engine.current?.hardStopMain();engine.current=null;
 }
 useEffect(()=>()=>cancel(),[]);
 function stop(){cancel();P(false)}
 async function preview(){
   if(playing){stop();return}
   M("");
   let audio:AudioEngine|undefined;
   try{
     const patch=loopPatch(mode,start,end,duration);
     const boundary=patch.repeat_end_ms??duration;
     const lead=Math.min(3000,boundary);
     audio=new AudioEngine();engine.current=audio;P(true);
     audio.setMusicVolume(.65);
     await audio.playMain(track.file_url,{action:"Repeat",repeatStartMs:patch.repeat_start_ms??0,
       repeatEndMs:patch.repeat_end_ms,repeatMode:patch.repeat_mode,beatMap:track.timing_map},boundary-lead);
     if(engine.current!==audio)return;
     timer.current=window.setTimeout(stop,lead+2500);
   }catch(e){
     if(audio&&engine.current!==audio)return;
     stop();M(e instanceof Error?e.message:"Could not preview this repeat.");
   }
 }
 async function commit(){
   stop();M("");
   try{
    const patch=loopPatch(mode,start,end,duration);
    if(!window.confirm("Save the repeat settings for this track in the shared library? Cue timing and category will stay unchanged."))return;
    setBusy(true);await save(patch);close();
   }catch(e){setBusy(false);M(e instanceof Error?e.message:"Repeat settings could not be saved.")}
 }
 return <>
  <p>Only applies when the parade sequence action is Repeat. The first play always starts at 0:00.</p>
  <label>Repeat method
   <select disabled={busy||playing} value={mode} onChange={e=>{setMode(e.target.value as Mode);M("")}}>
    <option>From Beginning</option><option>Custom Repeat</option><option>Full Ending</option>
   </select>
  </label>
  {mode==="Custom Repeat"?<>
    <div className="timing-fields">
      <label>Repeat start (s)<input disabled={busy||playing} type="number" step=".001" min="0" value={start} onChange={e=>S(e.target.value)}/></label>
      <label>Repeat end (s)<input disabled={busy||playing} type="number" step=".001" min="0" placeholder="Track end" value={end} onChange={e=>E(e.target.value)}/></label>
    </div>
    {loop.derived&&loop.start>0&&<p>Original restart from the beat map · {(loop.start/1000).toFixed(3)} s</p>}
    <p>Leave the end blank to play to the end of the recording.</p>
  </>:<p>{mode==="Full Ending"?"Play the complete ending, then restart from zero without overlapping.":"Blend the end into the beginning of the recording."}</p>}
  <p>{duration?"Recording length · "+(duration/1000).toFixed(3)+" s":"Loading audio…"}</p>
  <button onClick={preview} disabled={busy||!duration}>{playing?"Stop preview":"Preview Repeat"}</button>
  {message&&<p role="alert">{message}</p>}
  <div className="tap"><button disabled={busy} onClick={close}>Cancel</button>
    <button className="primary" disabled={busy||!duration} onClick={commit}>Save repeat</button></div>
 </>
}
