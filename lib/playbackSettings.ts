import type {Track,BeatRow} from "./types";
import {legacyRepeatStartFromBeatMap} from "./timing";

export type Profile="Fast March"|"Slow March"|"Standard";
export function profileFor(track:Track):Profile{
 const saved=track.timing_map?.[0]?.profile;
 if(saved==="Fast March"||saved==="Slow March")return saved;
 const category=track.category.toLowerCase().trim();
 if(["fast march","quick march"].includes(category))return "Fast March";
 if(["slow march","inspection tunes"].includes(category))return "Slow March";
 if(category==="drum solo"){
   const title=track.title.toLowerCase().replace(/[^a-z0-9]/g,"");
   if(["corpofdrumsolo","markersdrumsolo"].includes(title))return "Fast March";
   if(["slowmarch","slowmarch3mins"].includes(title))return "Slow March";
 }
 return "Standard";
}
export type Mode="From Beginning"|"Custom Repeat"|"Full Ending";
export type LoopPatch=Pick<Track,"repeat_start_ms"|"repeat_end_ms"|"repeat_mode">;
export function loopFor(track:Track){
 const derived=track.repeat_start_ms==null;
 const start=track.repeat_start_ms??legacyRepeatStartFromBeatMap(track.timing_map);
 const end=track.repeat_end_ms??null;
 const mode:Mode=track.repeat_mode?.toUpperCase()==="FULL_ENDING"?"Full Ending":
   start>0||end!=null?"Custom Repeat":"From Beginning";
 return {mode,start,end,derived};
}
export function loopLabel(track:Track){
 if(track.category==="Interlude Music")return "Interlude";
 const {mode,start,end}=loopFor(track);
 return mode==="Custom Repeat"?"Repeat "+(start/1000).toFixed(3)+"s"+(end==null?"":" – "+(end/1000).toFixed(3)+"s"):mode;
}
export function loopPatch(mode:Mode,start:string,end:string,duration:number):LoopPatch{
 if(!Number.isFinite(duration)||duration<=0)throw Error("Wait for the recording to load.");
 const custom=mode==="Custom Repeat";
 const from=custom?Math.round(Number(start)*1000):0;
 const until=custom&&end.trim()?Math.round(Number(end)*1000):null;
 if(custom&&(!start.trim()||!Number.isFinite(from)||from<0||!Number.isFinite(until??duration)||
    (until??duration)>duration||(until??duration)-from<1500))
    throw Error("Choose a start of zero or later and an end inside the recording. Allow 1.5 seconds for the transition.");
 return {repeat_start_ms:from,repeat_end_ms:until,repeat_mode:mode==="Full Ending"?"FULL_ENDING":null};
}
export function cuePatch(track:Track,rows:BeatRow[],profile:Profile){
 if(!rows.length)throw Error("Set the cue timing before saving.");
 const timing_map=rows.slice();
 timing_map[0]={...rows[0],profile};
 // Freeze any implicit restart before replacing the beat rows it came from.
 const pin=track.recoveredLoop?{repeat_start_ms:0,repeat_end_ms:null}:
   track.repeat_start_ms==null?{repeat_start_ms:loopFor(track).start}:{};
 return {...pin,timing_map,has_timing_map:true};
}
