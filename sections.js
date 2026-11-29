// Compare the arrangement on either side of a candidate, then locate its attack.
function estimateSections(track, buffer) {
  const fallback = [{t:0,name:'Bagian 1'}];
  if (buffer.duration < 12 || !track.length) return fallback;
  const rate = buffer.sampleRate, hop = Math.max(1, Math.round(rate * .05));
  const channels = Array.from({length:buffer.numberOfChannels}, (_, i)=>buffer.getChannelData(i));
  const frames = Math.ceil(channels[0].length / hop), seconds = hop/rate;
  const features = [], roots = [], attacks = [];
  const lowAlpha = 1-Math.exp(-2*Math.PI*220/rate);
  let chord = 0, prevDb = -65, prevHigh = -65;
  for (let f=0; f<frames; f++) {
    const from=f*hop, end=Math.min(from+hop,channels[0].length);
    let power=0, bass=0, treble=0;
    for (const samples of channels) {
      let last=samples[Math.max(0,from-1)], low=last;
      for (let i=from;i<end;i++) {
        const x=samples[i]; low+=lowAlpha*(x-low);
        power+=x*x; bass+=low*low; treble+=(x-last)*(x-last); last=x;
      }
    }
    const n=(end-from)*channels.length;
    const db=x=>Math.max(-65,10*Math.log10(x/n+1e-12));
    const level=db(power), high=db(treble);
    const attack=Math.max(0,level-prevDb)+.5*Math.max(0,high-prevHigh);
    attacks.push(attack);
    features.push([level, db(bass)-level, high-level, Math.min(12,attack)]);
    prevDb=level;prevHigh=high;
    while(chord+1<track.length && track[chord+1].t<=(f+.5)*seconds)chord++;
    roots.push(track[chord].name);
  }
  function profile(start,end) {
    const bands=[0,0,0,0], notes=new Map();
    for(let i=start;i<end;i++){
      for(let j=0;j<4;j++) bands[j]+=features[i][j]/(end-start);
      notes.set(roots[i],(notes.get(roots[i])||0)+1/(end-start));
    }
    return {bands,notes};
  }
  function harmonyDistance(a,b){
    let common=0;
    for(const [root,weight] of a.notes) common+=Math.min(weight,b.notes.get(root)||0);
    return Math.max(0,1-common);
  }
  function distance(a,b){
    const d=a.bands.map((v,i)=>Math.abs(v-b.bands[i]));
    return .47*Math.min(1.5,d[0]/8)+.29*Math.min(1.5,d[1]/5)+
      .37*Math.min(1.5,d[2]/7)+.17*Math.min(1.5,d[3]/2)+.32*harmonyDistance(a,b);
  }
  const candidates=[];
  for(let i=60;i<frames-60;i+=5){
    const wide=Math.min(120,i,frames-i);
    const score=.65*distance(profile(i-wide,i),profile(i,i+wide))+
      .35*distance(profile(i-40,i),profile(i,i+40));
    if(score>.44) candidates.push({i,score});
  }
  const cuts=[0], blocked=new Set();
  for(const {i} of candidates.sort((a,b)=>b.score-a.score)){
    if(blocked.has(i))continue;
    let best=i,peak=-1;
    for(let j=i-15;j<=i+15;j++){
      const contrast=distance(profile(j-10,j),profile(j,j+10));
      const strength=contrast+.09*Math.min(1,attacks[j]/8)-.012*Math.abs(j-i);
      if(strength>peak){peak=strength;best=j;}
    }
    cuts.push(best);
    for(let j=best-149;j<=best+149;j++)blocked.add(j);
  }
  cuts.sort((a,b)=>a-b);
  if(cuts.length<2)return fallback;
  const parts=cuts.map((start,i)=>{
    const end=cuts[i+1]??frames;
    return {start,end,length:(end-start)*seconds,p:profile(start,end)};
  });
  const groups=[];
  for(const part of parts){
    let closest=null, cost=.34;
    for(const group of groups){
      const other=group.first,ratio=part.length/other.length;
      if(ratio<.55 || ratio>1.8)continue;
      // Preserve progression order in addition to comparing pooled harmony.
      let mismatch=0;
      for(let k=0;k<12;k++){
        const sample=p=>roots[Math.floor(p.start+(k+.5)*(p.end-p.start)/12)];
        if(sample(part)!==sample(other)) mismatch++;
      }
      const d=distance(part.p,other.p)+.16*mismatch/12;
      if(d<cost){cost=d;closest=group;}
    }
    if(!closest){closest={first:part,count:0};groups.push(closest);}
    closest.count++;part.group=closest;
  }
  const recurring=groups.filter(g=>g.count>1);
  const chorus=recurring.filter(g=>g.first.length>=7).sort((a,b)=>
    (b.first.p.bands[0]+Math.min(3,b.count))-(a.first.p.bands[0]+Math.min(3,a.count)))[0];
  const labels = parts.map((part,i)=>{
    const {group,length}=part, next=parts[i+1], prev=parts[i-1];
    let name='Bagian '+(i+1);
    const bookend = group.count===1 || (group.count===2 && parts[0].group===parts[parts.length-1].group && group===parts[0].group);
    if(bookend && !prev && next && (length<.8*next.length || part.p.bands[0]<next.p.bands[0]-3)) name='Intro';
    else if(bookend && !next && prev && (length<.8*prev.length || part.p.bands[0]<prev.p.bands[0]-3)) name='Outro';
    else if(group===chorus && groups.length>1) name='Chorus';
    else if(group.count>1 && next?.group===chorus && prev && length<.7*prev.length &&
      parts.filter((p,k)=>p.group===group && parts[k+1]?.group===chorus).length>=2) name='Pre-Chorus';
    else if(group.count>1 && groups.length>1) name='Verse';
    else if(chorus && parts.slice(0,i).some(x=>x.group===chorus) && parts.slice(i+1).some(x=>x.group===chorus)) name='Bridge / Interlude';
    else if(chorus && next?.group===chorus) name='Verse';
    return {t:Math.round(part.start*seconds*100)/100,name};
  });
  return labels.filter((marker,i)=>!i || marker.name!==labels[i-1].name);
}

