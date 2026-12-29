import {useEffect,useRef,useState} from "react";
import {slowGrid,slowEnding,validSlowGrid} from "./slowTiming";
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
    const slow=slowGrid(track);
    const map=slow??fastMap(track);
    if(!map)return;
    const [duration,times]=map;
    let frame=0;
    function draw(){
      const pos=engine.getMainPositionMs();
      const i=times.findIndex(t=>t>pos);
      const last=times[i-1],next=times[i];
      const index=i<0?times.length-1:i-1;
      const count=times.length&&index>=0&&pos-times[index]<1600?
        (index%2?"RIGHT":"LEFT")+" · "+(index%4+1)+"/4":"";
      const label=!engine.isMainPlaying()||Math.abs(duration-engine.getMainDurationMs())>180?""
        :i===0?"Stand by":slow?count:i<0?(pos-times.at(-1)!<400?"LEFT":"")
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
  const slow=slowGrid(t);
  const expected=slow?.[0]??duration??integrated(t)?.duration;
  if(expected&&Math.abs(d-expected)>180)return "Recording length mismatch";
  const {start,end}=loopFor(t);
  if(start<0||start>=(end??d)||(end??d)>d+180)return "Check repeat points";
  if(profileFor(t)==="Slow March"){
    if(!slow||!validSlowGrid(slow,d))return "Check slow counts";
    if(!slowEnding(slow,0,d)?.length)return "Missing count 4 ending";
    if(!slow[1].some((v,i)=>i%4===3&&v>=start&&v<(end??d)))return "No count 4 in repeat";
  }
  if(profileFor(t)==="Fast March"&&(!steps?.length||!steps.every((v,i)=>v>=0&&v<d&&(!i||v>steps[i-1]))))return "Check LEFT timing";
  if(profileFor(t)==="Fast March"&&!t.timing_map?.length)return "Check ending map";
  return "";
}
export function Readiness({tracks,engine,close}:{tracks:(Track|undefined)[];engine:AudioEngine;close:()=>void}){
  const ref=useRef<HTMLDialogElement>(null);
  const [items]=useState(()=>Array.from(new Set(tracks)));
  const [report,setReport]=useState<string[]>([]);
  const [cues,setCues]=useState<string[]>();
  const [run,retry]=useState(0);
  const speaker=useRef<HTMLAudioElement>(null);
  const [sound,message]=useState("");
  const done=!!cues&&items.length>0&&report.length===items.length;
  const errors=(cues?.length??0)+report.filter(Boolean).length;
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
    <p>Checks audio loading, duration, repeat points and marching maps. Confirm the speaker output by ear.</p>
    <strong role="status">{!cues?"Checking drum cues…":cues.length?"Check "+cues.join(", "):"Drum cues decoded"} · {report.length}/{items.length} recordings checked</strong>
    <audio ref={speaker} preload="none" src="/cues/Single Beat.wav"/>
    <div className="check-tools"><button onClick={async()=>{
      const a=speaker.current!;
      a.volume=.25;
      a.currentTime=0;
      try{await a.play();message("Did you hear the beat?")}catch{message("Playback failed. Check your output.")}
    }}>Test speaker · 25%</button><span>{sound}</span></div>
    {done&&<p role="status">{errors?errors+" issues to review":"Ready for rehearsal"}</p>}
    {!items.length&&<p>Add tracks in Editor to check the parade.</p>}
    <ol>{items.map((t,i)=><li key={i}>{t?.title??"Unavailable entry"}
      <b>{report[i]??"Checking…"}</b>
      {t&&<small>{[timingSource(t),loopLabel(t),slowGrid(t)?"Ending · RIGHT on count 4":fastMap(t)?.[1]?.length?"First LEFT "+(fastMap(t)![1][0]/1000).toFixed(3)+" s":""].filter(Boolean).join(" · ")}</small>}</li>)}</ol>
    <button onClick={()=>retry(run+1)}>Check again</button>
  </dialog>
}
