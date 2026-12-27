import {useEffect,useRef,useState} from "react";
import type {Track} from "./types";
import type {AudioEngine} from "./audio";
import {profileFor,loopFor,loopLabel} from "./playbackSettings";
import {timingSource,integrated} from "./timingLibrary";
import {recording} from "./marchMap";
import {marchSteps} from "./MarchTiming";

export function fastMap(t?:Track|null){
  if(!t||profileFor(t)!=="Fast March")return;
  const p=t.timing_map?.[0]?.march;
  return p?marchSteps(p):recording(t);
}

// Read the playing element on each frame. Never schedule audio from this display.
export function Steps({track,engine}:{track:Track;engine:AudioEngine}){
  const el=useRef<HTMLSpanElement>(null);
  useEffect(()=>{
    const map=fastMap(track);
    if(!map)return;
    const [duration,times]=map;
    let frame=0;
    function draw(){
      const pos=engine.getMainPositionMs();
      const i=times.findIndex(t=>t>pos);
      const last=times[i-1],next=times[i];
      const label=!engine.isMainPlaying()||Math.abs(duration-engine.getMainDurationMs())>180?""
        :i===0?"Stand by":i<0?(pos-times.at(-1)!<400?"LEFT":"")
        :next-last>1800?"":pos<(last+next)/2?"LEFT":"RIGHT";
      if(el.current&&el.current.textContent!==label)el.current.textContent=label;
      frame=requestAnimationFrame(draw);
    }
    draw();
    return ()=>cancelAnimationFrame(frame);
  },[engine,track]);
  return <span className="foot" ref={el}/>;
}

function probe(url:string,signal:AbortSignal){
  return new Promise<number>(resolve=>{
    if(!url||signal.aborted)return resolve(0);
    const a=new Audio();
    const abort=()=>done(0);
    const timer=setTimeout(abort,12000);
    function done(ms:number){
      clearTimeout(timer);
      signal.removeEventListener("abort",abort);
      a.onloadeddata=a.onerror=null;
      a.removeAttribute("src");a.load();
      resolve(ms);
    }
    signal.addEventListener("abort",abort);
    a.preload="auto";
    a.onloadeddata=()=>done(Number.isFinite(a.duration)?Math.round(a.duration*1000):0);
    a.onerror=abort;
    a.src=url;
  });
}
function result(t:Track|undefined,d:number){
  if(!t)return "Missing track or empty playlist";
  if(!d)return "Audio unavailable";
  const [duration,steps]=fastMap(t)??[];
  const expected=duration??integrated(t)?.duration;
  if(expected&&Math.abs(d-expected)>180)return "Recording length mismatch";
  const {start,end}=loopFor(t);
  if(start<0||start>=(end??d)||(end??d)>d+180)return "Check repeat points";
  if(profileFor(t)==="Fast March"&&!steps?.length)return "Missing LEFT timing";
  return "";
}
export function Readiness({tracks,engine,close}:{tracks:(Track|undefined)[];engine:AudioEngine;close:()=>void}){
  const ref=useRef<HTMLDialogElement>(null);
  const [items]=useState(()=>Array.from(new Set(tracks)));
  const [report,setReport]=useState<string[]>([]);
  const [cues,setCues]=useState<string[]>();
  const [run,retry]=useState(0);
  useEffect(()=>{
    const el=ref.current!;
    el.showModal();
    return ()=>el.close();
  },[]);
  useEffect(()=>{
    const controller=new AbortController(),signal=controller.signal;
    setReport([]);setCues(undefined);
    engine.checkCues().then(errors=>{if(!signal.aborted)setCues(errors)});
    void (async()=>{
      for(const t of items){
        const issue=result(t,await probe(t?.file_url??"",signal));
        if(signal.aborted)return;
        setReport(prev=>[...prev,issue]);
      }
    })();
    return ()=>controller.abort();
  },[items,engine,run]);
  return <dialog className="suite-about checks" ref={ref} onCancel={close} aria-label="Audio check">
    <button className="guide-close" onClick={close} aria-label="Close audio check">×</button>
    <h2>Audio check</h2>
    <p>Checks the start of each recording, duration, repeat points and fast LEFT maps. Use rehearsal to hear your speakers. Slow cue timing is excluded.</p>
    <strong role="status">{!cues?"Checking drum cues…":cues.length?"Check "+cues.join(", "):"Drum cues decoded"} · {report.length}/{items.length} recordings checked</strong>
    {!items.length&&<p>Add tracks in Editor to check the parade.</p>}
    <ol>{items.map((t,i)=><li key={i}>{t?.title??"Unavailable entry"}
      <b>{report[i]??"Checking…"}</b>
      {t&&<small>{[timingSource(t),loopLabel(t),fastMap(t)?.[1]?.length?"First LEFT "+(fastMap(t)![1][0]/1000).toFixed(3)+" s":""].filter(Boolean).join(" · ")}</small>}</li>)}</ol>
    <button onClick={()=>retry(run+1)}>Check again</button>
  </dialog>
}