let songSections = [], shownSection = -2;
function showSection(time) {
  const i = indexAt(songSections,time);
  if (shownSection === i) return;
  const list = el('sectionList');
  list.children[shownSection]?.removeAttribute('aria-current');
  list.children[i]?.setAttribute('aria-current','true');
  shownSection = i;
  el('sectionNow').textContent = songSections[i]?.name || '';
}
function sectionTimestamp(t) {
  const tenths=Math.round(t*10);
  return Math.floor(tenths/600)+':'+String(Math.floor(tenths/10)%60).padStart(2,'0')+','+(tenths%10);
}
function setSections(items) {
  songSections = items;
  el('sectionCompare').hidden=true;
  el('compareSections').disabled=!recordingKey && !currentRecording;
  const list = el('sectionList'); list.replaceChildren();
  el('sectionPanel').hidden = !items.length;
  el('sectionForm').hidden = true;
  el('sectionMsg').textContent = '';
  for (const entry of items) {
    const b = document.createElement('button');
    b.className = 'chip';
    b.textContent = sectionTimestamp(entry.t) + ' · ' + entry.name;
    b.onclick = () => {repeat = null; audio.currentTime = entry.t; refresh();};
    list.append(b);
  }
  shownSection = -2; rebuildChart();
}
function editSection(add,index) {
  audio.pause();
  const i = add ? -1 : (index ?? indexAt(songSections,audio.currentTime));
  const form = el('sectionForm');
  form.hidden = false; form.dataset.index = i;
  el('sectionName').value = add ? '' : songSections[i].name;
  const centiseconds = Math.round((add ? audio.currentTime : songSections[i].t) * 100);
  el('sectionMinutes').value = Math.floor(centiseconds / 6000);
  el('sectionSeconds').value = String((centiseconds % 6000) / 100).replace('.', ',');
  el('sectionMinutes').disabled = el('sectionSeconds').disabled = i === 0;
  el('removeSection').hidden = i <= 0;
  el('sectionMsg').textContent = '';
  el('sectionName').focus();
}
function commitSection(remove) {
  const i = Number(el('sectionForm').dataset.index);
  const next = songSections.slice();
  if (remove && i > 0) next.splice(i,1);
  else {
    const name = el('sectionName').value.trim();
    const minutes = el('sectionMinutes').value.trim();
    const seconds = el('sectionSeconds').value.trim().replace(',', '.');
    if (!/^\d+$/.test(minutes) || !/^\d{1,2}(?:\.\d{1,2})?$/.test(seconds) || Number(seconds) >= 60) {
      el('sectionMsg').textContent = 'Isi menit dengan angka bulat dan detik antara 0 dan 59,99.'; return;
    }
    const t = Number(minutes) * 60 + Number(seconds);
    if (!name || !Number.isFinite(t) || t < 0 || t >= songDuration ||
        next.some((s,n) => n !== i && Math.abs(s.t-t)<0.01)) {
      el('sectionMsg').textContent = 'Isi nama dan pilih waktu yang berbeda di dalam durasi lagu.'; return;
    }
    if (i >= 0) next[i] = {name,t}; else next.push({name,t});
    next.sort((a,b) => a.t-b.t); repeat = null; audio.currentTime = t;
  }
  setSections(next); refresh(); saveSong();
}
el('addSection').onclick = () => editSection(true);
el('editSection').onclick = () => editSection(false);
el('keepSection').onclick = () => commitSection(false);
el('removeSection').onclick = () => commitSection(true);
el('cancelSection').onclick = () => {el('sectionForm').hidden=true;el('sectionMsg').textContent='';};

el('compareSections').onclick = async () => {
  if(!recordingKey)return;
  const id=job;
  let buffer;
  try{buffer=await recordingForAnalysis()}catch{if(id===job)el('sectionMsg').textContent='Audio gagal disiapkan untuk analisis ulang.';return}
  if(!buffer||id!==job)return;
  const proposed=estimateSections(accompaniment || detailedChords,buffer);
  el('sectionProposal').textContent=proposed.map(s=>sectionTimestamp(s.t)+' · '+s.name).join('  /  ');
  el('sectionCompare').hidden=false;
  el('acceptSections').onclick=()=>{setSections(proposed);saveSong();};
};
el('dismissSections').onclick=()=>el('sectionCompare').hidden=true;
