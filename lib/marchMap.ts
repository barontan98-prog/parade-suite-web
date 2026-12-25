import type { Track, BeatRow } from "./types";
import {profileFor} from "./playbackSettings";
import {slowGrid} from "./slowTiming";
import data from "./leftSteps.json";

const maps = data as unknown as Record<string,[number,number[]]>;
const key = (s:string)=>s.toLowerCase().replace(/\.(mp3|wav|m4a)$/,"").replace(/[^a-z0-9]/g,"");
export function recording(track:Track) {
  return maps[key(track.source_name||"")] ?? maps[key(track.title)];
}
export const fastMarch=(t:Track)=>profileFor(t)==="Fast March";
export type Calibration={first:number;bpm:number;duration:number;start?:number;end?:number;measured?:number[];counts?:number[];version?:number};

export function measuredRows(profile:Calibration,track:Track):BeatRow[]{
  const steps=profile.measured!;
  // Bergerak has a twelve-count opening before its regular eight-count phrases.
  const pickup=recording(track)===maps.engineermarchbergerak ? 6 : 4;
  const rows:BeatRow[]=[];
  for(let i=0;i<steps.length;i+=i===0?pickup:4){
    const j=Math.min(steps.length-1,i+(i===0?pickup:4));
    const beat=j>i?(steps[j]-steps[i])/(2*(j-i)):(steps[i]-steps[i-1])/2;
    rows.push({start_ms:steps[i],full_ms:Math.round(beat),half_ms:Math.round(beat/2)});
  }
  rows[0].march=profile;
  return rows;
}

// Recover the measured clock for the drifting v1.4 Bergerak calibration in
// memory only. A deliberate v1.5 custom save always wins.
export function resolveRecording(t:Track):Track{
  const m=t.timing_map?.[0]?.march, map=recording(t);
  if(!fastMarch(t)||!m||m.version||map!==maps.engineermarchbergerak||
     Math.abs(map[0]-m.duration)>180||Math.abs(m.first-map[1][0])>300)return t;
  const first=map[1][0];
  // Only restore the accidental first-LEFT loop from the audited v1.4 record.
  // Preserve explicitly edited loop bounds and any later independent saves.
  const accidental=m.first===4429 && m.start===4429 && m.end===45997 &&
    t.repeat_start_ms===4429 && t.repeat_end_ms===45997 && !t.repeat_mode;
  const p={first,bpm:m.bpm,duration:m.duration,measured:map[1],version:151};
  return {...t,timing_map:measuredRows(p,t),...(accidental?{recoveredLoop:true,repeat_start_ms:0,repeat_end_ms:null}:{})};
}

export function timingStatus(t:Track){
  const profile=profileFor(t);
  if(profile==="Standard")return "Standard";
  if(slowGrid(t))return "Slow March";
  if(!t.timing_map?.length)return "Missing timing";
  if(t.timing_map[0].march)return profile;
  if(profile==="Fast March"&&recording(t))return "Fast March";
  return "Review timing";
}

function median(values:number[]){
  const a=values.sort((x,y)=>x-y), i=Math.floor(a.length/2);
  return (a[i]+a[a.length-1-i])/2;
}
// Robust linear fit using all pairs. A stray tap at either end used to
// change the tempo for the entire track.
export function fitTaps(taps:number[]){
  const slopes:number[]=[];
  taps.forEach((t,i)=>{for(let j=0;j<i;j++)slopes.push((t-taps[j])/(i-j))});
  const step=median(slopes);
  const first=Math.round(median(taps.map((t,i)=>t-i*step)));
  return {first,bpm:120000/step,unstable:taps.some((t,i)=>Math.abs(t-first-i*step)>120)};
}
