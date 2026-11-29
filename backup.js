// Eight magic bytes, a 32-bit manifest length, its SHA-256, then JSON and audio.
const backupMagic='PETIK001', prefixSize=44;
const backupEncoder=new TextEncoder();
async function backupDigest(bytes){
  return new Uint8Array(await crypto.subtle.digest('SHA-256',bytes));
}
function backupHex(bytes){
  return Array.from(bytes,b=>b.toString(16).padStart(2,'0')).join('');
}
async function packCollection(records){
  const entries=[],audioParts=[];
  for(const {file,...record} of records){
    if(!file.size || backupHex(await backupDigest(await file.arrayBuffer()))!==record.key)
      throw Error('Audio koleksi tidak lengkap. Pilih kembali file asli untuk '+file.name+'.');
    entries.push({record,name:file.name,type:file.type,size:file.size,lastModified:file.lastModified});
    audioParts.push(file);
  }
  const manifest=backupEncoder.encode(JSON.stringify(entries));
  const header=new Uint8Array(prefixSize);
  header.set(backupEncoder.encode(backupMagic));
  new DataView(header.buffer).setUint32(8,manifest.length);
  header.set(await backupDigest(manifest),12);
  return new Blob([header,manifest,...audioParts],{type:'application/octet-stream'});
}
function validSongRecord(r){
  if(!r || !/^[a-f0-9]{64}$/.test(r.key) || !Number.isFinite(r.duration) || r.duration<=0)return false;
  const track=rows=>Array.isArray(rows) && rows.every((x,i)=>x && typeof x.name==='string' &&
    Number.isFinite(x.t) && x.t>=0 && (!i || x.t>=rows[i-1].t));
  const safeSymbols=rows=>rows==null || (track(rows) && rows.every(x=>!/[<>"&]/.test(x.name)));
  return [r.chords,r.extendedChords,r.accompaniment].every(safeSymbols) && track(r.chords) && r.chords.length>0 &&
    (r.sections==null || track(r.sections)) &&
    typeof r.words==='string' && Array.isArray(r.lines) && r.lines.every(x=>x &&
      typeof x.text==='string' && (x.t===null || Number.isFinite(x.t)));
}
async function unpackCollection(blob){
  const invalid=()=>Error('File cadangan rusak atau formatnya tidak didukung.');
  const header=new Uint8Array(await blob.slice(0,prefixSize).arrayBuffer());
  if(header.length!==prefixSize || new TextDecoder().decode(header.slice(0,8))!==backupMagic)throw invalid();
  const length=new DataView(header.buffer).getUint32(8);
  let offset=prefixSize+length;
  if(offset>blob.size)throw invalid();
  const manifest=await blob.slice(prefixSize,offset).arrayBuffer();
  if(backupHex(await backupDigest(manifest))!==backupHex(header.slice(12)))throw invalid();
  const entries=JSON.parse(new TextDecoder().decode(manifest));
  if(!Array.isArray(entries) || !entries.length)throw invalid();
  const records=[],seen=new Set();
  for(const entry of entries){
    const {record,name,type,size,lastModified}=entry;
    if(!validSongRecord(record) || seen.has(record.key) || typeof name!=='string' ||
      typeof type!=='string' || !Number.isSafeInteger(size) || size<=0 || offset+size>blob.size)throw invalid();
    const audio=blob.slice(offset,offset+size);
    if(backupHex(await backupDigest(await audio.arrayBuffer()))!==record.key)throw invalid();
    records.push({...record,file:new File([audio],name,{type,lastModified})});
    seen.add(record.key);offset+=size;
  }
  if(offset!==blob.size)throw invalid();
  return records;
}
async function mergeCollection(records){
  const db=await collectionDB;
  return new Promise((resolve,reject)=>{
    let added=0;
    const tx=db.transaction(['songs','titles'],'readwrite');
    const songs=tx.objectStore('songs'),titles=tx.objectStore('titles');
    tx.onabort=()=>reject(tx.error || Error('Impor terhenti.'));
    tx.oncomplete=()=>resolve(added);
    for(const record of records){
      const exists=songs.count(record.key);
      exists.onsuccess=()=>{
        if(exists.result)return;
        songs.add(record,record.key);
        titles.put({key:record.key,name:record.file.name},record.key);
        added++;
      };
    }
  });
}
let backupUrl=null;
async function runBackup(action){
  const status=el('backupStatus');
  el('exportBackup').disabled=el('importBackup').disabled=true;
  el('downloadBackup').hidden=true;
  if(backupUrl){URL.revokeObjectURL(backupUrl);backupUrl=null;}
  status.textContent='Memproses cadangan…';
  try{await action(status)}catch(error){
    status.textContent=error.name==='QuotaExceededError'?'Ruang penyimpanan tidak cukup untuk impor.':
      error instanceof SyntaxError?'Isi cadangan tidak bisa dibaca.':error.message || 'Cadangan gagal diproses.';
  }finally{el('exportBackup').disabled=el('importBackup').disabled=false;}
}
el('exportBackup').onclick=()=>runBackup(async status=>{
  const records=await readRecord('songs');
  if(!records.length){status.textContent='Koleksi masih kosong.';return}
  const blob=await packCollection(records),link=el('downloadBackup');
  backupUrl=URL.createObjectURL(blob);link.href=backupUrl;
  link.download='Petik-'+new Date().toISOString().slice(0,10)+'.petik';link.hidden=false;
  status.textContent=records.length+' lagu siap. Ketuk Simpan file cadangan.';
});
el('importBackup').onclick=()=>el('backupFile').click();
el('backupFile').onchange=event=>{
  const file=event.target.files[0];event.target.value='';if(!file)return;
  runBackup(async status=>{
    const records=await unpackCollection(file),added=await mergeCollection(records);
    await listSongs();status.textContent='Impor selesai. '+added+' lagu ditambahkan, '+(records.length-added)+' sudah ada.';
  });
};
