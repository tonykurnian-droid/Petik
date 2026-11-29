let transcriptionToken=0;
let currentRecording, lyricsWorker, transcribing=false;
const transcribeButton=document.getElementById('transcribe');
const notice=document.getElementById('lyricStatus');
function stopTranscription(){
  transcriptionToken++;lyricsWorker?.terminate(); lyricsWorker=null;transcribing=false;
  transcribeButton.textContent='Coba transkripsi vokal';
}
function resetRecording(){
  clearDraft();stopTranscription();currentRecording=null;transcribeButton.disabled=true;
  notice.textContent='Mencari lirik dalam file…';
}
function prepareRecording(buf,embedded){
  currentRecording=buf;transcribeButton.disabled=false;
  if(embedded||document.getElementById('words').value.trim())return;
  notice.textContent='File ini tidak memuat lirik yang bisa dibaca. Untuk mencoba transkripsi, pilih bahasa lagu. Model perlu internet saat pertama digunakan.';
}
async function recordingForAnalysis(){
  if(currentRecording)return currentRecording;
  const id=job,bytes=await currentFile.arrayBuffer();
  if(id!==job)return null;
  ctx??=new (window.OfflineAudioContext||window.webkitOfflineAudioContext)(1,1,22050);
  const buffer=await ctx.decodeAudioData(bytes);
  if(id!==job)return null;
  currentRecording=buffer;return buffer;
}
async function startTranscription(){
  if(!currentFile||transcribing)return;
  transcribing=true;const id=job, token=++transcriptionToken;
  clearDraft();const original=el('words').value;
  const language=el('vocalLanguage').value;
  transcribeButton.textContent='Batalkan pembacaan vokal';
  notice.textContent='Menyiapkan audio…';
  try{
    const buffer=await recordingForAnalysis();
    if(!buffer||id!==job||token!==transcriptionToken)return;
    const mixer=new OfflineAudioContext(1,Math.ceil(buffer.duration*16000),16000);
    const source=mixer.createBufferSource();source.buffer=buffer;source.connect(mixer.destination);source.start();
    const mono=new Float32Array((await mixer.startRendering()).getChannelData(0));
    if(id!==job||token!==transcriptionToken||!transcribing)return;
    const worker=new Worker('./transcribe.js',{type:'module'});lyricsWorker=worker;
    function fail(){
      stopTranscription();
      notice.textContent='Pembacaan vokal gagal. Saat pertama dipakai, sambungkan internet untuk mengunduh model. Jika unduhan sudah selesai, coba rekaman yang lebih pendek.';
    }
    worker.onerror=fail;
    worker.onmessage=({data})=>{
      if(id!==job||worker!==lyricsWorker)return;
      if(data.unreadable){
        stopTranscription();clearDraft();
        notice.textContent='Vokal belum terbaca dengan andal. Petik mendeteksi frasa berulang. Gunakan lirik bawaan atau impor LRC untuk latihan.';
        return;
      }
      if(data.error){fail();return}
      if(data.status){notice.textContent=data.status;return}
      const result=data.result;
      const output=(result.chunks||[]).map(part=>{
        const seconds=part.timestamp?.[0];
        if(!Number.isFinite(seconds))return part.text.trim();
        const stamp= Math.round(seconds*100);
        return '['+String(Math.floor(stamp/6000)).padStart(2,'0')+':'+String(Math.floor(stamp/100)%60).padStart(2,'0')+'.'+String(stamp%100).padStart(2,'0')+']'+part.text.trim();
      }).join('\n')||result.text.trim();
      stopTranscription();
      if(original!==el('words').value){notice.textContent='Lirik yang sedang lu edit tetap tersimpan di kolom.';return}
      if(output){el('draft').value=output;el('review').hidden=false;notice.textContent='Draf perkiraan. Putar lagu untuk memeriksa dan mengoreksi kata-katanya.'}
      else notice.textContent='Belum ada vokal yang terbaca.';
    };
    worker.postMessage({mono,language},[mono.buffer]);
  }catch{if(id===job){stopTranscription();notice.textContent='Gagal menyiapkan audio untuk pembacaan vokal.'}}
}
function clearDraft(){
  el('draft').value='';el('review').hidden=true;
}
el('acceptDraft').onclick=()=>{
  const draft=el('draft').value.trim();
  if(!draft)return;
  el('words').value=draft;parse();clearDraft();
  notice.textContent='Draf yang lu pilih sudah dipakai untuk latihan.';
};
el('discardDraft').onclick=()=>{clearDraft();notice.textContent='Draf dibuang.'};
transcribeButton.onclick=()=>{
  if(transcribing){stopTranscription();notice.textContent='Pembacaan vokal dibatalkan.';return}
  startTranscription();
};
