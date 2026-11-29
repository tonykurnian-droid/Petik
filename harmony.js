// Estimate harmony from spectral peaks. Analyse overlapping windows, then
// choose a continuous chord sequence with a transition cost.
function analyseHarmony(input,rate,report=()=>{},extended=false) {
  const n=4096, hop=Math.round(rate*(extended?.05:.10)), half=n/2;
  const names='C C# D D# E F F# G G# A A# B'.split(' ');
  const candidates=[];
  const types=extended?[...Object.entries(chordTypes),[' note',[0]]]:[['',[0,4,7]],['m',[0,3,7]],['7',[0,4,7,10]]];
  for(const [suffix,intervals] of types)
    for(let root=0;root<12;root++)candidates.push({name:suffix===' note'?'Nada '+names[root]:names[root]+suffix,root,notes:intervals.map(v=>(root+v)%12)});
  candidates.push({name:'—'});
  const count=candidates.length;
  const frames=Math.ceil(input.length/hop);
  const lowNotes=new Int8Array(frames).fill(-1);
  const back=new Uint16Array(frames*count), real=new Float64Array(n),imag=new Float64Array(n);
  const window=Float64Array.from({length:n},(_,i)=>.5-.5*Math.cos(2*Math.PI*i/n));
  const rev=new Int32Array(n);
  for(let i=1;i<n;i++)rev[i]=(rev[i>>1]>>1)|((i&1)*half);
  const cos=Float64Array.from({length:half},(_,i)=>Math.cos(-2*Math.PI*i/n));
  const sin=Float64Array.from({length:half},(_,i)=>Math.sin(-2*Math.PI*i/n));
  let prev=new Float64Array(count),next=new Float64Array(count);
  const mag=new Float64Array(half);
  for(let frame=0;frame<frames;frame++){
    const start=frame*hop-half;
    let energy=0;
    imag.fill(0);
    for(let i=0;i<n;i++){const v=(input[start+i]||0)*window[i];real[rev[i]]=v;energy+=v*v}
    for(let size=2;size<=n;size*=2){
      const span=size/2,step=n/size;
      for(let off=0;off<n;off+=size)for(let j=0;j<span;j++){
        const a=off+j,b=a+span,k=j*step;
        const x=cos[k]*real[b]-sin[k]*imag[b],y=sin[k]*real[b]+cos[k]*imag[b];
        real[b]=real[a]-x;imag[b]=imag[a]-y;real[a]+=x;imag[a]+=y;
      }
    }
    const pc=new Float64Array(12),bass=new Float64Array(12);
    const limit=Math.min(half-2,Math.ceil(3000*n/rate));
    for(let k=2;k<=limit+1;k++)mag[k]=Math.hypot(real[k],imag[k]);
    for(let k=Math.max(3,Math.floor((extended?30:48)*n/rate));k<limit;k++){
      if(mag[k]<=mag[k-1]||mag[k]<mag[k+1])continue;
      const delta=.5*(mag[k-1]-mag[k+1])/(mag[k-1]-2*mag[k]+mag[k+1]);
      const hz=(k+delta)*rate/n,pitch=69+12*Math.log2(hz/440),note=Math.round(pitch);
      const weight=Math.pow(mag[k],.85)*Math.max(.1,1-Math.abs(pitch-note));
      pc[note%12]+=weight;if(hz<240)bass[note%12]+=weight;
    }
    const amplitude=Math.hypot(...pc)||1,bassNorm=Math.hypot(...bass)||1;
    if(extended){
      let peak=0;for(let k=3;k*rate/n<300;k++)peak=Math.max(peak,mag[k]);
      for(let k=Math.max(3,Math.floor(30*n/rate));k*rate/n<300;k++)if(mag[k]>=peak*.34&&mag[k]>mag[k-1]&&mag[k]>=mag[k+1]){const offset=.5*(mag[k-1]-mag[k+1])/(mag[k-1]-2*mag[k]+mag[k+1]);lowNotes[frame]=Math.round(69+12*Math.log2((k+offset)*rate/n/440))%12;break}
    }
    const best=prev.indexOf(Math.max(...prev));
    candidates.forEach(({root,notes},idx)=>{
      let score;
      if(notes && extended){
        let sum=0,weak=Infinity;
        for(const note of notes){sum+=pc[note];weak=Math.min(weak,pc[note])}
        score=sum/(amplitude*Math.sqrt(notes.length))+.12*bass[root]/bassNorm;
        score+=lowNotes[frame]===root?.14:0;
        score-=Math.max(0,notes.length-2)*.018;
        if(weak<amplitude*.09)score-=.12;
      }else if(notes){
        const seventh=notes.length===4;
        score=(1.1*pc[root]+pc[notes[1]]+.84*pc[notes[2]]+(seventh?.86*pc[notes[3]]:0))/(amplitude*(seventh?1.92:1.71));
        score+=.32*bass[root]/bassNorm-(seventh?.035:0);
      }else score=energy/n<1e-7?1.9:.12;
      const switchFromBest=prev[best]-(extended?1.0:.9);
      const from=prev[idx]>=switchFromBest?idx:best;
      back[frame*count+idx]=from;
      next[idx]=score+(from===idx?prev[idx]:switchFromBest);
    });
    [prev,next]=[next,prev];
    if(frame%100===0)report(frame/frames);
  }
  let state=prev.indexOf(Math.max(...prev));const states=new Uint16Array(frames);
  for(let i=frames-1;i>=0;i--){states[i]=state;state=back[i*count+state]}
  const track=[];
  for(let from=0;from<frames;){
    let end=from+1;while(end<frames&&states[end]===states[from])end++;
    const candidate=candidates[states[from]];let name=candidate.name;
    if(extended&&candidate.notes?.length>=3){
      const votes=new Uint32Array(12);for(let i=from;i<end;i++)if(lowNotes[i]>=0)votes[lowNotes[i]]++;
      const winner=votes.indexOf(Math.max(...votes));
      if(winner!==candidate.root&&candidate.notes.includes(winner)&&votes[winner]>(end-from)*.75)name+='/'+names[winner];
    }
    track.push({name,t:from*hop/rate});from=end;
  }
  return track;
}
if(typeof WorkerGlobalScope!=='undefined'&&self instanceof WorkerGlobalScope){
 importScripts('./vocabulary.js','./timing.js','./practice.js');
 self.onmessage=({data})=>{
   try{
     const extended=analyseHarmony(data.samples,data.rate,()=>{},true);
     if(data.onlyExtended){self.postMessage({extended});return}
     const chords=analyseHarmony(data.samples,data.rate,p=>self.postMessage({progress:p}));const duration=data.samples.length/data.rate;
     const simple=practiceChords(chords,duration),refine=timingRefiner(data.samples,data.rate);
     self.postMessage({extended,original:chords,originalSimple:simple,chords:refine(chords,duration),simple:refine(simple,duration)})}
   catch{self.postMessage({error:true})}
 };
}
