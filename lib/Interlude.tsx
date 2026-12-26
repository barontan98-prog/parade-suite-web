import {useEffect,useState} from "react";
import {TrackIcon} from "./TrackIcon";
import type {Track} from "./types";

export const placeholder: Track = {id:"@interlude",title:"Interlude Music",category:"Interlude Music",file_url:"",has_timing_map:false};
export type Mix = {ids:string[],seconds:number,id:string,name:string,repeat:boolean};
export function cleanMix(value?:Partial<Mix>):Mix {
  return {id:value?.id||"default", name:value?.name?.trim().slice(0,60)||"Interlude Music", repeat:value?.repeat!==false,
    ids:Array.isArray(value?.ids)?value.ids.filter(id=>typeof id==="string"):[],
    seconds:Math.max(1,Math.min(15,Math.round(Number(value?.seconds)||5)))};
}
const lengths=new Map<string,number>();
function duration(sec:number) {
  if(!Number.isFinite(sec))return "–:––";
  const n=Math.round(sec);
  return Math.floor(n/60)+":"+String(n%60).padStart(2,"0");
}
function useLengths(tracks:Track[]){
  const [,render]=useState(0);
  useEffect(()=>{
    const pending=tracks.filter(t=>t.file_url&&!lengths.has(t.file_url));
    if(!pending.length)return;
    const workers=Array.from({length:3},()=>new Audio());
    const cleanup=workers.map(a=>{
      let timer=0;
      function next(){
        clearTimeout(timer);
        const t=pending.shift();
        if(!t)return;
        a.preload="metadata";
        a.onloadedmetadata=()=>{
          if(Number.isFinite(a.duration))lengths.set(t.file_url,a.duration);
          render(x=>x+1);
          next();
        };
        a.onerror=next;
        timer=window.setTimeout(next,12000);
        a.src=t.file_url;
      }
      next();
      return ()=>{clearTimeout(timer);a.onerror=a.onloadedmetadata=null;a.removeAttribute("src");a.load()};
    });
    return ()=>cleanup.forEach(fn=>fn());
  },[tracks]);
  return (t?:Track)=>lengths.get(t?.file_url??"")??NaN;
}
function Mark({path}:{path:string}){
  return <svg aria-hidden="true" style={{verticalAlign:"middle"}} width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.6"><path d={path}/></svg>;
}
export function Disc({track,src,playing=false}:{track?:Track|null,src?:string,playing?:boolean}) {
  const [broken,setBroken]=useState("");
  return <span className={"record"+(playing?" spinning":"")}>
    {src && broken!==src ? <img alt="" src={src} onError={()=>setBroken(src)}/> : <TrackIcon track={track??null}/>}
  </span>;
}

async function crop(file:File) {
  if (file.size>20000000 || !/^image\/(jpeg|png|webp)$/.test(file.type)) throw Error();
  const img=await createImageBitmap(file);
  const size=Math.min(img.width,img.height);
  const canvas=document.createElement("canvas");
  canvas.width=canvas.height=480;
  canvas.getContext("2d")!.drawImage(img,(img.width-size)/2,(img.height-size)/2,size,size,0,0,480,480);
  img.close();
  return new Promise<Blob>((resolve,reject)=>canvas.toBlob(b=>b?resolve(b):reject(),"image/jpeg",.86));
}

