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
  if(Array.isArray(p.counts))return [p.duration,p.counts];
  if(p.measured||!Number.isFinite(p.bpm)||p.bpm<40||p.bpm>200||
     !Number.isFinite(p.duration)||p.duration>7200000||!Number.isFinite(p.first)||p.first<0)return;
  const times:number[]=[];
  for(let i=0;p.first+i*60000/p.bpm<p.duration-35;i++)times.push(Math.round(p.first+i*60000/p.bpm));
  return [p.duration,times];
}

// Count one is the first LEFT. Keep indices relative to the full recording
// even after a seek or a repeat. Allow the audio clock 35 ms to schedule.
export function validSlowGrid([expected,times]:SlowGrid,duration:number){
  return Number.isFinite(duration)&&duration>0&&Math.abs(expected-duration)<=180&&
    times.length>=4&&times.every((t,i)=>Number.isFinite(t)&&t>=0&&t<expected&&(!i||t>times[i-1]));
}
export function slowTargets(grid:SlowGrid,position:number,duration:number,count:number,loop?:RepeatConfig|null){
  if(!validSlowGrid(grid,duration))return null;
  const times=grid[1],end=Math.min(duration,loop?.repeatEndMs??duration);
  function find(from:number,offset:number){
    const i=times.findIndex((t,i)=>t>=from&&offset+t>=position+35&&t<end&&
      (count===1||(i%2===0&&times[i+1]<end)));
    return i<0?[]:times.slice(i,i+count).map(t=>t+offset);
  }
  const result=find(0,0);
  // Never split a pair over an outro, a roll or an arbitrary loop cut.
  if(result.length||!loop)return result;
  return find(loop.repeatStartMs,end-loop.repeatStartMs);
}

export function slowEnding(grid:SlowGrid,position:number,duration:number){
  if(!validSlowGrid(grid,duration))return null;
  const times=grid[1];
  const i=times.findIndex((t,j)=>j%4===3&&t>=position+35&&t<duration);
  if(i<0)return [];
  const result=times.slice(i,i+5);
  // Only extend an ending that already started on an actual fourth count.
  const delta=times.at(-1)!-times.at(-2)!;
  while(result.length<5)result.push(result.at(-1)!+delta);
  return result;
}

export function slowPattern(times:number[]){
  return times.map((t,i)=>({filename:i<2?"Double Beat.wav":"Single Beat.wav",offsetMs:t-times[0]}));
}
