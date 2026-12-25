import {useState} from "react";
import {TrackIcon} from "./TrackIcon";
import type {Track} from "./types";

export const placeholder: Track = {id:"@interlude",title:"Interlude Music",category:"Interlude Music",file_url:"",has_timing_map:false};
export type Mix = {ids:string[],seconds:number};
export function cleanMix(value?:Partial<Mix>):Mix {
  return {ids:Array.isArray(value?.ids)?value.ids.filter(id=>typeof id==="string"):[],
    seconds:Math.max(1,Math.min(15,Math.round(Number(value?.seconds)||5)))};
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

export function InterludeEditor({library,mix,save,covers,refresh,admin,add,locked,preview,previewId}:{
  library:Track[],mix:Mix,save:(m:Mix)=>void,covers:Record<string,string>,refresh:()=>Promise<void>,
  admin:boolean,add:()=>void,locked:boolean,preview:(t:Track)=>void,previewId:string|null
}) {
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
      <button className="primary" onClick={add}>+ Add to Parade Sequence</button></div>
    <div className="mix-grid">
      <fieldset><legend>Interlude library</legend>
        <input type="search" placeholder="Search interlude music" value={search} onChange={e=>setSearch(e.target.value)}/>
        <small role="status">{message || (admin?"Album photos are shared with all users.":"Select music to add to your playlist.")}</small>
        <div className="mix-list">{library.filter(t=>t.title.toLowerCase().includes(search.toLowerCase())).map(t=>
          <div className="mix-row" key={t.id}>
            <Disc track={t} src={covers[t.id]}/>
            <div><strong>{t.title}</strong>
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
      <fieldset><legend>Interlude Music Playlist · {mix.ids.length}</legend>
        <label>Crossfade <b>{mix.seconds} s</b>
          <input type="range" min="1" max="15" step="1" disabled={locked} value={mix.seconds}
            onChange={e=>save({...mix,seconds:Number(e.target.value)})}/>
        </label>
        <small>{locked?"Stop playback to edit.":"Saved in this browser. The playlist loops after the last track."}</small>
        <div className="mix-list">{mix.ids.map((id,i)=>{
          const t=library.find(x=>x.id===id);
          return <div key={i} className="mix-row">
            <span>{i+1}</span><Disc track={t} src={covers[id]}/><strong>{t?.title||"Unavailable track"}</strong>
            <button aria-label="Move up" disabled={locked||!i} onClick={()=>move(i,-1)}>↑</button>
            <button aria-label="Move down" disabled={locked||i===mix.ids.length-1} onClick={()=>move(i,1)}>↓</button>
            <button aria-label="Remove track" disabled={locked} onClick={()=>move(i,0)}>×</button>
          </div>
        })}
        {!mix.ids.length&&<p>Add tracks from the library, then add Interlude Music to your parade.</p>}</div>
      </fieldset>
    </div>
  </section>
}
