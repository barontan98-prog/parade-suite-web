import {useEffect,useLayoutEffect,useRef,useState,type ReactNode} from "react";
import {libraryTrack} from "./timingLibrary";
import {cleanMix,placeholder} from "./Interlude";
import type {SequenceItem,Track} from "./types";

export const version="v1.5.9";
const track=(id:string,title:string,category:string):Track=>libraryTrack({
  id,title,category,file_url:"",source_name:title+".wav",has_timing_map:false,
});
export const examples=[
  track("guard","Guard of Honour March","Fast March"),
  track("advance","Advance in Review Order","Others"),
  track("viva","Interlude - Viva La Vida","Interlude Music"),
  track("sky","Interlude - A Sky Full of Stars","Interlude Music"),
  track("golden","Interlude - Golden Hour","Interlude Music")
];
export const sampleMix=cleanMix({name:"Viva La Vida",ids:["viva","sky","golden"],seconds:5});
export const sampleSequence:SequenceItem[]=[
  {id:"a",track_id:"guard",action:"Repeat",position:0},
  {id:"b",track_id:"advance",action:"End",position:1},
  {id:"c",track_id:placeholder.id,action:"Interlude",position:2,mixId:sampleMix.id}
];

type Topic=[selector:string,title:string,body:string];
const editor:Topic[]=[
 [".windows-library-pane","Music Library","Search by title or narrow the list by category, profile and timing status. Select a track, then choose Add to Parade. Double-click a track to preview it."],
 [".windows-import-actions","Import music","Import Music adds recordings to the shared library. The 35 integrated recordings include their cue timing and repeat defaults. Use Import LIB for compatible legacy files. Match the recording and filename before importing."],
 [".windows-library-buttons","Set Timing","Stop playback first. Select a march and open Set Timing. Check the first LEFT against the recording. For manual timing, tap eight steady LEFT steps. Use the 25 ms adjustments. Try the cues near the start, middle and end. Confirm timing by ear before marking it verified on this device."],
 [".timing-filters","Timing and repeats","Integrated tracks include built-in timing. Saved timing uses your calibration. For a different edit of a recording, verify its duration and step-off. Use Set Timing → Repeat to preview a custom restart independently of cue timing."],
 [".windows-sequence-pane","Parade Sequence","Add tracks in parade order. Drag rows to reorder them. Remove takes out the selected row. Clear empties the sequence. Neither removes recordings from the Music Library."],
 [".windows-action-select","Repeat, End and Interlude","Repeat returns to the track’s repeat point. End lets the recording finish and selects the next row. Interlude plays a track or a named playlist. Use + Interlude Music to insert the playlist selected in Interlude Editor."],
 [".windows-preview","Preview and save","Preview checks a library recording without adding it to the sequence. Stop the preview before going live. In the top toolbar, Save exports the sequence and its linked playlists. Open matches filenames against the library. The file does not contain audio."]
];
const mix:Topic[]=[
 [".mix-grid fieldset:first-child","Interlude library","Search or preview music, then select + Add to put it in the current playlist. Admins can use Photo to upload a shared JPG, PNG or WebP cover. The centre of the image appears on the disc."],
 [".mix-grid fieldset:last-child","Named playlists","Select + New and give the playlist a name. Build separate lists for guest arrival, breaks and departure. Changes are saved for your account in this browser. Deleting a playlist keeps its recordings."],
 [".mix-picker:nth-of-type(2)","Playback order","Shuffle rearranges the saved order. Repeat all loops the playlist. Play once stops at the end. The displayed duration accounts for the overlaps between tracks."],
 [".mix-grid fieldset:last-child > label","Crossfade","Drag from 1 to 15 seconds. During the overlap, one recording fades down while the next fades up. Short recordings limit the overlap to half the shorter track. For example, two 3-minute tracks with a 5-second overlap play for 5:55."],
 [".mix-grid fieldset:last-child .mix-list","Arrange the music","Drag a handle or use the up and down arrows. The × removes one entry. Stop playback before editing the playlist."],
 [".sequence-add","Add to Parade Sequence","Choose the playlist you need, then add it to the parade. It appears as one Interlude Music row. You can insert different playlists at different points in the parade."]
];
const manager:Topic[]=[
 [".windows-playlist-box","Playlist","Run Audio check before playback. Select a row and press Play. Keep the playing row selected for cues. For marches and inspection tunes, turn on Rehearsal before Play to hear the ending at normal volume without advancing to the next row."],
 [".windows-actions-box","Next Song and End Song","Next Song schedules the ending and starts the next parade track. End Song schedules the ending and selects the next row for a manual start. An upcoming interlude waits for Play. Fade reduces the current music level."],
 [".windows-cues-box","Drum Cues","Fast marches cue on LEFT. For slow marches and inspection tunes, Single and Double take either foot. 2x Double starts LEFT and continues RIGHT. End Song and Next Song start on RIGHT at count 4, with two doubles then three singles."],
 [".windows-sync","Beat Sync","Stand by through the introduction. Slow counts run from 1 LEFT to 4 RIGHT. Fast RIGHT is estimated between LEFT markers. If recording length differs or timing is missing, stop and check the original recording in Editor → Set Timing."],
 [".windows-now-playing","Now Playing","Check the selected title, its action and the next parade item. The counter shows your position in the full parade sequence."],
 [".windows-transport","Play and Stop","Play starts the selected row. Stop ends parade playback. During an interlude, Stop fades out over five seconds and prepares the next parade row."],
 [".windows-manager-progress","Progress","The bar follows playback. Seek during rehearsal to check a transition. Avoid moving it while a live cue is queued."],
 [".windows-volume-row","Volume controls","Music Volume controls the parade recording. Cue Volume controls the drum samples. Check both using the audio output you will use at the parade."]
];
const interlude:Topic[]=[
 [".windows-playlist-box","Interlude selection","Choose an Interlude Music row in the parade playlist. The Interlude Music panel shows its player and Actions stays blank. If you select a march while the interlude continues, use Show playing interlude to return."],
 [".windows-interlude-column","Interlude player","Play starts the music and rotates the disc. The upcoming title and crossfade countdown refer to music within the playlist. Now Playing shows the next parade row."],
 [".mix-controls","Next Music and End Music","Next Music crossfades to the next recording in this playlist. End Music and Stop fade out over five seconds and select the next parade row. Press Play when you are ready."],
 [".mix-levels","Fade and restore","Set Default % for the normal playback level and Fade % for announcements. Fade moves to the quieter level over five seconds. Restore Interlude brings it back to the default."],
 [".mix-queue","Interlude Music Playlist","The highlighted entry shows the current selection. Select a title to start it directly. To change the order or crossfade length, stop playback and open Interlude Editor."],
 [".windows-manager-progress","Interlude progress","The time bar tracks the current recording while interlude music plays on its own. It resets for each new track."]
];
const chapters={editor,mix,manager,interlude};
const labels={editor:"Editor",mix:"Interlude Editor",manager:"Manager",interlude:"Interlude Music"};
export type Chapter=keyof typeof chapters;

