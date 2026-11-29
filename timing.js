// Refine a known transition locally. A split is useful only when the
// audio before it favours the old harmony and the audio after it favours the new.
function timingRefiner(samples,rate){
  const stride=Math.max(1,Math.floor(rate/3500)), fs=rate/stride;
  const signal=new Float32Array(Math.floor(samples.length/stride));
  for(let i=0;i<signal.length;i++){
    let sum=0;for(let j=0;j<stride;j++)sum+=samples[i*stride+j];
    signal[i]=sum/stride;
  }
  const notes=Array.from({length:49},(_,j)=>35+j);
  const coeff=notes.map(n=>2*Math.cos(2*Math.PI*440*2**((n-69)/12)/fs));
  const n=Math.round(fs*.135),window=Float64Array.from({length:n},(_,j)=>.5-.5*Math.cos(2*Math.PI*j/(n-1)));
  const block=new Float64Array(n),cache=new Map();
  function chroma(frame){
    if(cache.has(frame))return cache.get(frame);
    const pc=new Float64Array(12),bass=new Float64Array(12);
    const start=Math.round(frame*.02*fs-n/2);
    for(let j=0;j<n;j++)block[j]=(signal[start+j]||0)*window[j];
    for(let k=0;k<notes.length;k++){
      let a=0,b=0;
      for(let j=0;j<n;j++){const next=block[j]+coeff[k]*a-b;b=a;a=next}
      const power=Math.sqrt(Math.max(0,a*a+b*b-coeff[k]*a*b));
      pc[notes[k]%12]+=power;if(notes[k]<54)bass[notes[k]%12]+=power;
    }
    const total=Math.hypot(...pc)||1,low=Math.hypot(...bass)||1;
    for(let i=0;i<12;i++){pc[i]/=total;bass[i]/=low}
    const features={pc,bass};cache.set(frame,features);return features;
  }
  const names='C C# D D# E F F# G G# A A# B'.split(' ');
  function template(name){
    const match=/^([A-G]#?)(m|7)?$/.exec(name);
    if(!match)return null;
    return {root:names.indexOf(match[1]),minor:match[2]==='m',seven:match[2]==='7'};
  }
  function affinity({pc,bass},{root,minor,seven}){
    return (pc[root]+pc[(root+(minor?3:4))%12]+pc[(root+7)%12]+(seven?pc[(root+10)%12]:0))/Math.sqrt(seven?4:3)+.32*bass[root];
  }
  return function refine(track,duration){
    return track.map((entry,i)=>{
      if(!i)return {...entry};
      const left=template(track[i-1].name),right=template(entry.name);
      if(!left||!right)return {...entry};
      const span=Math.min(.65,(entry.t-track[i-1].t)*.44,((track[i+1]?.t??duration)-entry.t)*.44);
      const from=Math.ceil((entry.t-span)/.02),to=Math.floor((entry.t+span)/.02);
      if(to-from<7)return {...entry};
      const diffs=[];
      for(let f=from;f<=to;f++){
        const features=chroma(f);diffs.push(affinity(features,left)-affinity(features,right));
      }
      let prefix=0,best=-Infinity,split=-1;const total=diffs.reduce((a,b)=>a+b,0);
      for(let k=0;k<diffs.length-1;k++){
        prefix+=diffs[k];
        if(k<2||k>diffs.length-5)continue;
        if(prefix/(k+1)<.018||(prefix-total)/(diffs.length-k-1)<.018)continue;
        const time=(from+k+.5)*.02;
        const score=prefix-.35*Math.abs(time-entry.t);
        if(score>best){best=score;split=time}
      }
      return {...entry,t:split<0?entry.t:Number(split.toFixed(3))};
    });
  };
}
