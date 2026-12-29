"use client";

import { InterludeEditor, placeholder, cleanMix, Disc, type Mix } from "@/lib/Interlude";
import {Readiness,Steps,fastMap} from "@/lib/Readiness";
import {About,Guidebook,examples,sampleSequence,sampleMix,type Chapter,version} from "@/lib/Guidebook";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  createTrack,
  deleteTrack,
  listTracks,
  updateTrackTiming,
  uploadAudioFile,
} from "@/lib/data";
import {slowGrid, slowTargets, slowEnding, slowPattern} from "@/lib/slowTiming";
import { profileFor, loopLabel } from "@/lib/playbackSettings";
import { libraryEntry, libraryTrack, integrated, timingSource } from "@/lib/timingLibrary";
import { recording, timingStatus as timingState } from "@/lib/marchMap";
import { MarchTiming, marchSteps } from "@/lib/MarchTiming";
import { TrackIcon } from "@/lib/TrackIcon";
import { leftSteps } from "@/lib/leftSteps";
import { endingGrid, endingOffsets, preRoll } from "@/lib/cueTiming";
import { AudioEngine } from "@/lib/audio";
import {
  beatContextForPosition,

  loadWindowsTimingMap,
  nextPhraseBoundaryMs,
  nextQuantizedHalfBeatMs,
  nextQuantizedBeatMs,
  normalizeTrackName,
  repeatStartMsForTrack,
  legacyRepeatStartFromBeatMap,
  pairUploadedLIBToTrack,
  parseLegacyLIB,
  storeImportedLIB,
} from "@/lib/timing";
import type { SequenceItem, Track, TrackAction } from "@/lib/types";
import { windowsMetadataForFile } from "@/lib/windowsLibrary";

const CATEGORIES = [
  "Salutes",
  "Fast March",
  "Slow March",
  "Inspection Tunes",
  "Drum Solo",
  "Bugle Calls",
  "Fanfares",
  "Interlude Music",
  "Others",
];

function isNcdccTrack(track: Track | null | undefined): boolean {
  if (!track) return false;
  const name = normalizeTrackName(track.title);
  return (
    name === normalizeTrackName("NCDCC Song") ||
    name === normalizeTrackName("We Learn, We Lead, We Serve") ||
    name === normalizeTrackName("We Learn We Lead We Serve") ||
    name === normalizeTrackName("We Learn, We Lead and Serve") ||
    name === normalizeTrackName("We Learn We Lead and Serve") ||
    name === normalizeTrackName("We Learn, Lead and Serve") ||
    name === normalizeTrackName("We Learn Lead and Serve")
  );
}

function getSelectedTrackCueDuckLevel(track: Track | null): number {
  return isNcdccTrack(track) ? 0.20 : 0.40;
}

function getSelectedTrackEndingDuckLevel(track: Track | null): number {
  return isNcdccTrack(track) ? 0.20 : 0.40;
}

function normalizeLIBCategory(value?: string | null): string | undefined {
  const raw = (value || "").trim();
  if (!raw) return undefined;
  if (raw.toLowerCase() === "interlude") return "Interlude Music";
  return CATEGORIES.includes(raw) ? raw : undefined;
}

type AccessUser = {
  id: string;
  name: string;
  role: "admin" | "user";
};

type AdminUser = AccessUser & {
  active: boolean;
  created_at: string;
  last_login: string | null;
};


function allowedActions(track: Track): TrackAction[] {
  if (track.category === "Interlude Music") return ["Interlude"];
  return ["Repeat", "End"];
}

function defaultAction(track: Track): TrackAction {
  if (track.category === "Interlude Music") return "Interlude";

  const normalizedTitle = track.title.trim().toLowerCase();

  if (
    ["Salutes", "Bugle Calls", "Fanfares"].includes(track.category) ||
    normalizedTitle === "dressing roll" ||
    normalizedTitle.startsWith("dressing roll -")
  ) return "End";

  return "Repeat";
}





type SavedMix={files:string[],seconds:number,name?:string,repeat?:boolean};
type ParadeSequenceFile = {
  type: "parade-suite-sequence";
  version: 2;
  interlude?: SavedMix;
  playlists?:SavedMix[];
  name?: string;
  sequence: Array<{
    track: string;
    playlist?:number;
    action: TrackAction;
  }>;
};

function basenameFromUrl(value: string) {
  try {
    const url = new URL(value);
    const raw = url.pathname.split("/").pop() || "";
    return decodeURIComponent(raw).replace(/^[0-9a-f-]{30,}-/i, "");
  } catch {
    return value.split("/").pop() || value;
  }
}

function musicFileName(track: Track | null | undefined) {
  if (!track) return "";
  const source = (track.source_name || "").trim();
  if (source) return source;
  const fromUrl = basenameFromUrl(track.file_url || "").trim();
  return fromUrl || track.title;
}

function displayMusicName(track: Track | null | undefined) {
  const filename = musicFileName(track);
  return filename.replace(/\.(wav|mp3|mp4|m4a|aac|flac|ogg)$/i, "");
}

function ControlIcon({kind}:{kind:"play"|"stop"|"add"}) {
  const path=kind==="play"?"M3 1L13 7 3 13Z":kind==="stop"?"M2 2H12V12H2Z":"M1 6H10L6 2L7.5 0.5L14 7L7.5 13.5L6 12L10 8H1Z";
  return <svg aria-hidden="true" width="12" height="12" viewBox="0 0 14 14" style={{verticalAlign:"-1px"}}><path fill="currentColor" d={path}/></svg>;
}