export function Guidebook({start,close,render}:{start:Chapter;close:()=>void;render:(chapter:Chapter)=>ReactNode}){
  const dialog=useRef<HTMLDialogElement>(null);
  const scene=useRef<HTMLDivElement>(null);
  const [chapter,setChapter]=useState(start);
  const [step,setStep]=useState(0);
  const topics=chapters[chapter];
  const [boxes,setBoxes]=useState<{x:number;y:number;width:number;height:number;index:number}[]>([]);
  const keys=Object.keys(chapters) as Chapter[];
  useLayoutEffect(()=>{
    const el=dialog.current!;
    el.showModal();
    return ()=>el.close();
  },[]);
  // The actual workspace is inert. Measure its sections after layout so help
  // targets follow responsive reflow without giving the example live actions.
  useLayoutEffect(()=>{
    const root=scene.current!;
    const areas=topics.flatMap(([selector],index)=>
      Array.from(root.querySelectorAll(selector)).map(node=>({node,index})));
    function layout(){
      const origin=root.getBoundingClientRect();
      setBoxes(areas.flatMap(({node,index})=>{
        const r=node.getBoundingClientRect();
        return r.width&&r.height?[{x:r.left-origin.left,y:r.top-origin.top,width:r.width,height:r.height,index}]:[];
      }));
    }
    const observer=new ResizeObserver(layout);
    observer.observe(root);
    areas.forEach(({node})=>observer.observe(node));
    window.addEventListener("resize",layout);
    layout();
    return ()=>{observer.disconnect();window.removeEventListener("resize",layout)};
  },[topics]);
  useEffect(()=>{
    const root=scene.current!;
    const card=dialog.current?.querySelector(".guide-card");
    if(card)card.scrollTop=0;
    const frame=requestAnimationFrame(()=>{
      const el=Array.from(root.querySelectorAll(topics[step][0])).find(node=>node.getBoundingClientRect().width);
      if(el)el.scrollIntoView({block:"nearest",inline:"nearest"});
    });
    return ()=>cancelAnimationFrame(frame);
  },[topics,step]);
  function jump(next:Chapter,index=0){
    if(next!==chapter)setBoxes([]);
    setChapter(next);setStep(index);
    if(scene.current?.parentElement)scene.current.parentElement.scrollTop=0;
  }
  function move(delta:number){
    const n=step+delta;
    if(n>=0&&n<topics.length){setStep(n);return}
    const next=keys[keys.indexOf(chapter)+delta];
    if(next)jump(next,delta>0?0:chapters[next].length-1);
    else if(delta>0)close();
  }
  return <dialog className="guide" ref={dialog} onCancel={e=>{e.preventDefault();close()}} aria-labelledby="guide-name">
    <header><h2 id="guide-name">Guidebook</h2>
      <nav aria-label="Guidebook sections">{keys.map(k=><button key={k} aria-pressed={chapter===k} onClick={()=>jump(k)}>{labels[k]}</button>)}</nav>
      <button className="guide-close" aria-label="Close guidebook" onClick={close}>×</button>
    </header>
    <div className="guide-layout">
      <div className="guide-scroll">
        <div ref={scene} className="guide-scene">
          <div inert className="guide-example">{render(chapter)}</div>
          {boxes.map(({x,y,width,height,index},i)=><button key={chapter+i} className="guide-area"
            style={{left:x,top:y,width,height}} tabIndex={-1} aria-label={"Explain "+topics[index][1]}
            aria-pressed={index===step} onClick={()=>setStep(index)}/>)}
        </div>
      </div>
      <aside className="guide-card">
        <div className="guide-copy" aria-live="polite" key={chapter+step}>
          <small>{labels[chapter]} · {step+1} / {topics.length}</small>
          <h3>{topics[step][1]}</h3>
          <p>{topics[step][2]}</p>
          {topics[step][0]===".windows-action-select"&&<div className="guide-key"><span className="action-repeat">Repeat</span><span className="action-end">End</span><span className="action-interlude">Interlude</span></div>}
        </div>
        <div className="guide-footer">
          <small>Tap a section to explore. This example is silent.</small>
          <div><button disabled={chapter==="editor"&&!step} onClick={()=>move(-1)}>Back</button>
          <button className="primary" onClick={()=>move(1)}>{chapter==="interlude"&&step===topics.length-1?"Done":"Next"}</button></div>
        </div>
      </aside>
    </div>
  </dialog>
}

export function About({close,open}:{close:()=>void;open:()=>void}){
  const dialog=useRef<HTMLDialogElement>(null);
  useLayoutEffect(()=>{
    const el=dialog.current!;
    el.showModal();
    return ()=>el.close();
  },[]);
  return <dialog className="suite-about" ref={dialog} onCancel={close} aria-labelledby="about-title">
    <button className="guide-close" aria-label="Close about" onClick={close}>×</button>
    <h2 id="about-title">Parade Suite <small>{version}</small></h2>
    <p>Prepare parade sequences, arrange interludes and cue music during a parade.</p>
    <button className="primary" onClick={open}>Open Guidebook</button>
  </dialog>
}
