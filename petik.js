
'use strict';
const el=id=>document.getElementById(id), audio=el('player');
const names='C C# D D# E F F# G G# A A# B'.split(' ');
const major='x32010 x46664 xx0232 x68886 022100 133211 244322 320003 466544 x02220 x13331 x24442'.split(' ');
const minor='x35543 x46654 xx0231 x68876 022000 133111 244222 355333 466444 x02210 x13321 x24432'.split(' ');
let chords=[],lines=[],url='',job=0,repeat=null,current=-2,activeLine=-2,ctx;
let currentFile=null,timingVersion=0;
let extendedChords=null;
let detailedChords=[],accompaniment=null,songDuration=0;
function showArrangement(){
  const simple=el('arrangement').value==='practice';
  if(simple && !accompaniment && songDuration>0)accompaniment=practiceChords(detailedChords,songDuration);
  const extended=el('arrangement').value==='extended';
  chords=extended?(extendedChords||[]):simple?(accompaniment||detailedChords):detailedChords;
  el('arrangementHint').textContent=extended?'Nada tunggal, power chord, inversi dan harmoni kompleks. Diagram memakai tuning standar.':simple?'Untuk mengiringi nyanyian. Perpindahan singkat dilewati.':'Semua perpindahan dan koreksi detail. Koreksi disimpan per tampilan.';
  el('editor').hidden=true;repeat=null;rebuildChart();
}
el('arrangement').onchange=()=>{showArrangement();saveSong()};
const dominant='x32310 x46464 xx0212 x68686 020100 131211 242322 320001 464544 x02020 x13131 x24242'.split(' ');
function draw(name){
 const chord=parseSymbol(name);if(!chord||chord.root===undefined)return '';
 const shapes={'':major,m:minor,'7':dominant};
 const preset=chord.bass===chord.root&&shapes[chord.quality];
 const shape=preset?preset[chord.root].split('').map(f=>f==='x'?-1:Number(f)):chordShape(name);
 if(!shape)return '';
 const frets=shape.map(f=>f<0?'x':f),used=shape.filter(f=>f>0),base=Math.max(...used)>4?Math.min(...used):1;
 let s='<svg viewBox="0 0 135 118" role="img" aria-label="Diagram '+name+'"><g stroke="#adc5b7">';for(let k=0;k<6;k++)s+='<path d="M'+(26+17*k)+' 24v76"/>';for(let k=0;k<5;k++)s+='<path d="M26 '+(24+19*k)+'h85"/>';s+='</g><g fill="#ffcf90" text-anchor="middle" font-size="13">';frets.forEach((f,k)=>{const x=26+17*k;s+=Number(f)>0?'<circle cx="'+x+'" cy="'+(34+(Number(f)-base)*19)+'" r="6"/>':'<text x="'+x+'" y="17">'+f+'</text>'});return s+'<text x="12" y="38">'+base+'</text></g></svg>'}
function renderChordStrip(index){
  const strip=el('chordStrip');
  const cards=document.createDocumentFragment();
  if(index>=0){
    chords.slice(index,index+3).forEach((entry,offset)=>{
      const card=document.createElement('li');
      card.className='cue';
      if(offset===0)card.setAttribute('aria-current','step');
      const role=document.createElement('small');
      role.textContent=['Sekarang','Berikutnya','Setelah itu'][offset];
      const symbol=document.createElement('strong');
      symbol.textContent=entry.name;
      card.append(role,symbol);
      const diagram=draw(entry.name);
      if(diagram)card.insertAdjacentHTML('beforeend',diagram);
      cards.append(card);
    });
  }
  strip.replaceChildren(cards);
}
function indexAt(items,t){let a=0,b=items.length;while(a<b){let m=(a+b)>>1;if(items[m].t<=t)a=m+1;else b=m}return a-1}
function button(label,t,parent){const b=document.createElement('button');b.className='chip';b.textContent=label;b.onclick=()=>{repeat=null;audio.currentTime=t;refresh()};el(parent).append(b)}
const cueLead=el('cueLead');
try{
  const stored=localStorage.getItem('petik-cue-lead-ms');
  if(Array.from(cueLead.options).some(option=>option.value===stored))cueLead.value=stored;
}catch{}
cueLead.onchange=()=>{
  try{localStorage.setItem('petik-cue-lead-ms',cueLead.value)}catch{}
  refresh();
};
function chordDisplayTime(t,playing,ms,loop){
  if(!playing)return t;
  const shown=t+ms/1000;
  if(loop&&t>=loop.start&&t<loop.end)return Math.max(loop.start,Math.min(loop.end-.000001,shown));
  return Math.max(0,shown);
}
function refresh(highlightsOnly=false){let t=audio.currentTime;if(repeat&&(t>=repeat.end||audio.ended)&&t>=repeat.start){audio.currentTime=repeat.start;t=repeat.start;if(audio.ended)audio.play().catch(()=>{})}
 showSection(t);
 const displayTime=chordDisplayTime(t,!audio.paused&&!audio.ended,Number(cueLead.value),repeat);
 const i=indexAt(chords,displayTime),j=lines.reduce((last,l,n)=>l.t!==null&&l.t<=t?n:last,-1);
 highlightChart(displayTime);
 if(i!==current){current=i;renderChordStrip(i)}
 if(j!==activeLine){el('lyrics').children[activeLine]?.classList.remove('active');el('lyrics').children[j]?.classList.add('active');activeLine=j;el('line').textContent=lines[j]?.text||''}
 if(highlightsOnly===true)return;
 el('correct').disabled=i<0;el('rangeLoop').textContent=repeat?.type==='range'?'Matikan pengulangan':'Ulang segmen';el('loop').disabled=i<0;el('again').disabled=j<0||!Number.isFinite(audio.duration);el('mark').disabled=!url||!lines.some(l=>l.t===null);el('loop').textContent=repeat?.type==='chord'?'Matikan pengulangan':'Ulang chord ini';el('again').textContent=repeat?.type==='line'?'Matikan pengulangan':'Ulang baris ini'}