function formatTimeMs(value: number) {
  const totalSeconds = Math.max(0, Math.floor(value / 1000));
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${minutes}:${String(seconds).padStart(2, "0")}`;
}

function normalizedMusicFileName(value: string) {
  return value
    .trim()
    .toLowerCase()
    .replace(/^.*[\\/]/, "")
    .replace(/\.[^.]+$/, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .replace(/\s+/g, " ");
}

export default function Home() {
  return <Workspace/>;
}

function Workspace({demo}:{demo?:Chapter}) {
  const [help,setHelp]=useState<"about"|"guide"|null>(null);
  const [previewPosition,setPreviewPosition]=useState(0);
  const audio = useRef<AudioEngine | null>(null);
  const activeMusic=useRef<Track|null>(null);
  const scheduledTimers = useRef<number[]>([]);
  const endingGeneration = useRef(0);
  const pendingEndingRef = useRef(false);
  const paradeFileInput = useRef<HTMLInputElement | null>(null);
  const libFileInput = useRef<HTMLInputElement | null>(null);

  const [tab, setTab] = useState<"editor" | "mix" | "manager">(demo==="interlude"?"manager":demo??"editor");
  const [calibrating, setCalibrating] = useState<Track|null>(null);
  const [tracks, setTracks] = useState<Track[]>(demo?examples:[]);
  const [sequence, setSequence] = useState<SequenceItem[]>(demo?sampleSequence:[]);
  const [profileFilter,setProfileFilter]=useState("");
  const [timingFilter,setTimingFilter]=useState("");
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState("All Categories");
  const [selectedLibraryId, setSelectedLibraryId] = useState<string | null>(demo?"guard":null);
  const [mainPositionMs, setMainPositionMs] = useState(0);
  const [mainDurationMs, setMainDurationMs] = useState(0);
  const [selectedIndex, setSelectedIndex] = useState<number | null>(demo?(demo==="interlude"?2:0):null);
  const [status, setStatus] = useState("");
  const [syncStatus, setSyncStatus] = useState("Beat Sync: waiting for track");

  const [interludeDefault, setInterludeDefault] = useState(60);
  const [interludeFadeTarget, setInterludeFadeTarget] = useState(10);
  const [interludeLive, setInterludeLive] = useState(60);
  const [musicVolume, setMusicVolume] = useState(80);
  const [cueVolume, setCueVolume] = useState(100);
  const [dragIndex, setDragIndex] = useState<number | null>(null);
  const [checking,setChecking]=useState(false);
  const [rehearsal,setRehearsal]=useState(false);
  const [notice,setNotice]=useState("");
  const [cueAt,setCueAt]=useState(0);
  const manualUntil=useRef(0);
  const preparing=useRef(false);
  const manualLoading=useRef<number|null>(null);
  const [endingQueued, setEndingQueued] = useState(false);
  const [endingAction, setEndingAction] = useState<"end" | "next" | null>(null);
  const [activeButtons, setActiveButtons] = useState<Set<string>>(
    () => new Set()
  );

  function setButtonActive(name: string, active: boolean) {
    setActiveButtons((current) => {
      const next = new Set(current);
      if (active) next.add(name);
      else next.delete(name);
      return next;
    });
  }

  function buttonClass(base: string, name: string) {
    return `${base}${activeButtons.has(name) ? " action-active" : ""}`;
  }

  const [authChecked, setAuthChecked] = useState(!!demo);
  const [accessUser, setAccessUser] = useState<AccessUser | null>(demo?{id:"guide",name:"Demo",role:"admin"}:null);

  // Parade Sequences are private per logged-in user.
  // Music Library / audio / LIB timing maps remain shared.
  function userSequenceStorageKey(userId: string) {
    return `parade-suite-sequence:${userId}`;
  }

  function readUserSequence(userId: string): SequenceItem[] {
    try {
      const raw = window.localStorage.getItem(userSequenceStorageKey(userId));
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      if (!Array.isArray(parsed)) return [];
      return parsed
        .filter(
          (item) =>
            item &&
            typeof item.id === "string" &&
            typeof item.track_id === "string" &&
            ["Repeat", "End", "Interlude"].includes(item.action) &&
            Number.isFinite(Number(item.position))
        )
        .map((item) => ({
          id: item.id,
          track_id: item.track_id,
          mixId: item.mixId,
          action: item.action as TrackAction,
          position: Number(item.position),
        }))
        .sort((a, b) => a.position - b.position);
    } catch {
      return [];
    }
  }

  function writeUserSequence(userId: string, items: SequenceItem[]) {
    const normalized = [...items]
      .sort((a, b) => a.position - b.position)
      .map((item, index) => ({ ...item, position: index }));
    window.localStorage.setItem(
      userSequenceStorageKey(userId),
      JSON.stringify(normalized)
    );
    return normalized;
  }

  async function saveUserSequenceItem(item: SequenceItem) {
    if (!accessUser) return item;

    const current = readUserSequence(accessUser.id);
    const index = current.findIndex((x) => x.id === item.id);

    if (index >= 0) current[index] = item;
    else current.push(item);

    writeUserSequence(accessUser.id, current);
    return item;
  }

  async function deleteUserSequenceItem(itemId: string) {
    if (!accessUser) return;

    const next = readUserSequence(accessUser.id).filter(
      (item) => item.id !== itemId
    );
    writeUserSequence(accessUser.id, next);
  }

  const [loginPin, setLoginPin] = useState("");
  const [loginMessage, setLoginMessage] = useState("");
  const [loginBusy, setLoginBusy] = useState(false);

  const [mixes,setMixes]=useState<Mix[]>([demo?sampleMix:cleanMix()]);
  const [chosen,setChosen]=useState("default");
  const mix=mixes.find(m=>m.id===chosen)??mixes[0];
  const singlePass=useRef(false);
  const [countdown,setCountdown]=useState(-1);
  const [switching,setSwitching]=useState(false);
  function bound(item:SequenceItem){
    return mixes.find(m=>m.id===(item.mixId??"default"))??mixes[0];
  }
  function rowTitle(item:SequenceItem,t:Track){
    return t===placeholder&&bound(item).name!==t.title?"Interlude Music · "+bound(item).name:displayMusicName(t);
  }
  const [covers,setCovers]=useState<Record<string,string>>({});
  const [running,setRunning]=useState(false);
  const [stopping,setStopping]=useState(false);
  const [slot,setSlot]=useState(0);
  const [failed,setFailed]=useState(false);
  const library=useMemo(()=>tracks.filter(isInterludeTrack),[tracks]);
  const resolveMix=(m:Mix)=>m.ids.flatMap(id=>library.find(t=>t.id===id)??[]);
  function lookup(id:string){return id===placeholder.id?placeholder:tracks.find(t=>t.id===id)}
  async function refresh(){
    const res=await fetch("/api/interlude-art",{cache:"no-store"});
    if(!res.ok) throw Error();
    setCovers(await res.json());
  }
  function storeMixes(all:Mix[],id:string){
    if(!accessUser)return;
    try{
      localStorage.setItem("parade-mix:"+accessUser.id,JSON.stringify({all,id}));
      setMixes(all);setChosen(id);
    }catch{alert("Could not save playlist. Check browser storage.")}
  }
  function saveMix(next:Mix){
    storeMixes(mixes.some(m=>m.id===next.id)?mixes.map(m=>m.id===next.id?next:m):[...mixes,next],next.id);
  }
  function removeMix(){
    if(sequence.some(row=>row.track_id===placeholder.id&&bound(row).id===mix.id))
      return alert("Remove this playlist from the parade sequence first.");
    if(mixes.length<2||!confirm("Delete playlist “"+mix.name+"”? Music files will stay in the library."))return;
    const all=mixes.filter(m=>m.id!==mix.id);
    storeMixes(all,all[0].id);
  }
  function addMix(){
    void addTrackToSequence(placeholder);
    setTab("editor");
  }
  useEffect(()=>{
    if(demo)return;
    if(!accessUser)return;
    try{
      const data=JSON.parse(localStorage.getItem("parade-mix:"+accessUser.id)||"{}");
      setMixes(Array.isArray(data.all)&&data.all.length?data.all.map(cleanMix):[cleanMix(data)]);
      setChosen(data.all?data.id:"default");
    }catch{setMixes([cleanMix()]);setChosen("default")}
    void refresh().catch(()=>setCovers({}));
  },[accessUser]);
  const [adminOpen, setAdminOpen] = useState(false);
  const [adminUsers, setAdminUsers] = useState<AdminUser[]>([]);
  const [adminMessage, setAdminMessage] = useState("");
  const [newUserName, setNewUserName] = useState("");
  const [newUserPin, setNewUserPin] = useState("");

  const [uploadBusy, setUploadBusy] = useState(false);
  const [uploadCurrent, setUploadCurrent] = useState("");
  const [uploadOverall, setUploadOverall] = useState({ done: 0, total: 0 });
  const [uploadFilePercent, setUploadFilePercent] = useState(0);
  const [uploadFailures, setUploadFailures] = useState<string[]>([]);
  const [uploadSuccesses, setUploadSuccesses] = useState<string[]>([]);
  const [previewTrackId, setPreviewTrackId] = useState<string | null>(null);

  useEffect(() => {
    if(demo)return;
    audio.current = new AudioEngine();
    audio.current.setMusicVolume(0.8);
    audio.current.setCueVolume(1.0);

    void (async () => {
      try {
        const response = await fetch("/api/auth/session", { cache: "no-store" });
        const result = await response.json();
        if (result.authenticated && result.user) {
          setAccessUser(result.user);
        }
      } catch {
        setAccessUser(null);
      } finally {
        setAuthChecked(true);
      }
    })();

    return () => {clearScheduledTimers();audio.current?.stopInterludeImmediately()};
  }, []);

  useEffect(() => {
    if(demo)return;
    if (!accessUser) return;

    let cancelled = false;

    // Load the Music Library independently and display it as soon as Supabase
    // returns it. Do not make the operator wait for LIB/GitHub processing.
    void listTracks()
      .then((t) => {
        if (cancelled) return;

        t=t.map(libraryTrack);
        setTracks(t);

        // Timing maps, green ticks and LIB-derived categories are refreshed in
        // the background after the visible library is already usable.
        void refreshTracksFromBuiltInLIBs(t).then((refreshed) => {
          if (!cancelled) setTracks(current=>current.map(track=>{
            const i=t.indexOf(track);
            return i<0 ? track : refreshed[i];
          }));
        });
      })
      .catch((error) => {
        console.error("Unable to load Music Library", error);
      });

    // Each logged-in user gets an independent Parade Sequence.
    // This is deliberately not loaded from the shared Supabase sequence table.
    try {
      const s = readUserSequence(accessUser.id);
      if (!cancelled) {
        setSequence(s);
        setSelectedIndex(s.length ? 0 : null);
        if (s.length) {
          setStatus(`PRIVATE PARADE SEQUENCE • ${s.length} track${s.length === 1 ? "" : "s"}`);
        }
      }
    } catch (error) {
      console.error("Unable to load private Parade Sequence", error);
    }

    return () => {
      cancelled = true;
    };
  }, [accessUser?.id]);


  useEffect(() => {
    audio.current?.setMusicVolume(musicVolume / 100);
  }, [musicVolume]);

  useEffect(() => {
    if(demo)return;
    const timer = window.setInterval(() => {
      setPreviewPosition(audio.current?.previewProgress()??0);
      const state=audio.current?.interludeState();
      if(singlePass.current&&state?.ended){
        singlePass.current=false;
        setStatus("INTERLUDE PLAYLIST COMPLETE");
      }
      setRunning(!!state?.playing);
      setCountdown(state?.countdown??-1);
      setSwitching(!!state?.switching);
      setFailed(!!state?.failed);
      setSlot(state?.playing?state.index:0);
      if(state?.playing && !audio.current?.isMainPlaying()){
        setMainPositionMs(state.position);
        setMainDurationMs(state.duration);
        return;
      }
      setMainPositionMs(audio.current?.getMainPositionMs() ?? 0);
      setMainDurationMs(audio.current?.getMainDurationMs() ?? 0);
    }, 150);
    return () => window.clearInterval(timer);
  }, []);


  useEffect(() => {
    audio.current?.setCueVolume(cueVolume / 100);
  }, [cueVolume]);

  async function submitPasscode(e?: React.FormEvent) {
    e?.preventDefault();

    if (!/^\d{4}$/.test(loginPin)) {
      setLoginMessage("Please check with the admin");
      return;
    }

    setLoginBusy(true);
    setLoginMessage("");

    try {
      const response = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ pin: loginPin }),
      });
      const result = await response.json();

      if (!response.ok || !result.user) {
        setLoginMessage("Please check with the admin");
        setLoginPin("");
        return;
      }

      setAccessUser(result.user);
      setLoginPin("");
      setLoginMessage("");
    } catch {
      setLoginMessage("Please check with the admin");
      setLoginPin("");
    } finally {
      setLoginBusy(false);
    }
  }

  async function logout() {
    await fetch("/api/auth/logout", { method: "POST" });
    cancelEnding();
    audio.current?.hardStopMain();
    audio.current?.stopInterludeImmediately(interludeDefault / 100);
    audio.current?.stopPreview();
    setAccessUser(null);
    setCalibrating(null);
    setTracks([]);
    setSequence([]);
    setSelectedIndex(null);
    setAdminOpen(false);
    setLoginPin("");
  }

  async function loadAdminUsers() {
    setAdminMessage("");
    const response = await fetch("/api/admin/users", { cache: "no-store" });
    const result = await response.json();

    if (!response.ok) {
      setAdminMessage("Unable to load users.");
      return;
    }

    setAdminUsers(result.users ?? []);
  }

  async function openAdmin() {
    setAdminOpen(true);
    await loadAdminUsers();
  }

  async function addAccessUser(e: React.FormEvent) {
    e.preventDefault();
    setAdminMessage("");

    const response = await fetch("/api/admin/users", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: newUserName, pin: newUserPin }),
    });
    const result = await response.json();

    if (!response.ok) {
      setAdminMessage(result.message || "Unable to create user.");
      return;
    }

    setNewUserName("");
    setNewUserPin("");
    setAdminMessage(`${result.user.name} added.`);
    await loadAdminUsers();
  }

  async function updateAccessUser(
    id: string,
    update: { name?: string; pin?: string; active?: boolean }
  ) {
    const response = await fetch("/api/admin/users", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id, ...update }),
    });
    const result = await response.json();

    if (!response.ok) {
      setAdminMessage(result.message || "Unable to update user.");
      return;
    }

    setAdminMessage(`${result.user.name} updated.`);
    await loadAdminUsers();
  }

  async function resetUserPin(user: AdminUser) {
    const pin = window.prompt(`Enter a new 4-digit passcode for ${user.name}:`);
    if (pin === null) return;

    if (!/^\d{4}$/.test(pin)) {
      setAdminMessage("Passcode must be exactly 4 digits.");
      return;
    }

    await updateAccessUser(user.id, { pin });
  }

  async function renameAccessUser(user: AdminUser) {
    const name = window.prompt("Name:", user.name);
    if (name === null || !name.trim()) return;
    await updateAccessUser(user.id, { name: name.trim() });
  }

  async function deleteAccessUser(user: AdminUser) {
    if (!window.confirm(`Delete ${user.name}'s access?`)) return;

    const response = await fetch(
      `/api/admin/users?id=${encodeURIComponent(user.id)}`,
      { method: "DELETE" }
    );
    const result = await response.json();

    if (!response.ok) {
      setAdminMessage(result.message || "Unable to delete user.");
      return;
    }

    setAdminMessage(`${user.name} deleted.`);
    await loadAdminUsers();
  }

  async function refreshTracksFromBuiltInLIBs(inputTracks: Track[]) {
    // Keep background LIB synchronisation from creating a long serial queue.
    // Four workers is fast enough for a large library without flooding the
    // private GitHub/Vercel API routes.
    const refreshed = [...inputTracks];
    const workerCount = Math.min(4, Math.max(1, inputTracks.length));
    let nextIndex = 0;

    async function refreshOne(track: Track): Promise<Track> {
      if (integrated(track) || track.timing_map?.length || track.has_lib || track.repeat_start_ms!=null || track.repeat_mode || track.repeat_end_ms!=null) return track;
      const sourceName = track.source_name || `${track.title}.wav`;
      const windowsMap = await loadWindowsTimingMap(sourceName);
      if (!windowsMap) return track;
      const builtIn = windowsMap?.parsed;

      const libCategory = normalizeLIBCategory(builtIn?.category);
      const desired = {
        has_lib: Boolean(windowsMap),
        has_timing_map: Boolean(builtIn?.beatMap?.length),
        timing_map: builtIn?.beatMap ?? [],
        repeat_start_ms: builtIn?.repeatStartMs ?? null,
        repeat_end_ms: builtIn?.repeatEndMs ?? null,
        repeat_mode: builtIn?.repeatMode ?? null,
        lib_name: windowsMap?.libName ?? null,
        ...(libCategory ? { category: libCategory } : {}),
      };

      const changed =
        Boolean(track.has_lib) !== desired.has_lib ||
        Boolean(track.has_timing_map) !== desired.has_timing_map ||
        JSON.stringify(track.timing_map ?? []) !==
          JSON.stringify(desired.timing_map) ||
        (track.repeat_start_ms ?? null) !== desired.repeat_start_ms ||
        (track.repeat_end_ms ?? null) !== desired.repeat_end_ms ||
        (track.repeat_mode ?? null) !== desired.repeat_mode ||
        (track.lib_name ?? null) !== desired.lib_name ||
        (desired.category !== undefined && track.category !== desired.category);

      if (!changed) return { ...track, ...desired };

      try {
        return libraryTrack(await updateTrackTiming(track.id, desired));
      } catch (error) {
        console.error("Background LIB sync failed", error);
        return { ...track, ...desired };
      }
    }

    async function worker() {
      while (true) {
        const index = nextIndex++;
        if (index >= inputTracks.length) return;
        refreshed[index] = await refreshOne(inputTracks[index]);
      }
    }

    await Promise.all(
      Array.from({ length: workerCount }, () => worker())
    );

    return refreshed;
  }

  function isInterludeTrack(track: Track | null | undefined) {
    if (!track) return false;

    const title = track.title.toLowerCase();
    const category = (track.category || "").toLowerCase();

    return (
      category.includes("interlude") ||
      title.startsWith("interlude") ||
      title.includes("interlude -")
    );
  }

  async function previewMusic(track: Track) {
    try {
      if (previewTrackId === track.id && audio.current?.isPreviewPlaying()) {
        audio.current.stopPreview();
        setPreviewTrackId(null);
        return;
      }

      audio.current?.stopPreview();
      await audio.current?.playPreview(track.file_url, musicVolume / 100);
      setPreviewTrackId(track.id);
    } catch (error) {
      console.error("Preview playback failed", error);
      setPreviewTrackId(null);
      setStatus(`PREVIEW FAILED • ${musicFileName(track)}`);
    }
  }

  function saveParadeSequence() {
    const used=Array.from(new Set(sequence.filter(row=>row.track_id===placeholder.id).map(bound)));
    const playlists=used.map(m=>({files:resolveMix(m).map(musicFileName),seconds:m.seconds,name:m.name,repeat:m.repeat}));
    const entries = sequence
      .map((item) => {
        const track = lookup(item.track_id);
        if (!track) return null;
        return {
          ...(track===placeholder?{playlist:used.indexOf(bound(item))}:{}),
          track: track===placeholder?placeholder.id:musicFileName(track),
          action: item.action,
        };
      })
      .filter(
        (entry): entry is { track: string; action: TrackAction } =>
          Boolean(entry?.track)
      );

    const payload: ParadeSequenceFile = {
      type: "parade-suite-sequence",
      version: 2,
      sequence: entries,
      ...(used.length?{interlude:playlists[0],playlists}:{}),
    };

    const blob = new Blob(
      [JSON.stringify(payload, null, 2)],
      { type: "application/json" }
    );
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = "parade.parade.json";
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    URL.revokeObjectURL(url);

    setStatus(`SAVED PARADE SEQUENCE • ${entries.length} tracks`);
  }

  async function openParadeSequence(file: File | null | undefined) {
    if (!file) return;

    try {
      const raw = JSON.parse(await file.text()) as Partial<ParadeSequenceFile>;

      if (
        raw.type !== "parade-suite-sequence" ||
        raw.version !== 2 ||
        !Array.isArray(raw.sequence)
      ) {
        throw new Error(
          "This is not a Parade Suite sequence-only file (version 2)."
        );
      }

      const trackByName = new Map<string, Track>();
      for (const track of tracks) {
        const filename = musicFileName(track);
        const key = normalizedMusicFileName(filename);
        if (key && !trackByName.has(key)) {
          trackByName.set(key, track);
        }
      }

      const resolved: SequenceItem[] = [];
      const missing: string[] = [];

      const all=[...mixes];
      const imports=(Array.isArray(raw.playlists)?raw.playlists:raw.interlude?[raw.interlude]:[]).map(source=>{
        if(!Array.isArray(source.files))throw Error("Invalid playlist");
        const ids:string[]=[];
        for(const name of source.files){
          if(typeof name!=="string")continue;
          const t=trackByName.get(normalizedMusicFileName(name));
          if(t&&isInterludeTrack(t))ids.push(t.id);
          else missing.push(name);
        }
        const incoming=cleanMix({id:crypto.randomUUID(),name:source.name,seconds:source.seconds,repeat:source.repeat,ids});
        const existing=all.find(m=>m.name===incoming.name&&m.seconds===incoming.seconds&&m.repeat===incoming.repeat&&JSON.stringify(m.ids)===JSON.stringify(ids));
        if(existing)return existing;
        const base=incoming.name.slice(0,50);
        let n=2;
        while(all.some(m=>m.name===incoming.name))incoming.name=base+" ("+(n++)+")";
        all.push(incoming);
        return incoming;
      });
      if(imports.length)storeMixes(all,imports[0].id);
      for (let position = 0; position < raw.sequence.length; position += 1) {
        const entry = raw.sequence[position];
        if (!entry || typeof entry.track !== "string") continue;

        const key = normalizedMusicFileName(entry.track);
        const track = entry.track===placeholder.id?placeholder:trackByName.get(key);

        if (!track) {
          missing.push(entry.track);
          continue;
        }

        const requestedAction = entry.action;
        const actions = allowedActions(track);
        const action: TrackAction =
          requestedAction && actions.includes(requestedAction)
            ? requestedAction
            : defaultAction(track);

        resolved.push({
          id: crypto.randomUUID(),
          track_id: track.id,
          mixId:track===placeholder?imports[entry.playlist??0]?.id??mix.id:undefined,
          action,
          position: resolved.length,
        });
      }

      // Replace only the Parade Sequence. Music/library records are untouched.
      await Promise.all(sequence.map((item) => deleteUserSequenceItem(item.id)));

      const saved: SequenceItem[] = [];
      for (const item of resolved) {
        saved.push(await saveUserSequenceItem(item));
      }

      setSequence(saved);
      setSelectedIndex(saved.length ? 0 : null);

      if (missing.length) {
        setStatus(
          `PARADE LOADED • ${saved.length} ready • ${missing.length} missing: ${missing.join(", ")}`
        );
      } else {
        setStatus(`PARADE READY • ${saved.length} tracks matched automatically`);
      }
    } catch (error) {
      const message =
        error instanceof Error ? error.message : "Unable to open parade file.";
      setStatus(`OPEN PARADE FAILED • ${message}`);
    }
  }

  const [verified,mark]=useState<Record<string,string>>({});
  const reviewKey="parade-reviewed-159:"+accessUser?.id;
  useEffect(()=>{
    if(!demo&&accessUser){
      try{mark(JSON.parse(localStorage.getItem(reviewKey)||"{}")??{})}catch{mark({})}
    }
  },[reviewKey,demo]);
  function signature(t:Track){
    return JSON.stringify([t.file_url,t.source_name,t.category,t.timing_map,t.repeat_start_ms,t.repeat_end_ms,t.repeat_mode]);
  }
  const labels=useMemo(()=>new Map(tracks.map(t=>{
    const state=timingState(t);
    const label=verified[t.id]&&verified[t.id]===signature(t)?"Verified":
      state==="Standard"||/Missing|Review/.test(state)?state:
      t.timing_map?.[0]?.march&&!t.recoveredLoop?"Custom":
      integrated(t)?"Integrated":state;
    return [t.id,label];
  })),[tracks,verified]);
  const timingStatus=(t:Track)=>labels.get(t.id)??timingState(t);
  function confirmTiming(t:Track){
    const next={...verified};
    if(timingStatus(t)==="Verified")delete next[t.id];
    else{
      if(!window.confirm("Have you checked the foot timing and ending by ear? This records your review for this account on this device."))return;
      next[t.id]=signature(t);
    }
    try{localStorage.setItem(reviewKey,JSON.stringify(next));mark(next)}
    catch{window.alert("Unable to store the review on this device.")}
  }

  const filteredTracks = useMemo(() => {
    return tracks
      .filter((track) => {
        const textOk =
          !search ||
          displayMusicName(track).toLowerCase().includes(search.toLowerCase());
        const categoryOk =
          category === "All Categories" || track.category === category;
        return textOk && categoryOk && (!profileFilter||profileFor(track)===profileFilter) && (!timingFilter || timingStatus(track)===timingFilter);
      })
      .sort((a, b) =>
        displayMusicName(a).localeCompare(displayMusicName(b), undefined, {
          sensitivity: "base",
          numeric: true,
        })
      );
  }, [tracks, search, category, timingFilter, profileFilter]);

  const selected =
    selectedIndex === null ? null : sequence[selectedIndex] ?? null;

  const selectedTrack = selected
    ? lookup(selected.track_id) ?? null
    : null;

  const generic=selectedTrack===placeholder;
  const inter=isInterludeTrack(selectedTrack);
  const currentMix=generic&&selected?bound(selected):mix;
  const queue=resolveMix(currentMix);
  const upcoming=generic&&queue.length>1?queue[slot+1]??(currentMix.repeat?queue[0]:null):null;
  const [activeMix,setActiveMix]=useState<Track[]>([]);
  const [activeRow,setActiveRow]=useState("");
  const playingHere=running && selected?.id===activeRow;
  const song=running?activeMix[slot]:generic?queue[0]:inter?selectedTrack:null;
  useEffect(()=>{
    if(inter && song && !running) audio.current?.primeInterlude(song.file_url);
  },[inter,song?.file_url,running]);
  useEffect(()=>{
    if(playingHere && tab==="manager"){
      const row=document.querySelector<HTMLElement>('.mix-queue [aria-current=true]');
      if(row?.parentElement)row.parentElement.scrollTop=row.offsetTop;
    }
  },[playingHere,tab,slot]);
  const fadeEndsAndAdvances =
    selectedTrack !== null &&
    ["Fanfares", "Inspection Tunes"].includes(selectedTrack.category);

  const nextItem =
    selectedIndex !== null && selectedIndex + 1 < sequence.length
      ? sequence[selectedIndex + 1]
      : null;

  const nextTrack = nextItem
    ? lookup(nextItem.track_id) ?? null
    : null;

  const canRehearse=!!selectedTrack&&profileFor(selectedTrack)!=="Standard"&&!inter;
  const practice=!!canRehearse&&rehearsal;
  useEffect(()=>{
    if(!canRehearse)setRehearsal(false);
  },[canRehearse]);
  useEffect(()=>{
    if(demo||!accessUser||tab!=="manager")return;
    const engine=audio.current;
    engine?.primeMain(nextItem?.action!=="Interlude"?nextTrack?.file_url:undefined);
    return ()=>engine?.primeMain();
  },[demo,tab,accessUser,nextTrack?.file_url,nextItem?.action]);

  // Keep Now Playing clean: show only the sequence action itself.
  const currentActionLabel = selected ? selected.action : "";
  const currentActionClass =
    currentActionLabel === "Repeat"
      ? "action-repeat"
      : currentActionLabel === "End"
        ? "action-end"
        : currentActionLabel === "Interlude"
          ? "action-interlude"
          : "";

  function clearScheduledTimers() {
    for (const timer of scheduledTimers.current) window.clearTimeout(timer);
    scheduledTimers.current = [];
  }

  function schedule(delayMs: number, callback: () => void) {
    const timer = window.setTimeout(() => {
      scheduledTimers.current = scheduledTimers.current.filter((x) => x !== timer);
      callback();
    }, Math.max(0, delayMs));
    scheduledTimers.current.push(timer);
  }

  async function importMusic(fileList: FileList | null) {
    if (!fileList || fileList.length === 0 || uploadBusy) return;

    const files = Array.from(fileList).filter(
      (file) => !file.name.toLowerCase().endsWith(".lib")
    );
    if (!files.length) return;

    setUploadBusy(true);
    setUploadFailures([]);
    setUploadSuccesses([]);
    setUploadOverall({ done: 0, total: files.length });
    setUploadFilePercent(0);
    setStatus(`Preparing ${files.length} music file${files.length === 1 ? "" : "s"}…`);

    const successes: string[] = [];
    const failures: string[] = [];

    for (let index = 0; index < files.length; index += 1) {
      const file = files[index];
      const title = file.name.replace(/\.[^.]+$/, "");

      setUploadCurrent(file.name);
      setUploadFilePercent(0);
      setStatus(`Uploading ${index + 1} / ${files.length}: ${file.name}`);

      try {
        if (file.size > 50 * 1024 * 1024) {
          setStatus(
            `Uploading ${file.name} (${(file.size / 1024 / 1024).toFixed(1)} MB). ` +
            `Supabase Free projects cannot accept files over 50 MB.`
          );
        }

        const publicUrl = await uploadAudioFile(
          file,
          (uploadedBytes, totalBytes) => {
            const percent =
              totalBytes > 0
                ? Math.round((uploadedBytes / totalBytes) * 100)
                : 0;
            setUploadFilePercent(Math.max(0, Math.min(100, percent)));
          }
        );

        const known=libraryEntry(file.name);
        const windowsMeta = known?null:await windowsMetadataForFile(file.name);
        const windowsMap = known?null:await loadWindowsTimingMap(file.name);
        const builtIn = windowsMap?.parsed;

        const track = await createTrack({
          title: windowsMeta?.record?.title || builtIn?.title || title,
          category:
            normalizeLIBCategory(builtIn?.category) ||
            known?.category || windowsMeta?.category ||
            guessCategory(file.name),
          file_url: publicUrl,
          source_name: file.name,
          has_lib: Boolean(windowsMap),
          has_timing_map: Boolean(builtIn?.beatMap?.length),
          timing_map: builtIn?.beatMap ?? [],
          repeat_start_ms: builtIn?.repeatStartMs ?? null,
          repeat_end_ms: builtIn?.repeatEndMs ?? null,
          repeat_mode: builtIn?.repeatMode ?? null,
          lib_name: windowsMap?.libName ?? null,
        });

        setTracks((old) => [...old, libraryTrack(track)]);
        successes.push(file.name);
        setUploadSuccesses([...successes]);
      } catch (error) {
        const message =
          error instanceof Error && error.message
            ? error.message
            : "Unknown upload error";
        const failure = `${file.name} — ${message}`;
        failures.push(failure);
        setUploadFailures([...failures]);
        console.error("Music upload failed", file.name, error);
      } finally {
        setUploadOverall({ done: index + 1, total: files.length });
      }
    }

    setUploadBusy(false);
    setUploadCurrent("");
    setUploadFilePercent(0);

    if (failures.length === 0) {
      setStatus(
        `Music import complete: ${successes.length} / ${files.length} uploaded successfully.`
      );
    } else {
      setStatus(
        `Music import complete: ${successes.length} succeeded, ${failures.length} failed. See Upload Results.`
      );
    }
  }


  async function newParade() {
    for (const item of sequence) {
      await deleteUserSequenceItem(item.id);
    }
    setSequence([]);
    setSelectedIndex(null);
    setStatus("NEW PARADE");
  }

  async function clearParadeSequence() {
    for (const item of sequence) {
      await deleteUserSequenceItem(item.id);
    }
    setSequence([]);
    setSelectedIndex(null);
    setStatus("PARADE SEQUENCE CLEARED");
  }

  function selectedLibraryTrack() {
    return tracks.find((track) => track.id === selectedLibraryId) ?? null;
  }

  async function previewSelectedLibraryTrack() {
    const track = selectedLibraryTrack();
    if (!track) {
      setStatus("SELECT A MUSIC TRACK TO PREVIEW");
      return;
    }
    await previewMusic(track);
  }

  async function addSelectedLibraryTrack() {
    const track = selectedLibraryTrack();
    if (!track) {
      setStatus("SELECT A MUSIC TRACK TO ADD");
      return;
    }
    await addTrackToSequence(track);
  }

  async function deleteSelectedLibraryTrack() {
    const track = selectedLibraryTrack();
    if (!track) {
      setStatus("SELECT A MUSIC TRACK TO DELETE");
      return;
    }

    if (
      !window.confirm(
        `Delete ${musicFileName(track)} and remove it from Parade Suite?`
      )
    ) return;

    const attached = sequence.filter((item) => item.track_id === track.id);
    for (const item of attached) {
      await deleteUserSequenceItem(item.id);
    }

    await deleteTrack(track.id, track.file_url);

    setSequence((current) =>
      current
        .filter((item) => item.track_id !== track.id)
        .map((item, index) => ({ ...item, position: index }))
    );
    setTracks((current) => current.filter((item) => item.id !== track.id));
    setSelectedLibraryId(null);
    setStatus(`DELETED • ${displayMusicName(track)}`);
  }

  async function importLIBFiles(fileList: FileList | null) {
    if (!fileList?.length) return;

    let imported = 0;
    let matched = 0;
    let unmatched = 0;
    const updatedTracks = [...tracks];

    for (const file of Array.from(fileList)) {
      if (!file.name.toLowerCase().endsWith(".lib")) continue;

      const text = await file.text();
      const parsed = parseLegacyLIB(text);
      const match = pairUploadedLIBToTrack(updatedTracks, file.name, parsed);

      // Browser/Vercel cannot modify the deployed source folder at runtime.
      // Store the imported map in Parade Suite's persistent browser legacy-map
      // store; loadWindowsTimingMap checks this before the bundled folder.
      storeImportedLIB(
        match ? `${displayMusicName(match)}.lib` : file.name,
        text,
        parsed
      );

      if (match) {
        // Imported LIB metadata should update the matched music-library row as
        // well as its timing map.  Previously the browser import only persisted
        // timing fields, so changing a LIB category (for example to
        // "Interlude Music") did not update the Music Library UI.
        const importedCategory = normalizeLIBCategory(parsed.category);

        const patch = {
          has_lib: true,
          has_timing_map: parsed.beatMap.length > 0,
          timing_map: parsed.beatMap,
          repeat_start_ms:
            parsed.repeatStartMs ??
            legacyRepeatStartFromBeatMap(parsed.beatMap),
          repeat_end_ms: parsed.repeatEndMs ?? null,
          repeat_mode: parsed.repeatMode ?? null,
          lib_name: `${displayMusicName(match)}.lib`,
          ...(importedCategory ? { category: importedCategory } : {}),
        };

        try {
          const updated = await updateTrackTiming(match.id, patch);
          const index = updatedTracks.findIndex((x) => x.id === match.id);
          if (index >= 0) updatedTracks[index] = updated;
        } catch {
          const index = updatedTracks.findIndex((x) => x.id === match.id);
          if (index >= 0) {
            updatedTracks[index] = { ...updatedTracks[index], ...patch };
          }
        }
        matched += 1;
      } else {
        unmatched += 1;
      }

      imported += 1;
    }

    setTracks(updatedTracks.map(libraryTrack));
    setStatus(
      `IMPORTED ${imported} LIB MAP(S) • ${matched} matched • ${unmatched} stored by filename`
    );
  }

  async function removeSelectedSequenceRow() {
    if (selectedIndex === null) return;
    await removeItem(selectedIndex);
  }

  async function addTrackToSequence(track: Track) {
    const item = await saveUserSequenceItem({
      id: crypto.randomUUID(),
      track_id: track.id,
      mixId: track===placeholder?mix.id:undefined,
      action: defaultAction(track),
      position: sequence.length,
    });

    setSequence((old) => [...old, item]);
    if (selectedIndex === null) setSelectedIndex(0);
  }

  async function changeAction(item: SequenceItem, action: TrackAction) {
    const updated = { ...item, action };
    setSequence((old) => old.map((x) => x.id === item.id ? updated : x));
    await saveUserSequenceItem(updated);
  }

  async function removeItem(index: number) {
    const item = sequence[index];
    await deleteUserSequenceItem(item.id);

    const next = sequence
      .filter((_, i) => i !== index)
      .map((x, i) => ({ ...x, position: i }));

    setSequence(next);
    for (const x of next) await saveUserSequenceItem(x);

    if (!next.length) setSelectedIndex(null);
    else setSelectedIndex(Math.min(selectedIndex ?? 0, next.length - 1));
  }

  async function reorder(from: number, to: number) {
    if (from === to) return;

    const next = [...sequence];
    const [moved] = next.splice(from, 1);
    next.splice(to, 0, moved);

    const normalized = next.map((x, i) => ({ ...x, position: i }));
    setSequence(normalized);

    for (const item of normalized) await saveUserSequenceItem(item);
    setSelectedIndex(to);
  }

  function resetCueDisplay(){
    manualLoading.current=null;
    manualUntil.current=0;
    setCueAt(0);
    setActiveButtons(old=>new Set([...old].filter(k=>!k.endsWith("Cue"))));
  }
  async function playIndex(index:number){
    setNotice("");
    try{await startRow(index)}
    catch{
      if(!audio.current?.isMainPlaying()){
        setNotice("Unable to start audio. Check the recording and press Play to retry.");
        setSyncStatus("Audio unavailable");
      }
    }
  }
  async function startRow(index: number) {
    const item = sequence[index];
    const track = item ? lookup(item.track_id) : null;
    if (!item || !track) return;

    setSelectedIndex(index);

    if (item.action === "Interlude") {
      setStatus("INTERLUDE LOADED • use Play / Loop");
      return;
    }

    clearScheduledTimers();
    resetCueDisplay();
    pendingEndingRef.current=false;
    const playback=++endingGeneration.current;
    audio.current?.cancelEndingCue();
    setEndingQueued(false);
    setEndingAction(null);
    audio.current?.setRepeatSuppressed(false);

    const sourceName = track.source_name || `${track.title}.wav`;
    const isKnights =
      normalizeTrackName(sourceName) ===
      normalizeTrackName("Knights of St John.wav");

    // Fast playback path:
    // Background startup sync already stores the resolved LIB beat map on the
    // track. Use that immediately instead of making Play wait for a private
    // GitHub/Vercel request. Only fetch a LIB here when timing metadata is
    // genuinely missing.
    const storedBeatMap = track.timing_map ?? [];
    const needsRuntimeLIB = !integrated(track) && !slowGrid(track) && !isKnights && storedBeatMap.length === 0 && track.repeat_start_ms==null && track.repeat_end_ms==null && !track.repeat_mode;

    const runtimeLIB = needsRuntimeLIB
      ? await loadWindowsTimingMap(sourceName)
      : null;

    if(playback!==endingGeneration.current)return;
    const runtimeBeatMap =
      storedBeatMap.length
        ? storedBeatMap
        : runtimeLIB?.parsed.beatMap?.length
          ? runtimeLIB.parsed.beatMap
          : [];

    const runtimeRepeatStart = isKnights || track.repeat_start_ms != null
      ? repeatStartMsForTrack(track)
      : runtimeLIB?.parsed.repeatStartMs ?? legacyRepeatStartFromBeatMap(runtimeBeatMap);

    const runtimeRepeatEnd = isKnights
      ? track.repeat_end_ms
      : runtimeLIB?.parsed.repeatEndMs ?? track.repeat_end_ms ?? null;

    const runtimeRepeatMode = isKnights
      ? track.repeat_mode
      : runtimeLIB?.parsed.repeatMode ?? track.repeat_mode ?? null;

    activeMusic.current=track;
    const expectedDuration=track.timing_map?.[0]?.march?.duration??integrated(track)?.duration;
    await audio.current?.playMain(track.file_url, {
      expectedDuration,
      action: item.action,
      repeatStartMs: runtimeRepeatStart,
      repeatEndMs: runtimeRepeatEnd,
      repeatMode: runtimeRepeatMode,
      beatMap: runtimeBeatMap,
      onNaturalEnd: () => {
        if(practice&&!pendingEndingRef.current){audio.current?.stopMain();return}
        handleNaturalEnd(index);
      },
    });
    if(playback!==endingGeneration.current)return;

    setStatus(`Sequence action: ${item.action.toUpperCase()}`);

    const playedDuration=audio.current?.getMainDurationMs();
    if(expectedDuration && playedDuration && Math.abs(playedDuration-expectedDuration)>180){
      setSyncStatus("Recording length differs • check Set Timing before using cues");
      return;
    }
    const slow=slowGrid(track);
    if(slow){
      setSyncStatus("Slow March • "+slow[1].length+" counts • repeat from "+(runtimeRepeatStart/1000).toFixed(3)+"s");
    } else if (runtimeBeatMap.length) {
      setSyncStatus(
        `Beat Sync: ACTIVE • ${
          isKnights
            ? (track.lib_name || "Knights custom timing")
            : (runtimeLIB?.libName || timingSource(track) || timingStatus(track))
        } • ${runtimeBeatMap.length} timing markers • repeat from ${(runtimeRepeatStart / 1000).toFixed(2)}s`
      );
    } else {
      setSyncStatus("Beat Sync: no cue map • audio playback only");
    }
  }

  async function playSelected() {
    if(endingQueued||pendingEndingRef.current||preparing.current||stopping || (inter && audio.current?.isInterludePlaying()))return;
    audio.current?.stopPreview();setPreviewTrackId(null);

    try {
      if (selectedTrack && isInterludeTrack(selectedTrack)) {
        await playInterlude();
        return;
      }

      if (selectedIndex === null) {
          return;
      }

      // Do not make the operator wait for cue WAVs to decode before the
      // parade music starts. Cue preparation can finish in parallel.
      void audio.current?.prepareCueAudio();
      await playIndex(selectedIndex);
    } catch (error) {
      setNotice("Playback failed. Press Play to retry.");
    }
  }

  function handleNaturalEnd(index: number) {
    if(pendingEndingRef.current)return;
    const item = sequence[index];
    if (!item) return;

    if (item.action === "End") {
      resetCueDisplay();
      audio.current?.stopMain();

      if (index + 1 < sequence.length) {
        setSelectedIndex(index + 1);
        const next = sequence[index + 1];
        setStatus(
          next.action === "Interlude"
            ? "PREVIOUS SONG ENDED • interlude loaded • use Interlude Play / Loop"
            : "PREVIOUS SONG ENDED • next track selected • press Play when ready"
        );
      } else {
        setStatus("PARADE MUSIC ENDED");
      }
    }
  }

  async function scheduleManualCue(kind: "single" | "double" | "doubleDouble") {
    const engine = audio.current;
    if (!engine) return;

    if(engine.isMainPlaying() && activeMusic.current?.id!==selectedTrack?.id){
      setSyncStatus("Select the playing track to cue it");return;
    }
    const mapped=!!selectedTrack&&profileFor(selectedTrack)!=="Standard";
    if(mapped&&(pendingEndingRef.current||preparing.current||manualLoading.current!==null||performance.now()<manualUntil.current))return;
    if(mapped){
      setNotice("");
      manualLoading.current=endingGeneration.current;
    }
    if(mapped)manualUntil.current=performance.now()+220;
    const buttonName =
      kind === "single"
        ? "singleCue"
        : kind === "double"
          ? "doubleCue"
          : "doubleDoubleCue";
    setButtonActive(buttonName, true);

    const requestGeneration = endingGeneration.current;
    try{await engine.prepareCueAudio(kind==="single"?"Single Beat.wav":kind==="double"?"Double Beat.wav":"2x Double Beat.wav")}
    catch{setButtonActive(buttonName,false);setNotice("Cue unavailable. Run Audio check and retry.");return}
    finally{if(mapped&&manualLoading.current===requestGeneration)manualLoading.current=null}
    if (requestGeneration !== endingGeneration.current) {
      setButtonActive(buttonName, false);
      return;
    }

    const files = kind === "doubleDouble" ? ["2x Double Beat.wav#1","2x Double Beat.wav#2"] : [kind === "single" ? "Single Beat.wav" : "Double Beat.wav"];
    const level = getSelectedTrackCueDuckLevel(selectedTrack);
    const playing = engine.isMainPlaying();
    const beatMap = selectedTrack?.timing_map ?? [];
    const position = playing ? engine.getMainPositionMs() : 0;
    let targets = [position+5,position+956];
    const fast = playing && selectedTrack && profileFor(selectedTrack)==="Fast March";
    const slow=playing&&selectedTrack?slowGrid(selectedTrack):undefined;
    if(playing&&selectedTrack&&profileFor(selectedTrack)==="Slow March"&&!slow){
      setSyncStatus("Missing slow counts • use Set Timing");
      setButtonActive(buttonName,false);return;
    }
    if(slow){
      const grid=slowTargets(slow,position,engine.getMainDurationMs(),files.length,engine.manualLoop());
      if(!grid?.length){
        setSyncStatus(grid?"No complete slow cue left":"Check recording • Slow March duration mismatch");
        setButtonActive(buttonName,false);return;
      }
      targets=grid;
    }else if (fast && selectedTrack) {
      const grid = leftSteps(selectedTrack.title, selectedTrack.source_name ?? "", position,
                             engine.getMainDurationMs(), files.length, engine.manualLoop(), beatMap[0]?.march ? marchSteps(beatMap[0].march) : undefined);
      if (!grid?.length) {
        setSyncStatus(grid ? "No complete LEFT cue left before the end" : "Check recording • LEFT timing unavailable");
        setButtonActive(buttonName,false);
        return;
      }
      targets = grid;
    } else if (playing && beatMap.length) {
      const boundary = nextPhraseBoundaryMs(beatMap,position,250) ?? nextQuantizedBeatMs(beatMap,position,120);
      if (boundary !== null) {
        const step = Math.max(1,beatContextForPosition(beatMap,boundary)?.full_ms ?? 500);
        const first = Math.max(position+5,boundary-40-(isNcdccTrack(selectedTrack) ? step : 0));
        targets = [first, first+2*step];
      }
    }
    const target = targets[0];
    if(mapped&&playing){
      manualUntil.current=performance.now()+targets[files.length-1]-position+60;
      setCueAt(manualUntil.current);
    }
    const lastCueDelay = targets[files.length-1]-position-5;
    // The two parts retain the original intra-pair spacing and 5 ms of pre-roll.
    await Promise.all(files.map(async (file,i)=>{
      const delay = Math.max(0,targets[i]-position-5);
      const due = performance.now()+delay;
      if (!(await engine.scheduleCueFile(file,delay,950,level)) && requestGeneration === endingGeneration.current) {
        schedule(Math.max(0,due-performance.now()),()=>void engine.playCueFile(file,950,level));
      }
    }));
    if (requestGeneration !== endingGeneration.current) {
      setButtonActive(buttonName,false);
      return;
    }
    if(mapped&&playing){
      const until=manualUntil.current;
      setSyncStatus((kind==="single"?"Single Beat":kind==="double"?"Double Beat":"2x Double Beat")+" queued");
      schedule(Math.max(0,until-performance.now()),()=>{
        if(manualUntil.current===until){
          setCueAt(0);
          setSyncStatus(slow?"Slow count sync active":"LEFT sync active");
        }
        setButtonActive(buttonName,false);
      });
      return;
    }
    setSyncStatus(playing ? `${fast ? "LEFT" : slow?"Slow LEFT":"Beat Sync"} • ${kind === "doubleDouble" ? "2x Double" : kind === "double" ? "Double" : "Single"} in ${((target-position)/1000).toFixed(2)}s` : "Cue played immediately");

    window.setTimeout(
      () => setButtonActive(buttonName, false),
      Math.max(250, lastCueDelay + 1050)
    );
  }

  async function requestMusicalEnding(action: "end" | "next") {
    if(!selectedTrack||profileFor(selectedTrack)==="Standard")return queueEnding(action);
    if(preparing.current||pendingEndingRef.current)return;
    if(manualLoading.current!==null||performance.now()<manualUntil.current){setNotice("Drum cue pending. Press again after the beat.");return}
    setNotice("");
    preparing.current=true;
    try{await queueEnding(action)}finally{preparing.current=false}
  }

  async function queueEnding(action:"end"|"next"){
    const actionButtonName = action === "end" ? "end" : "nextSong";
    setEndingAction(action);
    const engine = audio.current;

    // Interlude End Song intentionally behaves like the Interlude Stop button:
    // fade to silence over 5 seconds, stop, reset to Default %, then select
    // the next playlist item without auto-playing it.
    if (
      action === "end" &&
      engine &&
      selectedIndex !== null &&
      selectedTrack &&
      isInterludeTrack(selectedTrack)
    ) {
      void stopInterlude("end");
      return;
    }

    if(engine?.isMainPlaying() && activeMusic.current?.id!==selectedTrack?.id){
      setSyncStatus("Select the playing track to end it");setEndingAction(null);return;
    }
    const initialGeneration = endingGeneration.current;
    if(engine&&selectedTrack&&profileFor(selectedTrack)==="Slow March"){
      await Promise.all(["Double Beat.wav","Single Beat.wav"].map(f=>engine.prepareCueAudio(f)));
    }else if (engine) await engine.prepareCueAudio(selectedTrack && /^(new )?knights of st john$/.test(normalizeTrackName(selectedTrack.title))?"knights_ending_beat.wav":"Ending Beat.wav");
    if (initialGeneration !== endingGeneration.current) return;

    if (
      !engine ||
      !engine.isMainPlaying() ||
      selectedIndex === null ||
      !selectedTrack
    ) {
      setEndingAction(null);
      return;
    }

    const usesSlowMarchEndingSpacing =
      profileFor(selectedTrack)==="Slow March";

    const slow=slowGrid(selectedTrack);
    if(usesSlowMarchEndingSpacing&&!slow){
      setSyncStatus("Missing slow counts • use Set Timing");
      setEndingAction(null);return;
    }
    let beatMap = selectedTrack.timing_map ?? [];
    if (!beatMap.length && !slow) {
      const legacy = await loadWindowsTimingMap(musicFileName(selectedTrack)).catch(()=>null);
      beatMap = legacy?.parsed.beatMap ?? [];
    }
    if (!beatMap.length && !slow) {
      setSyncStatus("No ending map available");
      setStatus(
        "Beat map required • this track has no matching timing map, so Parade Suite cannot perform a beat-synchronised ending."
      );
      setEndingAction(null);
      return;
    }

    if (initialGeneration !== endingGeneration.current) return;
    const position = engine.getMainPositionMs();
    const fastEnding = profileFor(selectedTrack)==="Fast March" && !isNcdccTrack(selectedTrack)
      && !normalizeTrackName(selectedTrack.title).includes("knights of st john");
    const map=fastEnding ? (beatMap[0]?.march ? marchSteps(beatMap[0].march) : recording(selectedTrack)) : null;
    const duration=engine.getMainDurationMs();
    const expectedDuration=map?.[0]??beatMap[0]?.march?.duration??integrated(selectedTrack)?.duration;
    if(expectedDuration && (!duration || Math.abs(expectedDuration-duration)>180)){
      setSyncStatus("Check recording • ending timing does not match duration");
      setEndingAction(null);
      return;
    }
    const left=map?.[1];
    if(left) beatMap=endingGrid(beatMap,left,selectedTrack.title);
    const ending=slow?slowEnding(slow,position,duration):undefined;
    if(slow&&!ending?.length){
      setSyncStatus(ending?"No fourth count remaining • wait for repeat or use Fade":"Check recording • Slow March duration mismatch");
      setEndingAction(null);return;
    }
    let target = ending?.[0]??nextPhraseBoundaryMs(beatMap, position, 500);
    if (target === null) {
      target = left ? left.find(t=>t>=position+250)??null : nextQuantizedBeatMs(beatMap, position, 250);
    }
    if(target===null&&left)setSyncStatus("No LEFT step left for an ending");
    if (target === null) {
      setEndingAction(null);
      return;
    }

    if (ending?.length) {
      const cueStart = Math.max(position, target - 5);
      const delay = Math.max(0, cueStart - position);
      const requestIndex = selectedIndex;
      const generation = ++endingGeneration.current;
      const duckLevel = getSelectedTrackEndingDuckLevel(selectedTrack);

      clearScheduledTimers();
      setEndingQueued(true);
      pendingEndingRef.current = true;
      engine.setRepeatSuppressed(true);

      setStatus(
        `SLOW/INSPECTION FULL ENDING QUEUED • ${
          action === "end" ? "STOP" : "START NEXT SONG"
        } after final Single Beat`
      );
      setSyncStatus(`Ending on RIGHT · count 4 · ${(target/1000).toFixed(3)} s`);
      const scheduledEndingCues=slowPattern(ending);
      const due=performance.now()+delay;
      void engine
        .scheduleWindowsTimedCueSequence(scheduledEndingCues, delay, duckLevel)
        .then((scheduledOk) => {
          if (scheduledOk || generation !== endingGeneration.current) return;

          // Conservative fallback only when WebAudio scheduling is unavailable.
          // Use one persistent cue channel so later cues replace earlier cues,
          // matching Windows rather than overlapping separate audio elements.
          for (const cue of scheduledEndingCues) {
            const cueDelay = due-performance.now()+cue.offsetMs;
            schedule(cueDelay, () => {
              if (generation !== endingGeneration.current) return;
              void engine.playCueFile(cue.filename, 950, duckLevel);
            });
          }
        });

      schedule(delay + scheduledEndingCues[4].offsetMs + 1100, () => {
        if (generation !== endingGeneration.current) return;

        engine.hardStopMain();
        pendingEndingRef.current = false;
        setEndingQueued(false);
        setEndingAction(null);

        setSyncStatus(practice?"Rehearsal complete • press Play to repeat":"Ending complete");
        if(practice)return;
        if (action === "next" && requestIndex + 1 < sequence.length) {
          setStatus("CURRENT SONG ENDED • starting next track");
          schedule(220, () => void playIndex(requestIndex + 1));
          return;
        }

        if (action === "end") {
          if (requestIndex + 1 < sequence.length) {
            const nextIndex = requestIndex + 1;
            setSelectedIndex(nextIndex);
            const next = sequence[nextIndex];
            setStatus(
              next.action === "Interlude"
                ? "SONG ENDED • next Interlude selected • use Interlude Play / Loop"
                : "SONG ENDED • next track selected • press Play when ready"
            );
          } else {
            setStatus("SONG ENDED • end of playlist");
          }
        }
      });
      return;
    }

    const endingRow = beatContextForPosition(beatMap, target);
    const endingFullInterval = Math.max(1, endingRow?.full_ms ?? 500);
    const fitted = fastEnding ? engine.prepareFittedEnding(endingFullInterval,left?endingOffsets(left,target,endingFullInterval):undefined) : null;
    const endingLeadMs = (fitted ? preRoll : 110) + (isNcdccTrack(selectedTrack) ? endingFullInterval : 0);
    const cueStart = Math.max(position, target - endingLeadMs);
    const delay = Math.max(0, cueStart - position);

    const requestIndex = selectedIndex;
    const generation = ++endingGeneration.current;
    engine.cancelEndingCue();

    clearScheduledTimers();
    setEndingQueued(true);
    pendingEndingRef.current = true;
    engine.setRepeatSuppressed(true);

    const isKnights = /^(new )?knights of st john$/.test(normalizeTrackName(selectedTrack.title));
    const endingDuckLevel = getSelectedTrackEndingDuckLevel(selectedTrack);

    setStatus(
      `${isKnights ? "KNIGHTS ENDING" : "ORIGINAL ENDING"} QUEUED • ${
        action === "end" ? "STOP" : "START NEXT SONG"
      } when Ending Beat finishes`
    );

    setSyncStatus(
      `Ending sync: sequence starts at ${(cueStart / 1000).toFixed(2)}s • target phrase ${(target / 1000).toFixed(2)}s`
    );

    const finishAfterAudio = async () => {
        if (generation !== endingGeneration.current) return;
        if (fitted) {
          await engine.playFittedEnding(fitted, cueStart, endingDuckLevel);
        } else {
          await engine.playEndingCue(isKnights, endingDuckLevel);
        }

        if (generation !== endingGeneration.current) return;

        engine.hardStopMain();
        pendingEndingRef.current = false;
        setEndingQueued(false);
        setEndingAction(null);
  
        if(practice){setSyncStatus("Rehearsal complete • press Play to repeat");return}
        if (action === "next" && requestIndex + 1 < sequence.length) {
          setStatus("CURRENT SONG ENDED • starting next track");
          schedule(220, () => void playIndex(requestIndex + 1));
          return;
        }

        if (action === "end") {
          if (requestIndex + 1 < sequence.length) {
            const nextIndex = requestIndex + 1;
            setSelectedIndex(nextIndex);

            const next = sequence[nextIndex];
            setStatus(
              next.action === "Interlude"
                ? "SONG ENDED • next Interlude selected • use Interlude Play / Loop"
                : "SONG ENDED • next track selected • press Play when ready"
            );
          } else {
            setStatus("SONG ENDED • end of playlist");
          }
        }
    };
    if (fitted) void finishAfterAudio();
    else schedule(delay, () => void finishAfterAudio());

    // Same Windows fallback watchdog: 12 s after cue delay.
    schedule(delay + 12000, () => {
      if (
        generation === endingGeneration.current &&
        pendingEndingRef.current
      ) {
        pendingEndingRef.current = false;
        engine.hardStopMain();
        setEndingQueued(false);
        setEndingAction(null);
        }
    });
  }

  function cancelEnding() {
    resetCueDisplay();
    endingGeneration.current += 1;
    pendingEndingRef.current = false;
    clearScheduledTimers();
    setEndingQueued(false);
    setEndingAction(null);
    audio.current?.cancelEndingCue();
    audio.current?.setRepeatSuppressed(false);
    setStatus("Ending cancelled");
  }

  async function stopSelected() {

    if (selectedTrack && isInterludeTrack(selectedTrack)) {
      if(running&&!playingHere){setSelectedIndex(sequence.findIndex(row=>row.id===activeRow));return}
      await stopInterlude("stop");
      return;
    }

    cancelEnding();
    setNotice("");
    setSyncStatus("Beat Sync: waiting for track");
    audio.current?.stopMain();
    setStatus("STOPPED");
  }

  async function fadeSelected() {
    setButtonActive("fade", true);

    if (selectedTrack && isInterludeTrack(selectedTrack)) {
      if (!audio.current?.isInterludePlaying()) {
        setStatus("INTERLUDE NOT PLAYING");
        setButtonActive("fade", false);
        return;
      }

      const targetPercent = Math.max(
        0,
        Math.min(100, interludeFadeTarget)
      );
      setStatus(`INTERLUDE FADING TO ${targetPercent}% • 5 seconds`);
      await audio.current.fadeInterludeToLevel(
        targetPercent / 100,
        5000,
        (value) => setInterludeLive(Math.round(value * 100))
      );
      setInterludeLive(targetPercent);
      setStatus(`INTERLUDE AT ${targetPercent}%`);
      setButtonActive("fade", false);
      return;
    }

    const startIndex = selectedIndex;
    const shouldAdvance =
      selectedTrack !== null &&
      ["Fanfares", "Inspection Tunes"].includes(selectedTrack.category);

    resetCueDisplay();
    pendingEndingRef.current=false;
    setEndingAction(null);
    clearScheduledTimers();
    endingGeneration.current += 1;
    audio.current?.cancelEndingCue();
    setEndingQueued(false);
    audio.current?.setRepeatSuppressed(true);

    setStatus(
      shouldAdvance
        ? "FADE END SONG • 5 seconds"
        : "MUSIC FADING TO 0% • 5 seconds"
    );

    await audio.current?.fadeMainToStop(5000);
    audio.current?.setRepeatSuppressed(false);

    if (
      shouldAdvance &&
      startIndex !== null &&
      startIndex + 1 < sequence.length
    ) {
      setSelectedIndex(startIndex + 1);
      setStatus("FADE END SONG COMPLETE • next track selected");
    } else {
      setStatus(
        shouldAdvance
          ? "FADE END SONG COMPLETE • end of playlist"
          : "FADED OUT • stopped"
      );
    }

    setButtonActive("fade", false);
  }

  async function restoreInterludeDefault() {
    setButtonActive("restore", true);

    if (!selectedTrack || !isInterludeTrack(selectedTrack)) {
      setStatus("SELECT AN INTERLUDE TRACK");
      setButtonActive("restore", false);
      return;
    }

    const target = interludeDefault / 100;
    setStatus(`INTERLUDE RESTORING TO ${interludeDefault}% • 5 seconds`);
    await audio.current?.restoreInterludeVolume(
      target,
      5000,
      (value) => setInterludeLive(Math.round(value * 100))
    );
    setInterludeLive(interludeDefault);
    setStatus(`INTERLUDE RESTORED TO ${interludeDefault}%`);
    setButtonActive("restore", false);
  }

  async function playInterlude(start=0) {
    if (!selectedTrack || !isInterludeTrack(selectedTrack)) {
      setStatus("SELECT AN INTERLUDE TRACK FROM THE PLAYLIST");
      return;
    }

    try {
      if(stopping)return;
      const list=generic?queue:[selectedTrack];
      if(!list[start]){setStatus("ADD TRACKS IN INTERLUDE EDITOR");return}
      audio.current?.stopPreview();setPreviewTrackId(null);
      setInterludeLive(interludeDefault);
      singlePass.current=generic&&!currentMix.repeat;
      setActiveMix(list);setActiveRow(selected?.id??"");
      setSlot(start);
      await audio.current?.playInterlude(list[start].file_url,interludeDefault/100,
        list.map(t=>t.file_url),currentMix.seconds,start,!generic||currentMix.repeat);
      setRunning(true);
      setStatus("INTERLUDE PLAYING • LOOP ACTIVE");
    } catch (error) {
      console.error("Interlude playback failed", error);
      setStatus("INTERLUDE PLAYBACK FAILED");
    }
  }

  async function stopInterlude(origin: "stop" | "end" = "stop") {
    const currentIndex = selectedIndex;

    if (currentIndex === null) {
      setEndingAction(null);
      setStatus("NO PLAYLIST TRACK SELECTED");
      return;
    }

    if (!audio.current?.isInterludePlaying()) {
      // End Song is no longer active once the Interlude is already stopped.
      setEndingAction(null);

      // Even if the Interlude has already stopped, End Song / Stop should
      // still prepare the next playlist item.
      if (currentIndex + 1 < sequence.length) {
        const nextIndex = currentIndex + 1;
        setSelectedIndex(nextIndex);
        setStatus(
          "INTERLUDE STOPPED • next track selected • press Play when ready"
        );
      } else {
        setStatus("INTERLUDE STOPPED • end of playlist");
      }
      return;
    }

    if(stopping)return;
    singlePass.current=false;
    setStopping(true);
    setStatus("INTERLUDE FADING • 5 seconds");

    // Capture the playlist position before the asynchronous 5-second fade.
    // This prevents a stale React state value from stopping the next-row move.
    await audio.current.fadeInterludeToStop(
      5000,
      (value) => setInterludeLive(Math.round(value * 100)),
      interludeDefault / 100
    );

    setStopping(false);setRunning(false);setSlot(0);
    // The End Song action is complete as soon as the 5-second fade has
    // reached 0%, the Interlude is stopped, and the track is reset to 00:00.
    // The separate 2-second muted/default-volume reset may continue in the
    // audio engine, but the button should no longer stay illuminated.
    setEndingAction(null);

    if (currentIndex + 1 < sequence.length) {
      const nextIndex = currentIndex + 1;
      setSelectedIndex(nextIndex);
      setStatus(
        "INTERLUDE STOPPED • next track selected • press Play when ready"
      );
    } else {
      setStatus("INTERLUDE STOPPED • end of playlist");
    }

  }

  if (!authChecked) {
    return (
      <main className="access-shell">
        <div className="access-card">
          <h1>Parade Suite <small>{version}</small></h1>
          <p className="hint">Checking access…</p>
        </div>
      </main>
    );
  }

  if (!accessUser) {
    return (
      <main className="access-shell">
        <form className="access-card" onSubmit={submitPasscode}>
          <h1>Parade Suite <small>{version}</small></h1>
          <p>Enter your 4-digit passcode</p>

          <input
            className="pin-input"
            inputMode="numeric"
            pattern="[0-9]*"
            autoComplete="one-time-code"
            maxLength={4}
            value={loginPin}
            onChange={(e) =>
              setLoginPin(e.target.value.replace(/\D/g, "").slice(0, 4))
            }
            autoFocus
            aria-label="4-digit passcode"
          />

          <button
            className="button primary access-button"
            type="submit"
            disabled={loginBusy || loginPin.length !== 4}
          >
            {loginBusy ? "Checking…" : "Unlock"}
          </button>

          {loginMessage && (
            <div className="access-error">{loginMessage}</div>
          )}
        </form>
      </main>
    );
  }

  return (
    <main className="app-shell windows-parity">
      {calibrating && <MarchTiming track={calibrating} verified={timingStatus(calibrating)==="Verified"} verify={()=>confirmTiming(calibrating)} close={()=>setCalibrating(null)}
        save={async patch=>{
          const updated=libraryTrack(await updateTrackTiming(calibrating.id,patch));
          setTracks(current=>current.map(t=>t.id===updated.id?updated:t));
          setStatus(("timing_map" in patch?"Cue timing":"Repeat settings")+" saved • "+updated.title);
        }}/>}
      {help==="guide"&&!demo&&<Guidebook start={tab==="manager"&&inter?"interlude":tab}
        close={()=>setHelp(null)} render={chapter=><Workspace key={chapter} demo={chapter}/>}/>}
      {help==="about"&&<About close={()=>setHelp(null)} open={()=>setHelp("guide")}/>}
      {!demo&&<>
      <header className="windows-menubar">
        <div className="windows-file-actions">
          <strong className="suite-brand">
            <svg width="27" height="27" viewBox="0 0 28 28" aria-hidden="true">
              <circle cx="14" cy="14" r="14" fill="var(--accent)" />
              <path d="M6 13v3m4-7v11m4-14v16m4-12v9m4-7v4" stroke="var(--bg)" strokeWidth="2" strokeLinecap="round"/>
            </svg>
            Parade Suite <small>{version}</small>
          </strong>
          <button onClick={() => void newParade()}>New</button>
          <button onClick={() => paradeFileInput.current?.click()}>Open</button>
          <button onClick={saveParadeSequence}>Save</button>
          <button onClick={()=>setHelp("about")}>About</button>
          <button onClick={()=>setHelp("guide")}>Guidebook</button>
        </div>

        <div className="web-account-actions">
          <span>{accessUser.name}</span>
          {accessUser.role === "admin" && (
            <button onClick={() => void openAdmin()}>Admin</button>
          )}
          <button onClick={() => void logout()}>Log Out</button>
        </div>
      </header>

      <input
        ref={paradeFileInput}
        hidden
        type="file"
        accept=".json,.parade.json,application/json"
        onChange={(e) => {
          void openParadeSequence(e.target.files?.[0]);
          e.currentTarget.value = "";
        }}
      />

      <input
        ref={libFileInput}
        hidden
        multiple
        type="file"
        accept=".lib"
        onChange={(e) => {
          void importLIBFiles(e.target.files);
          e.currentTarget.value = "";
        }}
      />

      <nav className="windows-tabs">
        <button
          className={tab === "editor" ? "active" : ""}
          onClick={() => setTab("editor")}
        >
          Editor
        </button>
        <button
          className={tab==="mix"?"active":""} onClick={()=>setTab("mix")}>Interlude Editor</button>
        <button
          className={tab === "manager" ? "active" : ""}
          onClick={() => setTab("manager")}
        >
          Manager
        </button>
      </nav>
      </>}

      {tab === "editor" ? (
        <section className="windows-editor">
          <div className="windows-title-row">
            <h1>Parade Editor</h1>
            <div className="windows-import-actions">
              <label className={`win-btn ${uploadBusy ? "disabled" : ""}`}>
                {uploadBusy ? "Uploading…" : "+ Import Music"}
                <input
                  hidden
                  multiple
                  type="file"
                  accept="audio/*,.wav,.mp3,.mp4,.m4a,.flac,.ogg"
                  disabled={uploadBusy}
                  onChange={(e) => {
                    void importMusic(e.target.files);
                    e.currentTarget.value = "";
                  }}
                />
              </label>
              <button onClick={() => libFileInput.current?.click()}>
                + Import LIB
              </button>
            </div>
          </div>

          {(uploadBusy || uploadSuccesses.length > 0 || uploadFailures.length > 0) && (
            <div className="upload-results windows-upload-results">
              <div className="upload-results-header">
                <strong>Upload Results</strong>
                <span className="hint">
                  {uploadOverall.done} / {uploadOverall.total || uploadSuccesses.length + uploadFailures.length}
                </span>
              </div>
              {uploadBusy && uploadCurrent && (
                <>
                  <div className="upload-current">{uploadCurrent}</div>
                  <div className="upload-progress-track">
                    <div
                      className="upload-progress-fill"
                      style={{ width: `${uploadFilePercent}%` }}
                    />
                  </div>
                </>
              )}
            </div>
          )}

          <div className="windows-editor-main">
            <section className="windows-library-pane">
              <label>Music Library</label>
              <input
                className="windows-input"
                placeholder="Search music track..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
              <select
                className="windows-input windows-category-select"
                value={category}
                onChange={(e) => setCategory(e.target.value)}
              >
                <option>All Categories</option>
                {CATEGORIES.map((item) => (
                  <option key={item}>{item}</option>
                ))}
              </select>

              <div className="timing-filters">
              <select className="windows-input" aria-label="Filter by timing profile" value={profileFilter} onChange={e=>setProfileFilter(e.target.value)}>
               <option value="">All profiles</option>
               {["Fast March","Slow March","Standard"].map(label=><option key={label} value={label}>{label} ({tracks.filter(t=>profileFor(t)===label).length})</option>)}
              </select>
              <select className="windows-input" value={timingFilter} aria-label="Filter by cue timing" onChange={e=>setTimingFilter(e.target.value)}>
                <option value="">All cue timings ({tracks.length})</option>
                {Array.from(new Set(tracks.map(timingStatus))).sort().map(label=>
                  <option key={label} value={label}>{label} ({tracks.filter(t=>timingStatus(t)===label).length})</option>)}
              </select>
              </div>
              <div className="windows-library-list">
                {filteredTracks.map((track) => (
                  <button
                    type="button"
                    key={track.id}
                    className={`windows-library-item ${
                      selectedLibraryId === track.id ? "selected" : ""
                    }`}
                    onClick={() => setSelectedLibraryId(track.id)}
                    onDoubleClick={() => void previewMusic(track)}
                  >
                    <TrackIcon track={track} />
                    <span className="windows-library-copy">
                      <strong>{displayMusicName(track)}</strong>
                      <small>{track.category}{track.category!==profileFor(track)&&profileFor(track)!=="Standard"?" · "+profileFor(track):""}</small>
                      {track.category!=="Interlude Music"&&<small className="loop-caption">{loopLabel(track)}{timingSource(track)&&timingSource(track)!==timingStatus(track)?" · "+timingSource(track):""}</small>}
                    </span>
                    <span className="timing-label" data-timing={timingStatus(track)} data-warn={/Review|Missing/.test(timingStatus(track))}>
                      {timingStatus(track)}
                    </span>
                  </button>
                ))}
              </div>

              <div className="windows-library-buttons">
                <button disabled={!selectedLibraryTrack()||isInterludeTrack(selectedLibraryTrack())} onClick={()=>{
                  if(audio.current?.isMainPlaying() || audio.current?.isInterludePlaying()){
                    window.alert("Stop playback before setting timing.");return;
                  }
                  audio.current?.stopPreview();setPreviewTrackId(null);
                  setCalibrating(selectedLibraryTrack());
                }}>Set Timing</button>
                <button onClick={() => void deleteSelectedLibraryTrack()}>
                  Delete
                </button>
                <button onClick={() => void addSelectedLibraryTrack()}>
                  Add to Parade <ControlIcon kind="add"/>
                </button>
              </div>
            </section>

            <section className="windows-sequence-pane">
              <div className="mix-heading"><strong>Parade Sequence</strong><button onClick={addMix}>+ Interlude Music</button></div>
              <div className="windows-sequence-table">
                <div className="windows-sequence-header">
                  <span>#</span>
                  <span>Track</span>
                  <span>Action</span>
                  <span>Category</span>
                </div>

                <div className="windows-sequence-body">
                  {sequence.map((item, index) => {
                    const track = lookup(item.track_id);
                    if (!track) return null;

                    return (
                      <div
                        key={item.id}
                        className={`windows-sequence-row ${
                          selectedIndex === index ? "selected" : ""
                        }`}
                        draggable
                        onClick={() => setSelectedIndex(index)}
                        onDragStart={() => setDragIndex(index)}
                        onDragOver={(e) => e.preventDefault()}
                        onDrop={() => {
                          if (dragIndex !== null) void reorder(dragIndex, index);
                          setDragIndex(null);
                        }}
                      >
                        <span>{index + 1}</span>
                        <strong className="track-label"><TrackIcon track={track} /><span>{rowTitle(item,track)}</span></strong>
                        <select
                          className={`windows-action-select action-${item.action.toLowerCase()}`}
                          value={item.action}
                          onClick={(e) => e.stopPropagation()}
                          onChange={(e) =>
                            changeAction(item, e.target.value as TrackAction)
                          }
                        >
                          {allowedActions(track).map((action) => (
                            <option key={action}>{action}</option>
                          ))}
                        </select>
                        <span>{track.category}</span>
                      </div>
                    );
                  })}
                </div>
              </div>

              <div className="windows-sequence-controls">
                <button onClick={() => void removeSelectedSequenceRow()}>
                  Remove
                </button>
                <span>Drag and drop rows to reorder the Parade Sequence</span>
                <span className="spacer" />
                <button onClick={() => void clearParadeSequence()}>
                  Clear
                </button>
              </div>
            </section>
          </div>

          <fieldset className="windows-preview">
            <legend>Preview</legend>
            <TrackIcon track={previewTrackId ? tracks.find(t => t.id === previewTrackId) : selectedLibraryTrack()} />
            <button onClick={() => void previewSelectedLibraryTrack()}>
              <ControlIcon kind="play"/> Preview
            </button>
            <button
              onClick={() => {
                audio.current?.stopPreview();
                setPreviewTrackId(null);
              }}
            >
              <ControlIcon kind="stop"/> Stop
            </button>
            <progress aria-label="Preview progress" max={1000} value={previewTrackId?previewPosition:0}/>
            <span>
              {displayMusicName(previewTrackId ? tracks.find(t => t.id === previewTrackId) : selectedLibraryTrack())}
            </span>
          </fieldset>
        </section>
      ) : (
        tab==="mix"? <InterludeEditor {...{library,mix,covers,refresh,previewId:previewTrackId}}
          locked={running||stopping||!!audio.current?.isMainPlaying()} admin={accessUser.role==="admin"}
          mixes={mixes} choose={saveMix} remove={removeMix} save={saveMix} preview={previewMusic} add={addMix}/> :
        <section className="windows-manager">
          <div className="windows-manager-title">Parade Manager
            {!demo&&<div className="ready-tools">
              {endingQueued&&<strong role="status">{endingAction==="next"?"Next Song":"End Song"} queued</strong>}
              <span className="mode-label">{practice?"Rehearsal":"Live"}</span>
              <button aria-pressed={practice} disabled={!canRehearse||!!audio.current?.isMainPlaying()||endingQueued||running}
                title={canRehearse?"Play at normal volume and stay on this row after the ending":"Select a march or inspection tune to rehearse"}
                onClick={()=>setRehearsal(!practice)}>{practice?"Switch to Live":"Rehearsal"}</button>
              <button disabled={running||!!audio.current?.isMainPlaying()||endingQueued} onClick={()=>{void audio.current?.unlockCueAudio();setChecking(true)}}>Audio check</button>
              {checking&&audio.current&&<Readiness engine={audio.current} close={()=>setChecking(false)}
                tracks={sequence.flatMap(row=>{
                  if(row.track_id!==placeholder.id)return [lookup(row.track_id)];
                  const ids=mixes.find(m=>m.id===(row.mixId??"default"))?.ids??[];
                  return ids.length?ids.map(id=>library.find(t=>t.id===id)):[undefined];
                })}/>}
            </div>}
            {notice&&<small role="alert" onClick={()=>setNotice("")}>{notice}</small>}
            {running&&!playingHere&&<button disabled={stopping} onClick={async()=>{
                  if(sequence.some(row=>row.id===activeRow)){
                    setSelectedIndex(sequence.findIndex(row=>row.id===activeRow));return;
                  }
                  setStopping(true);
                  await audio.current?.fadeInterludeToStop(5000,v=>setInterludeLive(Math.round(v*100)),interludeDefault/100);
                  setStopping(false);
                }}>{sequence.some(row=>row.id===activeRow)?"Show playing interlude":"Stop interlude"}</button>}
</div>

          <div className="windows-manager-body">
            <div className="windows-manager-left">
              <div className="windows-manager-top">
                <fieldset className="windows-playlist-box">
                  <legend>Playlist</legend>
                  <div className="windows-playlist">
                    {sequence.map((item, index) => {
                      const track = lookup(item.track_id);
                      if (!track) return null;
                      return (
                        <button
                          key={item.id}
                          disabled={endingQueued||!!cueAt||(practice&&!!audio.current?.isMainPlaying())}
                          className={selectedIndex === index ? "selected" : ""}
                          onClick={() => setSelectedIndex(index)}
                        >
                          <span>{String(index + 1).padStart(2, "0")}.</span>
                          <span className="track-label"><TrackIcon track={track} /><span>{rowTitle(item,track)}</span></span>
                          <span
                            className={`playlist-action-text action-${item.action.toLowerCase()}`}
                          >
                            [{item.action}]
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </fieldset>

                <fieldset className="windows-actions-box">
                  <legend>Actions</legend>
                  {!inter && <>
                  <button
                    disabled={endingQueued||!!cueAt} className={endingAction === "next" ? "action-active" : ""}
                    onClick={() => requestMusicalEnding("next")}
                  >
                    Next Song
                  </button>
                  <button
                    disabled={endingQueued||!!cueAt} className={endingAction === "end" ? "action-active" : ""}
                    onClick={() => requestMusicalEnding("end")}
                  >
                    End Song
                  </button>
                  <button
                    disabled={endingQueued||!!cueAt} className={activeButtons.has("fade") ? "action-active" : ""}
                    onClick={() => void fadeSelected()}
                  >
                    {fadeEndsAndAdvances ? "Fade End Song" : "Fade"}
                  </button>
                  </>}
                </fieldset>

                <fieldset className="windows-cues-box">
                  <legend>Drum Cues</legend>
                  <button
                    className={activeButtons.has("singleCue") ? "action-active" : ""}
                    disabled={endingQueued||!!cueAt} onClick={() => scheduleManualCue("single")}
                  >
                    Single Beat
                  </button>
                  <button
                    className={activeButtons.has("doubleCue") ? "action-active" : ""}
                    disabled={endingQueued||!!cueAt} onClick={() => scheduleManualCue("double")}
                  >
                    Double Beat
                  </button>
                  <button
                    className={activeButtons.has("doubleDoubleCue") ? "action-active" : ""}
                    disabled={endingQueued||!!cueAt} onClick={() => scheduleManualCue("doubleDouble")}
                  >
                    2x Double Beat
                  </button>
                  <div className="windows-sync">
                    {canRehearse&&audio.current&&activeMusic.current?.id===selectedTrack?.id&&selectedTrack&&<Steps track={selectedTrack} engine={audio.current}/>}
                    {syncStatus}
                    {cueAt>0&&<span> · {Math.max(0,(cueAt-performance.now()-60)/1000).toFixed(1)} s</span>}
                  </div>
                </fieldset>
              </div>

              <fieldset className="windows-now-playing">
                <legend>Now Playing</legend>
                <TrackIcon track={selectedTrack} />
                <div className="counter">
                  {selectedIndex !== null
                    ? `${selectedIndex + 1} / ${sequence.length}`
                    : `0 / ${sequence.length}`}
                </div>
                <div className="windows-current-title">
                  {selectedTrack
                    ? displayMusicName(inter && (!running||playingHere)?song??selectedTrack:selectedTrack)
                    : "No Parade Music Loaded"}
                </div>
                <div className={`windows-current-action ${currentActionClass}`}>
                  {currentActionLabel}
                </div>
                <div className="windows-next-track">
                  {nextTrack
                    ? `Next: ${displayMusicName(nextTrack)}`
                    : "Next: —"}
                </div>
              </fieldset>
            </div>

            <div className="windows-mobile-main-controls">
              <div className="windows-manager-progress">
                <span>{formatTimeMs(mainPositionMs)}</span>
                <input
                  type="range"
                  min="0"
                  max={Math.max(1, mainDurationMs)}
                  value={Math.min(mainPositionMs, Math.max(1, mainDurationMs))}
                  onChange={(e) => {
                    const value = Number(e.target.value);
                    if(endingQueued||cueAt||preparing.current||manualLoading.current!==null)return;
                    if(running && !audio.current?.isMainPlaying()) audio.current?.seekInterlude(value);else audio.current?.seekMain(value);
                    setMainPositionMs(value);
                  }}
                />
                <span>{formatTimeMs(mainDurationMs)}</span>
              </div>

              <div className="windows-transport">
                <button onClick={playSelected}><ControlIcon kind="play"/> Play</button>
                <button onClick={() => void stopSelected()}><ControlIcon kind="stop"/> Stop</button>
              </div>

              <div className="windows-volume-row">
                <label>
                  <span>Music Volume</span>
                  <input
                    type="range"
                    min="0"
                    max="100"
                    value={musicVolume}
                    onChange={(e) => setMusicVolume(Number(e.target.value))}
                  />
                </label>
                <label>
                  <span>Cue Volume</span>
                  <input
                    type="range"
                    min="0"
                    max="100"
                    value={cueVolume}
                    onChange={(e) => setCueVolume(Number(e.target.value))}
                  />
                </label>
              </div>
            </div>

            <aside className="windows-interlude-column">
              {inter?<fieldset>
                <legend>Interlude Music</legend>
                <Disc key={song?.id} track={song} src={song?covers[song.id]:undefined} playing={running}/>
                <div className="interlude-playing-text">{song?displayMusicName(song):generic?"Add tracks in Interlude Editor":"No Interlude Selected"}</div>
                {generic&&(!running||playingHere)&&<div className="mix-next">
                  <span>{upcoming?"Next · "+displayMusicName(upcoming):queue.length===1&&currentMix.repeat?"Repeat track":queue.length?"Last track":""}</span>
                  {playingHere&&<b>{switching?"Crossfading":countdown>=0?"Crossfade in "+formatTimeMs(countdown*1000):""}</b>}
                </div>}
                {failed&&<small role="alert">Next track unavailable. Check the playlist.</small>}
                {generic&&queue.length!==currentMix.ids.length&&<small>Unavailable tracks skipped</small>}
                {inter&&(!running||playingHere)&&<div className="mix-controls">
                  <button disabled={running||stopping||!song} onClick={playSelected}><ControlIcon kind="play"/> Play</button>
                  <button disabled={stopping} onClick={()=>void stopSelected()}><ControlIcon kind="stop"/> Stop</button>
                  <button disabled={!running||stopping||!upcoming||switching} onClick={()=>void audio.current?.nextInterlude()}>Next Music</button>
                  <button disabled={stopping} onClick={()=>void stopInterlude("end")}>End Music</button>
                  <button disabled={!running||stopping} onClick={()=>void fadeSelected()}>Fade</button>
                  <button disabled={!running||stopping} onClick={()=>void restoreInterludeDefault()}>Restore Interlude</button>
                </div>}
                <div className="mix-levels">
                <label className="default-box">
                  <strong>Default %</strong>
                  <input
                    type="number"
                    min={0}
                    max={100}
                    value={interludeDefault}
                    onChange={(e) =>
                      setInterludeDefault(
                        Math.max(0, Math.min(100, Number(e.target.value)))
                      )
                    }
                  />
                </label>
                <label className="default-box">
                  <strong>Fade %</strong>
                  <input
                    type="number"
                    min={0}
                    max={100}
                    value={interludeFadeTarget}
                    onChange={(e) =>
                      setInterludeFadeTarget(
                        Math.max(0, Math.min(100, Number(e.target.value)))
                      )
                    }
                  />
                </label>
                </div>
                <h3>Interlude Volume</h3>
                <div className="scale">
                  <span>0</span><span>25</span><span>50</span><span>75</span><span>100</span>
                </div>
                <input
                  className="volume-slider"
                  type="range"
                  min="0"
                  max="100"
                  value={interludeLive}
                  disabled={stopping} onChange={(e) => {setInterludeLive(Number(e.target.value));audio.current?.setInterludeVolume(Number(e.target.value)/100)}}
                />
                <div className="live-value">{interludeLive}%</div>
                <h3>{currentMix.name==="Interlude Music"?"Interlude Music Playlist":currentMix.name}</h3>
                <div className="mix-queue">
                  {queue.map((t,i)=><button key={i} aria-current={generic&&(!running||playingHere)&&slot===i}
                    disabled={!generic||stopping||(running&&!playingHere)} onClick={()=>void playInterlude(i)}>{playingHere&&slot===i?<svg aria-hidden="true" width="14" height="10" viewBox="0 0 14 10"><path fill="currentColor" d="M2 0l9 5-9 5z"/></svg>:i+1+". "}{displayMusicName(t)}</button>)}
                  {!queue.length&&<button onClick={()=>setTab("mix")}>Open Interlude Editor</button>}
                </div>
              </fieldset>:<div className="blank-interlude" aria-hidden="true"/>}
            </aside>
          </div>

          <div className="windows-manager-progress">
            <span>{formatTimeMs(mainPositionMs)}</span>
            <input
              type="range"
              min="0"
              max={Math.max(1, mainDurationMs)}
              value={Math.min(mainPositionMs, Math.max(1, mainDurationMs))}
              onChange={(e) => {
                const value = Number(e.target.value);
                if(endingQueued||cueAt||preparing.current||manualLoading.current!==null)return;
                    if(running && !audio.current?.isMainPlaying()) audio.current?.seekInterlude(value);else audio.current?.seekMain(value);
                setMainPositionMs(value);
              }}
            />
            <span>{formatTimeMs(mainDurationMs)}</span>
          </div>

          <div className="windows-transport">
            <button onClick={playSelected}><ControlIcon kind="play"/> Play</button>
            <button onClick={() => void stopSelected()}><ControlIcon kind="stop"/> Stop</button>
          </div>

          <div className="windows-volume-row">
            <label>
              <span>Music Volume</span>
              <input
                type="range"
                min="0"
                max="100"
                value={musicVolume}
                onChange={(e) => setMusicVolume(Number(e.target.value))}
              />
            </label>
            <label>
              <span>Cue Volume</span>
              <input
                type="range"
                min="0"
                max="100"
                value={cueVolume}
                onChange={(e) => setCueVolume(Number(e.target.value))}
              />
            </label>
          </div>
        </section>
      )}

      {adminOpen && accessUser.role === "admin" && (
        <div className="modal-backdrop" onMouseDown={() => setAdminOpen(false)}>
          <section
            className="admin-modal"
            onMouseDown={(e) => e.stopPropagation()}
          >
            <div className="panel-header">
              <div>
                <h2>Admin Panel</h2>
                <div className="hint">Manage Parade Suite passcodes</div>
              </div>
              <button className="button" onClick={() => setAdminOpen(false)}>
                Close
              </button>
            </div>

            <form className="admin-add-form" onSubmit={addAccessUser}>
              <input
                className="input"
                placeholder="Name"
                maxLength={80}
                value={newUserName}
                onChange={(e) => setNewUserName(e.target.value)}
              />
              <input
                className="input"
                placeholder="4-digit passcode"
                inputMode="numeric"
                pattern="[0-9]*"
                maxLength={4}
                value={newUserPin}
                onChange={(e) =>
                  setNewUserPin(e.target.value.replace(/\D/g, "").slice(0, 4))
                }
              />
              <button
                className="button primary"
                type="submit"
                disabled={!newUserName.trim() || newUserPin.length !== 4}
              >
                + Add User
              </button>
            </form>

            {adminMessage && (
              <div className="admin-message">{adminMessage}</div>
            )}

            <div className="admin-user-list">
              {adminUsers.map((user) => (
                <div className="admin-user-row" key={user.id}>
                  <div className="admin-user-info">
                    <strong>{user.name}</strong>
                    <small>
                      {user.role === "admin" ? "Admin" : "User"}
                      {" • "}
                      {user.active ? "Active" : "Disabled"}
                      {user.last_login
                        ? ` • Last login ${new Date(user.last_login).toLocaleString()}`
                        : ""}
                    </small>
                  </div>

                  <div className="admin-user-actions">
                    <button
                      className="button"
                      onClick={() => void renameAccessUser(user)}
                    >
                      Rename
                    </button>
                    <button
                      className="button"
                      onClick={() => void resetUserPin(user)}
                    >
                      Reset PIN
                    </button>

                    {user.id !== accessUser.id && (
                      <>
                        <button
                          className="button"
                          onClick={() =>
                            void updateAccessUser(user.id, {
                              active: !user.active,
                            })
                          }
                        >
                          {user.active ? "Disable" : "Enable"}
                        </button>
                        <button
                          className="button danger"
                          onClick={() => void deleteAccessUser(user)}
                        >
                          Delete
                        </button>
                      </>
                    )}
                  </div>
                </div>
              ))}

              {!adminUsers.length && (
                <div className="empty">No users yet.</div>
              )}
            </div>
          </section>
        </div>
      )}

    </main>
  );
}

function guessCategory(fileName: string): string {
  const text = fileName.toLowerCase();
  if (text.includes("fanfare")) return "Fanfares";
  if (
    text.includes("bugle") ||
    text.includes("advance call") ||
    text.includes("last post") ||
    text.includes("rouse")
  ) return "Bugle Calls";
  if (
    text.includes("salute") ||
    text.includes("anthem") ||
    text.includes("majulah")
  ) return "Salutes";
  if (text.includes("interlude")) return "Interlude Music";
  if (text.includes("slow march")) return "Slow March";
  if (text.includes("march")) return "Fast March";
  return "Others";
}
