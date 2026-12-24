"use client";
import {useEffect,useRef,useState} from "react";
import type {Track, BeatRow} from "./types";

export type Calibration={first:number;bpm:number;duration:number;start:number;end:number};
export function makeMarch(p:Calibration){
  const {first,bpm,duration,start,end}=p;
  if(![first,bpm,duration,start,end].every(Number.isFinite)||duration<=0||duration>7200000||bpm<40||bpm>200||first<0||start<first||end>duration||end-start<240000/bpm)
    throw Error("Check the first LEFT, BPM (40–200) and loop. Allow at least four steps in the loop.");
  const interval=60000/bpm, rows:BeatRow[]=[];
  for(let i=0;first+i*interval<duration-35;i+=8)rows.push({start_ms:Math.round(first+i*interval),full_ms:Math.round(interval),half_ms:Math.round(interval/2)});
  rows[0].march=p;
  return rows;
}
export function marchSteps(p:Calibration):[number,number[]]{
  const left:number[]=[];
  if(p.bpm<40||p.bpm>200||p.duration>7200000||p.first<0||![p.bpm,p.first,p.duration].every(Number.isFinite))return [0,[]];
  for(let i=0;p.first+i*120000/p.bpm<p.duration-35;i++)left.push(Math.round(p.first+i*120000/p.bpm));
  return [p.duration,left];
}

export function MarchTiming({track,save,close}:{track:Track;save:(p:Calibration,rows:BeatRow[],category:string)=>Promise<void>;close:()=>void}){
 const old=track.timing_map?.[0]?.march;
 const player=useRef<HTMLAudioElement>(null),dialog=useRef<HTMLDialogElement>(null);
 const [first,F]=useState(old?String(old.first/1000):""),[bpm,B]=useState(old?String(old.bpm):"");
 const [start,S]=useState(old&&old.start!==old.first?String(old.start/1000):""),[end,E]=useState(old&&old.end!==old.duration?String(old.end/1000):"");
 const [duration,D]=useState(0),[time,T]=useState(0),[taps,A]=useState<number[]>([]),[msg,M]=useState(""),[busy,W]=useState(false);
 const [category,C]=useState(track.category==="Slow March"?"Slow March":"Fast March");
 useEffect(()=>{const d=dialog.current!;d.showModal();const id=setInterval(()=>T(player.current?.currentTime??0),35);return ()=>{clearInterval(id);d.close()}},[]);
 const ms=(s:string)=>Math.round(Number(s)*1000);
 const p={duration,first:ms(first),bpm:Number(bpm),start:ms(start||first),end:end?ms(end):duration};
 const phase=(time-Number(first))*Number(bpm)/60;
 function tap(){
   const a=player.current!;
   if(a.paused){M("Press Play first, then tap every LEFT step.");return}
   const t=Math.round(a.currentTime*1000),last=taps.at(-1);
   if(last!=null&&(t-last<580||t-last>3050)){M("Tap consecutive LEFT steps. Reset taps to start again.");return}
   const list=[...taps,t];A(list);M("");
   if(!taps.length){F(String(t/1000));B("");S("")}
   else B((120000*taps.length/(t-list[0])).toFixed(3));
 }
 function check(){
   if(!first.trim()||!bpm.trim()||!duration)throw Error("Load the audio and enter the first LEFT and tempo.");
   if(taps.length&&taps.length<8)throw Error("Tap at least 8 consecutive LEFT steps, or reset taps and enter values manually.");
   return makeMarch(p)
 }
 async function commit(){
   try{
    const rows=check();
    if(!window.confirm("Save this timing and category to the shared library? This replaces the selected track’s existing timing."))return;
    W(true);player.current?.pause();await save(p,rows,category);close();
   }catch(e){M(e instanceof Error?e.message:"Unable to save timing.");W(false)}
 }
 return <dialog ref={dialog} className="march-editor" onCancel={e=>{e.preventDefault();if(!busy)close()}}>
 <h2>Set Timing</h2><strong>{track.title}</strong>
 <p>Play from the beginning. Wait through the rolls, then tap every LEFT step at least 8 times. For a steady march, use the flashing LEFT to check the start and the end.</p>
 <audio ref={player} src={track.file_url} controls preload="metadata" onLoadedMetadata={e=>D(Math.round(e.currentTarget.duration*1000))} onError={()=>M("Cannot load this recording.")}/>
 <div className="tap"><button onClick={tap} className="primary">Tap LEFT · {taps.length}</button><button onClick={()=>{A([]);F("");B("");S("");E("");M("")}}>Reset taps</button>
 <b style={{opacity:first&&bpm&&phase>=0&&phase%2<.44?1:.25}}>● LEFT</b></div>
 <div className="timing-fields">
 <label>First LEFT (s)<input type="number" min="0" step=".001" value={first} onChange={e=>{F(e.target.value);A([])}}/></label>
 <label>Steps per minute<input type="number" step=".001" min="40" max="200" value={bpm} onChange={e=>{B(e.target.value);A([])}}/></label>
 <label>Repeat from (s)<input type="number" step=".001" placeholder="First LEFT" value={start} onChange={e=>S(e.target.value)}/></label>
 <label>Repeat until (s)<input type="number" step=".001" placeholder="Track end" value={end} onChange={e=>E(e.target.value)}/></label>
 </div>
 <select aria-label="March type" value={category} onChange={e=>C(e.target.value)}><option>Fast March</option><option>Slow March</option></select>
 <p>Each phrase starts every eight steps. For changing tempos, keep a measured timing map. Saving replaces the existing map.</p>
 {msg&&<p role="alert">{msg}</p>}
 <div className="tap"><button disabled={busy} onClick={close}>Cancel</button><button className="primary" disabled={busy} onClick={()=>void commit()}>Save timing</button></div>
 </dialog>
}
