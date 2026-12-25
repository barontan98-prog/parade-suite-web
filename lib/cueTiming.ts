import type { BeatRow } from "./types";

// Work on a copy of the phrase map. The source repeat points remain untouched.
export function endingGrid(rows:BeatRow[],left:number[],title:string):BeatRow[]{
  if(!left.length)return rows;
  const starts=new Set<number>();
  // The legacy Escort map ends halfway through and belongs to a different tempo.
  // Drum solo markers include the preparatory patterns. Count from step-off.
  const useStepOff=!rows[0]?.march && ["escorttothecolour","corpofdrumsolo","markersdrumsolo"]
    .includes(title.toLowerCase().replace(/[^a-z]/g,""));
  if(!useStepOff){
    for(const row of rows){
      if(row.start_ms===0)continue;
      const t=left.reduce((a,b)=>Math.abs(b-row.start_ms)<Math.abs(a-row.start_ms)?b:a);
      if(Math.abs(t-row.start_ms)<=260)starts.add(t);
    }
  }
  if(!starts.size)left.forEach((t,i)=>{if(i%4===0)starts.add(t)});
  return left.flatMap((t,i)=>{
    if(!starts.has(t))return [];
    const j=Math.min(left.length-1,i+4);
    const interval=j>i?(left[j]-t)/(2*(j-i)):i?(t-left[i-1])/2:500;
    return [{start_ms:t,full_ms:interval,half_ms:interval/2}];
  });
}

// Seven attacks in Ending Beat.wav. Each pair and the final two LEFT hits
// follow the performance, including small changes in marching speed.
export function endingOffsets(left:number[],target:number,beat:number){
  const i=left.indexOf(target);
  if(i<0)return undefined;
  const gaps:number[]=[];
  for(let j=0;j<3;j++){
    const interval=left[i+j+1]-left[i+j];
    gaps.push(interval>=800&&interval<=1300?interval:beat*2);
  }
  const [a,b,c]=gaps;
  return [0,a/4,a,a+b/4,a+b,a+b+c/2,a+b+c];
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
export function fitEnding(context: AudioContext, input: AudioBuffer, beat: number, timing?: number[]) {
  // Only slice the measured standard WAV. Keep Knights and custom files intact.
  if (Math.abs(input.duration - 3.742) > 0.001 || !(beat >= 400 && beat <= 650)) return null;
  const frame = (ms: number) => Math.round(input.sampleRate*ms/1000);
  const starts = [220,479,1171,1430,2106,2623,3137].map(t => frame(t-preRoll));
  starts.push(input.length);
  const offsets = (timing ?? [0,.5,2,2.5,4,5,6].map(t=>t*beat)).map(frame);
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
