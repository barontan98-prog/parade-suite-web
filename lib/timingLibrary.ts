import library from "./timingLibrary.json";
import {profileFor} from "./playbackSettings";
import {resolveRecording} from "./marchMap";
import type {Track} from "./types";

type Entry = { category:string; duration:number; repeat:number; phrases:number[][] };
const catalog:Record<string,Entry> = library;

export function libraryEntry(name:string) {
  const key=name.toLowerCase().replace(/\.(wav|mp3|m4a)$/,"").replace(/[^a-z0-9]/g,"");
  return Object.hasOwn(catalog,key)?catalog[key]:undefined;
}

export function integrated(track:Track) {
  const entry=libraryEntry(track.source_name || track.title);
  if(!entry || profileFor(track)==="Standard")return;
  const original=profileFor({...track,category:entry.category,timing_map:[]});
  return profileFor(track)===original?entry:undefined;
}

// Resolve only at the library boundary. Never overwrite saved calibration,
// explicit zero, custom end points or the original database row.
export function libraryTrack(raw:Track):Track {
  const track=resolveRecording(raw);
  const entry=integrated(track);
  if(!entry)return track;
  const rows=track.timing_map?.length ? track.timing_map :
    entry.phrases.map(([start_ms,half_ms,full_ms])=>({start_ms,half_ms,full_ms}));
  return {...track,timing_map:rows,has_timing_map:true,
    repeat_start_ms:track.repeat_start_ms??entry.repeat};
}

export function timingSource(t:Track) {
  if(t.timing_map?.[0]?.march && !t.recoveredLoop)return "Saved timing";
  if(integrated(t))return "Integrated";
  if(t.timing_map?.length)return t.has_lib?"Imported LIB":"Saved timing";
  return profileFor(t)==="Standard"?"":"Set timing";
}
