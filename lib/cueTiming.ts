import type { BeatRow } from "./types";

// Estimated attack offsets for the supplied Marching With Pride recording.
// Correct the cue clock only. Do not move loop points or edit the original LIB.
const markers = [0,3764,7834,11954,15955,20094,24102,28135,32174,36206,40341,44365,48368,52389,56506,60565,64574,68572];
const offsets = [60,70,80,75,80,30,75,95,85,85,75,70,85,90,65,75,85,95];

export function cueGrid(rows: BeatRow[]) {
  if (rows.length !== markers.length || rows.some((r,i) => markers[i] !== r.start_ms)) return rows;
  const starts = markers.map((t,i) => t + offsets[i]);
  return rows.map((r,i) => ({
    ...r, start_ms: starts[i],
    full_ms: i+1 < starts.length ? (starts[i+1]-starts[i])/8 : r.full_ms,
  }));
}

export function nextCount(rows: BeatRow[], position: number, lead = 65) {
  const threshold = position + lead;
  for (let i=0; i<rows.length; i++) {
    const { start_ms: start, full_ms } = rows[i];
    if (start >= threshold) return start;
    const boundary = rows[i+1]?.start_ms ?? Infinity;
    if (boundary <= threshold) continue;
    const step = Math.max(1, full_ms);
    return Math.round(Math.min(boundary, start + Math.ceil((threshold-start)/step)*step));
  }
  return null;
}

export const preRoll = 15;
export function fitEnding(context: AudioContext, input: AudioBuffer, beat: number) {
  // Only slice the measured standard WAV. Keep Knights and custom files intact.
  if (Math.abs(input.duration - 3.742) > 0.001 || !(beat >= 400 && beat <= 650)) return null;
  const frame = (ms: number) => Math.round(input.sampleRate*ms/1000);
  const starts = [220,479,1171,1430,2106,2623,3137].map(t => frame(t-preRoll));
  starts.push(input.length);
  const offsets = [0,.5,2,2.5,4,5,6].map(t => frame(t*beat));
  const length = offsets[6] + input.length - starts[6];
  const result = context.createBuffer(input.numberOfChannels, length, input.sampleRate);
  const fade = frame(5);
  for (let ch=0; ch<input.numberOfChannels; ch++) {
    const src = input.getChannelData(ch);
    const dest = result.getChannelData(ch);
    offsets.forEach((at,i) => {
      const n = Math.min(starts[i+1]-starts[i], (offsets[i+1] ?? length)-at);
      dest.set(src.subarray(starts[i],starts[i]+n), at);
      for (let j=0;j<fade;j++) {
        dest[at+j] *= j/fade;
        dest[at+n-1-j] *= j/fade;
      }
    });
  }
  return result;
}
