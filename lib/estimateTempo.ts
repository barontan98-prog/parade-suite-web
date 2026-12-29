// Estimate a steady step rate only. The operator identifies the first LEFT.
export function estimateTempo(pcm:Float32Array,rate:number,slow:boolean){
  const hop=Math.round(rate/200);
  const n=Math.min(Math.floor(pcm.length/hop),12000);
  if(n<1600)return;
  const changes=new Float32Array(n);
  let last=0;
  for(let i=0;i<n;i++){
    let energy=0;
    for(let j=i*hop;j<(i+1)*hop;j++)energy+=pcm[j]*pcm[j];
    const level=Math.log(1e-5+energy/hop);
    changes[i]=i?Math.max(0,level-last):0;
    last=level;
  }
  const mean=changes.reduce((a,b)=>a+b,0)/n;
  const correlation=(lag:number)=>{
    let dot=0,aa=0,bb=0;
    for(let i=lag;i<n;i++){
      const a=changes[i]-mean,b=changes[i-lag]-mean;
      dot+=a*b;aa+=a*a;bb+=b*b;
    }
    return dot/Math.sqrt(aa*bb||1);
  };
  let best=.12,result;
  for(let lag=slow?140:75;lag<=(slow?270:139);lag++){
    const score=correlation(lag)+.55*correlation(2*lag);
    if(score>best){best=score;result=60*rate/(lag*hop)}
  }
  return result;
}
