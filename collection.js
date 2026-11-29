const collectionDB=new Promise((resolve,reject)=>{
  const request=indexedDB.open('petik-recordings',1);
  request.onupgradeneeded=()=>{
    request.result.createObjectStore('songs');
    request.result.createObjectStore('titles');
  };
  request.onsuccess=()=>resolve(request.result);
  request.onerror=()=>reject(request.error);
});
let recordingKey=null,analysisWorker=null;
async function readRecord(store,key){
  const db=await collectionDB;
  return new Promise((resolve,reject)=>{
    const table=db.transaction(store).objectStore(store);
    const req=key===undefined?table.getAll():table.get(key);
    req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error);
  });
}
async function listSongs(){
  const list=el('collection');
  try{
    const titles=await readRecord('titles');list.replaceChildren();
    for(const item of titles.sort((a,b)=>a.name.localeCompare(b.name))){
      const b=document.createElement('button');b.textContent=item.name;b.className='chip';
      b.onclick=async()=>{try{const song=await readRecord('songs',item.key);await openSong(song.file,song)}catch{el('saveState').textContent='Rekaman gagal dibuka.'}};
      list.append(b);
    }
    if(!titles.length)list.textContent='Lagu yang selesai dianalisis akan muncul di sini.';
  }catch{list.textContent='Koleksi lokal tidak tersedia di browser ini.'}
}
async function saveSong(){
  if(!recordingKey||!currentFile||!detailedChords.length)return;
  const key=recordingKey, file=currentFile;
  const record={key,file,sections:songSections.map(s=>({...s})),timingVersion,extendedChords:extendedChords?.map(x=>({...x}))??null,chords:detailedChords.map(x=>({...x})),accompaniment:accompaniment?.map(x=>({...x}))??null,arrangement:el('arrangement').value,duration:songDuration,lines:lines.map(x=>({...x})),words:el('words').value};
  try{
    const db=await collectionDB;
    await new Promise((resolve,reject)=>{
      const tx=db.transaction(['songs','titles'],'readwrite');
      tx.objectStore('songs').put(record,key);
      tx.objectStore('titles').put({key,name:file.name},key);
      tx.oncomplete=resolve;tx.onerror=tx.onabort=()=>reject(tx.error);
    });
    if(recordingKey===key)el('saveState').textContent='Tersimpan di perangkat ini.';
    await listSongs();
  }catch{if(recordingKey===key)el('saveState').textContent='Gagal menyimpan. Periksa ruang kosong perangkat.'}
}
let chartCues=[], chartActive=null;
const chartPanel=el('chart'), chartDetails=chartPanel.closest('details');
function followActiveChord(){
  if(!chartActive || !chartDetails.open || !el('chartFollow').checked || el('chartEditMode').checked)return;
  const panel=chartPanel.getBoundingClientRect(), cue=chartActive.getBoundingClientRect();
  const margin=Math.min(24,chartPanel.clientHeight/8);
  if(cue.top>=panel.top+margin && cue.bottom<=panel.bottom-margin)return;
  const top=chartPanel.scrollTop+cue.top-panel.top-chartPanel.clientHeight*.35;
  chartPanel.scrollTo({top:Math.max(0,top),behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth'});
}
chartDetails.addEventListener('toggle',followActiveChord);
el('chartFollow').addEventListener('change',followActiveChord);
el('chartEditMode').addEventListener('change',followActiveChord);
audio.addEventListener('playing',followActiveChord);
function highlightChart(time){
  const cue=chartCues[indexAt(chartCues,time)]?.button;
  if(cue===chartActive)return;
  chartActive?.classList.remove('active');
  chartActive?.removeAttribute('aria-current');
  cue?.classList.add('active');
  cue?.setAttribute('aria-current','step');
  chartActive=cue;
  followActiveChord();
}
function rebuildChart(){
  const chart=el('chart'), content=document.createDocumentFragment();
  chartCues=[];chartActive=null;
  let row=content, chordIndex=0;
  function appendCue(index,time){
    const b=document.createElement('button');
    b.className='chip';b.textContent=chords[index].name;
    b.onclick=()=>{
      repeat=null;audio.currentTime=time;
      if(el('chartEditMode').checked)openChordEditor(index);
      refresh();
    };
    chartCues.push({t:time,button:b});row.append(b);
  }
  function appendBefore(end){
    while(chordIndex<chords.length && chords[chordIndex].t<end){
      appendCue(chordIndex,chords[chordIndex].t);chordIndex++;
    }
  }
  songSections.forEach((section,i)=>{
    appendBefore(section.t);
    const group=document.createElement('div'),header=document.createElement('div');
    group.className='chartGroup';header.className='chartHeader';
    const title=document.createElement('h3'),time=document.createElement('small');
    title.textContent=section.name;time.textContent=sectionTimestamp(section.t);
    const edit=document.createElement('button');edit.textContent='Edit bagian';
    edit.setAttribute('aria-label','Edit bagian '+section.name+' '+time.textContent);
    edit.onclick=()=>{
      repeat=null;audio.currentTime=section.t;
      el('sectionForm').closest('details').open=true;
      editSection(false,i);refresh();
    };
    header.append(title,time,edit);row=document.createElement('div');
    group.append(header,row);content.append(group);
    if(chordIndex>0 && chords[chordIndex]?.t!==section.t)appendCue(chordIndex-1,section.t);
  });
  appendBefore(Infinity);chart.replaceChildren(content);
  current=-2;refresh();
}
function openChordEditor(index){
 if(!chords[index])return;
 const entry=chords[index];audio.pause();el('editor').hidden=false;
 el('editor').dataset.index=index;el('editName').value=entry.name;el('editTime').value=entry.t.toFixed(2);
 el('editName').focus();
}
el('correct').onclick=()=>openChordEditor(current);
el('commitEdit').onclick=()=>{
 const i=Number(el('editor').dataset.index),t=Number(el('editTime').value);
 if(!chords[i]||el('editTime').value===''||!Number.isFinite(t)||t<0||(i===0?t!==0:t<=chords[i-1].t)||t>=(chords[i+1]?.t??audio.duration)){
   el('saveState').textContent='Awal chord harus berada di antara dua penanda lain. Chord pertama dimulai di 0.';return;
 }
 const input=el('editName').value.trim();
 const riff=/^Nada ([A-G][b#]?)$/i.exec(input);
 const parsed=parseSymbol(input);
 const label=riff?'Nada '+pitchNames[pitchClass(riff[1][0].toUpperCase()+riff[1].slice(1))]:parsed?.name;
 if(!label && !/^[A-G][b#♭♯]?[A-Za-z0-9#♯♭°øΔ+(),/−-]{0,35}$/.test(input)){
   el('saveState').textContent='Gunakan simbol seperti E5, G7(b9,#11), D/F# atau Nada E.';return;
 }
 chords[i]={name:label||input,t,edited:true};el('editor').hidden=true;repeat=null;audio.currentTime=t;rebuildChart();saveSong();
};
for(const root of names)for(const suffix of Object.keys(chordTypes)){
 el('chordNames').append(new Option(root+suffix,root+suffix));
}
el('cancelEdit').onclick=()=>el('editor').hidden=true;
el('rangeLoop').onclick=()=>{
 if(repeat?.type==='range'){repeat=null;refresh();return}
 const start=Number(el('rangeStart').value),end=Number(el('rangeEnd').value);
 if(!Number.isFinite(audio.duration)||start<0||end<=start||end>audio.duration){el('saveState').textContent='Periksa awal dan akhir segmen dalam detik.';return}
 repeat={type:'range',start,end};audio.currentTime=start;audio.play().catch(()=>{});refresh();
};
listSongs();
