import data from "./slowMaps.json";
import type { Track } from "./types";
import {profileFor} from "./playbackSettings";
import type {RepeatConfig} from "./audio";

export type SlowGrid=[number,number[]];
const maps=data as unknown as Record<string,SlowGrid>;
export function slowRecording(track:Track):SlowGrid|undefined{
  const key=(track.source_name||track.title).toLowerCase().replace(/\.(wav|mp3|m4a)$/,"").replace(/[^a-z0-9]/g,"");
  return Object.hasOwn(maps,key)?maps[key]:undefined;
}
export function slowGrid(track:Track):SlowGrid|undefined{
  if(profileFor(track)!=="Slow March")return;
  const p=track.timing_map?.[0]?.march;
  if(!p)return slowRecording(track);
  if(p.counts)return [p.duration,p.counts];
  if(p.measured||!Number.isFinite(p.bpm)||p.bpm<40||p.bpm>200||
     !Number.isFinite(p.duration)||p.duration>7200000||!Number.isFinite(p.first)||p.first<0)return;
  const times:number[]=[];
  for(let i=0;p.first+i*60000/p.bpm<p.duration-35;i++)times.push(Math.round(p.first+i*60000/p.bpm));
  return [p.duration,times];
}

export function slowTargets(grid:SlowGrid,position:number,duration:number,count:number,loop?:RepeatConfig|null){
  if(!duration||Math.abs(grid[0]-duration)>180)return null;
  const end=loop?.repeatEndMs??duration;
  const left=grid[1].filter((t,i)=>i%2===0&&t<end);
  const times=left.filter(t=>t>=position+35).slice(0,count);
  if(times.length===count)return times;
  if(!loop)return [];
  const next=left.filter(t=>t>=loop.repeatStartMs).map(t=>end+t-loop.repeatStartMs).filter(t=>t>=position+35);
  if(times.length&&next.length){
    const cadence=left.at(-1)!-left.at(-2)!;
    if(!Number.isFinite(cadence)||Math.abs(next[0]-times[0]-cadence)>250)times.length=0;
  }
  const result=times.concat(next).slice(0,count);
  return result.length===count?result:[];
}

// Begin at a four-count phrase. In the last phrase, prefer a remaining LEFT.
// Continue the last local tempo if the recording ends during the cue.
export function slowEnding(grid:SlowGrid,position:number,duration:number){
  if(!duration||Math.abs(grid[0]-duration)>180)return null;
  const times=grid[1];
  let i=times.findIndex((t,j)=>j%4===0&&t>=position+500);
  if(i<0)i=times.findIndex((t,j)=>j%2===0&&t>=position+250);
  if(i<0||times.length<2)return [];
  const result=times.slice(i,i+5);
  const delta=times.at(-1)!-times.at(-2)!;
  while(result.length<5)result.push(result.at(-1)!+delta);
  return result;
}