export function InterludeEditor({mixes,choose,remove,library,mix,save,covers,refresh,admin,add,locked,preview,previewId}:{
  mixes:Mix[],choose:(m:Mix)=>void,remove:()=>void,library:Track[],mix:Mix,save:(m:Mix)=>void,covers:Record<string,string>,refresh:()=>Promise<void>,
  admin:boolean,add:()=>void,locked:boolean,preview:(t:Track)=>void,previewId:string|null
}) {
  const seconds=useLengths(library);
  const times=mix.ids.map(id=>seconds(library.find(t=>t.id===id)));
  const total=times.reduce((sum,n,i)=>sum+n-(i?Math.min(mix.seconds,n/2,times[i-1]/2):0),0);
  const [target,setTarget]=useState(-1);
  function nameMix(fresh=false){
    const name=prompt(fresh?"New playlist name":"Rename playlist",fresh?"":mix.name)?.trim().slice(0,60);
    if(!name)return;
    if(mixes.some(m=>(fresh||m.id!==mix.id)&&m.name.toLowerCase()===name.toLowerCase()))return alert("That name is already in use.");
    choose(fresh?cleanMix({name,id:crypto.randomUUID()}):{...mix,name});
  }
  function shuffle(){
    const ids=mix.ids.slice();
    for(let i=ids.length-1;i>0;i--){
      const j=Math.floor(Math.random()*(i+1));
      [ids[i],ids[j]]=[ids[j],ids[i]];
    }
    if(ids.every((v,i)=>v===mix.ids[i]))ids.push(ids.shift()!);
    save({...mix,ids});
  }
  const [search,setSearch]=useState("");
  const [message,setMessage]=useState("");
  const [busy,setBusy]=useState(false);
  async function picture(t:Track,file?:File){
    setBusy(true);setMessage("Updating artwork…");
    try {
      const r=await fetch("/api/interlude-art?id="+encodeURIComponent(t.id),file?
        {method:"POST",body:await crop(file)}:{method:"DELETE"});
      if (!r.ok) throw Error();
      await refresh();
      setMessage(file?"Artwork updated":"Artwork removed");
    } catch {setMessage("Could not update artwork. Check your connection and use a JPG, PNG or WebP under 20 MB.")}
    finally {setBusy(false)}
  }
  function move(i:number,delta:number){
    const ids=mix.ids.slice();
    const [id]=ids.splice(i,1);
    if (delta) ids.splice(i+delta,0,id);
    save({...mix,ids});
  }
  return <section className="mix">
    <div className="windows-title-row"><h1>Interlude Editor</h1>
      <button className="primary sequence-add" onClick={add}>+ Add to Parade Sequence</button></div>
    <div className="mix-grid">
      <fieldset><legend>Interlude library</legend>
        <input type="search" placeholder="Search interlude music" value={search} onChange={e=>setSearch(e.target.value)}/>
        <small role="status">{message || (admin?"Album photos are shared with all users.":"Select music to add to your playlist.")}</small>
        <div className="mix-list">{library.filter(t=>t.title.toLowerCase().includes(search.toLowerCase())).map(t=>
          <div className="mix-row" key={t.id}>
            <Disc track={t} src={covers[t.id]}/>
            <div><strong>{t.title}</strong> <small>{duration(seconds(t))}</small>
              <div className="mix-tools">
                <button disabled={locked} onClick={()=>preview(t)}>{previewId===t.id?"Stop preview":"Preview"}</button>
                {admin && <><label>Photo<input aria-label={"Album photo for "+t.title} disabled={busy} type="file" accept="image/jpeg,image/png,image/webp"
                  onChange={e=>{const f=e.target.files?.[0];if(f) void picture(t,f);e.target.value=""}}/></label>
                  {covers[t.id]&&<button disabled={busy} onClick={()=>{if(confirm("Remove this photo for all users?")) void picture(t)}}>Remove photo</button>}</>}
              </div>
            </div>
            <button disabled={locked} onClick={()=>save({...mix,ids:[...mix.ids,t.id]})}>+ Add</button>
          </div>)}
          {!library.some(t=>t.title.toLowerCase().includes(search.toLowerCase()))&&<p>No matching interlude tracks.</p>}
        </div>
      </fieldset>
      <fieldset><legend>Interlude Music Playlist</legend>
        <div className="mix-picker">
          <select aria-label="Playlist" disabled={locked} value={mix.id} onChange={e=>choose(mixes.find(m=>m.id===e.target.value)!)}>
            {mixes.map(m=><option key={m.id} value={m.id}>{m.name}</option>)}
          </select>
          <button disabled={locked} onClick={()=>nameMix(true)}>+ New</button>
          <button disabled={locked} onClick={()=>nameMix()}>Rename</button>
          <button disabled={locked||mixes.length===1} onClick={remove}>Delete</button>
        </div>
        <div className="mix-picker"><strong>{times.length} tracks · {duration(total)}</strong>
          <button disabled={locked||times.length<2} onClick={shuffle}>Shuffle</button>
          <button disabled={locked} aria-pressed={mix.repeat} onClick={()=>save({...mix,repeat:!mix.repeat})}>{mix.repeat?"Repeat all":"Play once"}</button>
        </div>
        <label>Crossfade <b>{mix.seconds} s</b>
          <input type="range" min="1" max="15" step="1" disabled={locked} value={mix.seconds}
            onChange={e=>save({...mix,seconds:Number(e.target.value)})}/>
        </label>
        <small>{locked?"Stop playback to edit.":"Saved in this browser. Total time includes crossfades."}</small>
        <div className="mix-list">{mix.ids.map((id,i)=>{
          const t=library.find(x=>x.id===id);
          return <div key={i} data-position={i} className={"mix-row"+(target===i?" drop-target":"")}>
            <button className="mix-handle" disabled={locked} aria-label={"Drag track "+(i+1)}
              onPointerDown={e=>{e.currentTarget.setPointerCapture(e.pointerId);setTarget(i)}}
              onPointerMove={e=>{
                if(!e.currentTarget.hasPointerCapture(e.pointerId))return;
                const list=e.currentTarget.closest(".mix-list")!;
                const bounds=list.getBoundingClientRect();
                if(e.clientY<bounds.top+25)list.scrollTop-=12;
                if(e.clientY>bounds.bottom-25)list.scrollTop+=12;
                const row=document.elementFromPoint(e.clientX,e.clientY)?.closest<HTMLElement>("[data-position]");
                if(row)setTarget(Number(row.dataset.position));
              }}
              onPointerCancel={()=>setTarget(-1)}
              onPointerUp={()=>{if(target>=0&&target!==i)move(i,target-i);setTarget(-1)}}><Mark path="M2 4h12M2 8h12M2 12h12"/> {i+1}</button><Disc track={t} src={covers[id]}/><strong>{t?.title||"Unavailable track"} <small>{duration(times[i])}</small></strong>
            <button aria-label="Move up" disabled={locked||!i} onClick={()=>move(i,-1)}><Mark path="M3 8l5-5 5 5M8 3v10"/></button>
            <button aria-label="Move down" disabled={locked||i===mix.ids.length-1} onClick={()=>move(i,1)}><Mark path="M3 8l5 5 5-5M8 13V3"/></button>
            <button aria-label="Remove track" disabled={locked} onClick={()=>move(i,0)}><Mark path="M3 3l10 10M3 13L13 3"/></button>
          </div>
        })}
        {!mix.ids.length&&<p>Add tracks from the library, then add Interlude Music to your parade.</p>}</div>
      </fieldset>
    </div>
  </section>
}
