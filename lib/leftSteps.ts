import data from "./leftSteps.json";
import type { RepeatConfig } from "./audio";

const maps = data as unknown as Record<string, [number, number[]]>;

export function leftSteps(title: string, source: string, position: number, duration: number,
                          count: number, loop?: RepeatConfig | null, custom?: [number,number[]]) {
  const key = (s: string) => s.toLowerCase().replace(/\.(mp3|wav|m4a)$/,"").replace(/[^a-z0-9]/g,"");
  const map = custom ?? maps[key(source)] ?? maps[key(title)];
  if (!Array.isArray(map) || !duration || Math.abs(map[0]-duration)>180) return null;
  const end = loop?.repeatEndMs ?? duration;
  const times = map[1].filter(t=>t>=position+35 && t<end).slice(0,count);
  if (loop && times.length<count) {
    // Never split a double pair across a silent outro or a new roll.
    const restart = map[1].find(t=>t>=loop.repeatStartMs && t<end);
    if (restart===undefined) return [];
    if (times.length && Math.abs(end+restart-loop.repeatStartMs-times[0]-1000)>250) times.length=0;
    for (const t of map[1]) {
      const at = end + t - loop.repeatStartMs;
      if (t>=loop.repeatStartMs && t<end && at>=position+35) times.push(at);
      if (times.length===count) break;
    }
  }
  return times.length===count ? times : [];
}