function loop(type,list,i){if(repeat?.type===type){repeat=null;refresh();return}const start=list[i].t,end=list[i+1]?.t??audio.duration;if(!(end>start))return;repeat={type,start,end};audio.currentTime=start;audio.play().catch(()=>{});refresh()}
el('loop').onclick=()=>loop('chord',chords,current);el('again').onclick=()=>loop('line',lines,activeLine);
let paintFrame=0;
function stopPainting(){cancelAnimationFrame(paintFrame);paintFrame=0}
function paint(){
  paintFrame=0;
  if(audio.paused||audio.ended||document.hidden)return;
  refresh(true);paintFrame=requestAnimationFrame(paint);
}
function resumePainting(){if(!paintFrame)paint()}
audio.addEventListener('playing',resumePainting);
audio.addEventListener('pause',()=>{stopPainting();refresh()});
audio.addEventListener('ended',stopPainting);
audio.addEventListener('seeked',()=>refresh());
document.addEventListener('visibilitychange',()=>{if(document.hidden)stopPainting();else resumePainting()});
audio.ontimeupdate=audio.onloadedmetadata=refresh;audio.onended=()=>{if(repeat){audio.currentTime=repeat.start;audio.play().catch(()=>{})}};
audio.onerror=()=>{el('playStatus').textContent='Pemutar gagal membuka audio. Pilih MP3, WAV, atau M4A yang sudah tersimpan di perangkat.'};
audio.onloadeddata=()=>{el('playStatus').textContent='Audio siap. Ketuk ▶ untuk memutar.'};
audio.onplaying=()=>{el('playStatus').textContent='Sedang diputar'};
el('file').onchange=e=>{const f=e.target.files[0];e.target.value='';if(f)openSong(f)};
el('demo').onclick=async()=>{const previous=job;try{const r=await fetch('./contoh.wav');if(!r.ok)throw Error();const blob=await r.blob();if(previous===job)openSong(new File([blob],'Contoh C dan Am.wav',{type:'audio/wav'}))}catch{el('status').textContent='Contoh gagal dibuka.'}};
async function openSong(file,saved=null){
  const id=++job;timingVersion=0;
  analysisWorker?.terminate();analysisWorker=null;resetRecording();
  recordingKey=null;currentFile=file;el('editor').hidden=true;el('saveState').textContent='';
  audio.pause();audio.removeAttribute('src');if(url)URL.revokeObjectURL(url);url=null;
  if(!saved){url=URL.createObjectURL(file);audio.src=url}audio.load();
  repeat=null;chords=[];setSections([]);extendedChords=null;detailedChords=[];accompaniment=null;songDuration=0;el('arrangement').value='practice';lines=[];current=activeLine=-2;
  el('chart').replaceChildren();el('lyrics').replaceChildren();el('words').value='';refresh();
  el('status').textContent='Membaca '+file.name+'…';
  try{
    const fromCollection=Boolean(saved);
    const bytes=await file.arrayBuffer();
    const digest=await crypto.subtle.digest('SHA-256',bytes);
    const key=Array.from(new Uint8Array(digest),b=>b.toString(16).padStart(2,'0')).join('');
    if(id!==job)return;
    if(fromCollection){
      if(key!==saved.key || !bytes.byteLength){
        el('status').textContent='Audio koleksi tidak lengkap. Pilih kembali file asli untuk memulihkannya.';
        return;
      }
      url=URL.createObjectURL(new Blob([bytes],{type:file.type}));audio.src=url;audio.load();
    }
    if(!saved)saved=await readRecord('songs',key).catch(()=>null);
    if(id!==job)return;
    const embedded=embeddedLyrics(bytes);
    if(saved){
      extendedChords=saved.extendedChords??null;timingVersion=saved.timingVersion||0;recordingKey=key;detailedChords=saved.chords;accompaniment=saved.accompaniment??null;songDuration=saved.duration||0;
      el('arrangement').value=['extended','detail'].includes(saved.arrangement)?saved.arrangement:'practice';lines=saved.lines;el('words').value=saved.words;
      setSections(saved.sections || []);showArrangement();renderLines();el('status').textContent=file.name+' · Koleksi lokal';el('saveState').textContent='Koreksi tersimpan dimuat.';
    }else if(embedded){
      el('words').value=embedded;parse();notice.textContent='Lirik dibaca dari file lagu.';
    }
    if(saved && timingVersion>=1 && extendedChords && songSections.length){
      if(!fromCollection && saved.file!==file)saveSong();
      el('compareSections').disabled=false;transcribeButton.disabled=false;
      notice.textContent=el('words').value.trim()?'Lirik tersimpan dimuat.':'Transkripsi vokal tersedia saat diperlukan.';
      return;
    }
    ctx??=new (window.OfflineAudioContext||window.webkitOfflineAudioContext)(1,1,22050);
    const buffer=await ctx.decodeAudioData(bytes);if(id!==job)return;
    songDuration=buffer.duration;prepareRecording(buffer,embedded);el("compareSections").disabled=false;const onlyExtended=Boolean(saved && timingVersion>=1);function fillSections(){
      if(songSections.length)return false;
      setSections(estimateSections(accompaniment || detailedChords,buffer));return true;
    }
    if(onlyExtended&&extendedChords){if(fillSections())saveSong();showArrangement();return}
    const samples=new Float32Array(buffer.length);
    for(let c=0;c<buffer.numberOfChannels;c++){
      const channel=buffer.getChannelData(c);
      for(let j=0;j<samples.length;j++)samples[j]+=channel[j]/buffer.numberOfChannels;
    }
    const worker=new Worker('./harmony.js');analysisWorker=worker;
    worker.onmessage=({data})=>{
      if(id!==job)return;
      if(data.progress!==undefined){el('status').textContent='Membaca chord · '+Math.round(data.progress*100)+'%';return}
      worker.terminate();analysisWorker=null;
      if(data.error){el('status').textContent='Pembacaan chord gagal.';return}
      extendedChords=data.extended;
      if(onlyExtended){fillSections();showArrangement();saveSong();el('status').textContent=file.name+' · Koleksi lokal';return}
      if(saved){
        detailedChords=upgradeTiming(detailedChords,data.original,data.chords,songDuration);
        accompaniment=accompaniment?upgradeTiming(accompaniment,data.originalSimple,data.simple,songDuration):data.simple;
      }else{detailedChords=data.chords;accompaniment=data.simple}
      timingVersion=1;recordingKey=key;fillSections();showArrangement();saveSong();
      el('status').textContent=file.name+' · Analisis selesai';
    };
    worker.onerror=()=>{if(id===job){worker.terminate();analysisWorker=null;el('status').textContent='Pembacaan chord gagal.'}};
    worker.postMessage({samples,rate:buffer.sampleRate,onlyExtended},[samples.buffer]);
  }catch{if(id===job)el('status').textContent='Gagal membaca audio. Coba MP3 atau WAV lokal.'}
}
function renderLines(){el('lyrics').replaceChildren();lines.forEach(l=>{button(l.text,l.t,'lyrics');el('lyrics').lastChild.disabled=l.t===null});activeLine=-2;refresh()}
function parse(){repeat=null;const parsed=[];for(const row of el('words').value.split(/\r?\n/)){const tags=[...row.matchAll(/\[(\d+):(\d+(?:\.\d+)?)\]/g)],text=row.replace(/\[[^\]]*\]/g,'').trim();if(!text)continue;if(tags.length)for(const m of tags)parsed.push({text,t:Number(m[1])*60+Number(m[2])});else parsed.push({text,t:null})}lines=parsed.sort((a,b)=>(a.t??Infinity)-(b.t??Infinity));renderLines();saveSong()}
el('apply').onclick=parse;el('lrc').onchange=async e=>{const f=e.target.files[0];if(f){el('words').value=await f.text();parse()}};el('mark').onclick=()=>{const i=lines.findIndex(l=>l.t===null);if(i<0)return;if(i&&audio.currentTime<=lines[i-1].t){el('status').textContent='Geser pemutar melewati waktu baris sebelumnya.';return}lines[i].t=audio.currentTime;el('words').value=lines.map(l=>{if(l.t===null)return l.text;const cs=Math.round(l.t*100);return '['+Math.floor(cs/6000)+':'+String(Math.floor(cs/100)%60).padStart(2,'0')+'.'+String(cs%100).padStart(2,'0')+']'+l.text}).join('\n');renderLines();saveSong()};
if(window.Capacitor?.isNativePlatform?.()){el('offline').textContent='Aplikasi terpasang di perangkat.'}else if('serviceWorker' in navigator){navigator.serviceWorker.register('./sw.js').then(()=>navigator.serviceWorker.ready).then(()=>{el('offline').textContent='Siap digunakan offline di browser ini.'}).catch(()=>{el('offline').textContent='Penyimpanan offline belum tersedia di browser ini.'})}
