// Read plain lyrics in ID3 USLT frames and iTunes ©lyr atoms.
function embeddedLyrics(buffer) {
  const bytes = new Uint8Array(buffer);
  const view = new DataView(buffer);
  const four = i => String.fromCharCode(...bytes.subarray(i,i+4));
  const size7 = i => bytes.subarray(i,i+4).reduce((n,b)=>n*128+(b&127),0);
  if (four(0).startsWith('ID3') && bytes.length>=10) {
    const version=bytes[3], end=Math.min(bytes.length,10+size7(6));
    if (![3,4].includes(version) || bytes[5]&128) return '';
    let i=10;
    if(bytes[5]&64 && i+4<=end) i+=version===4?size7(i):4+view.getUint32(i);
    while(i+10<=end){
      const tag=four(i), length=version===4?size7(i+4):view.getUint32(i+4);
      const start=i+10,limit=start+length;
      if(!length||limit>end)break;
      if(tag==='USLT' && length>=5 && bytes[i+9]===0){
        const enc=bytes[start], wide=enc===1||enc===2;
        const step=wide?2:1, desc=start+4;
        let pos=desc;
        while(pos+step<=limit && (bytes[pos]!==0 || (wide&&bytes[pos+1]!==0)))pos+=step;
        pos+=step;
        const be=enc===2||bytes[pos]===254||(bytes[pos]!==255&&bytes[desc]===254);
        const codec=wide?(be?'utf-16be':'utf-16le'):(enc===3?'utf-8':'iso-8859-1');
        if(pos<limit)return new TextDecoder(codec).decode(bytes.subarray(pos,limit)).replace(/\0+$/,'').trim();
      }
      i=limit;
    }
  }
  function atoms(from,end,depth,lyrics=false){
    if(depth>8)return '';
    while(from+8<=end){
      const type=four(from+4);let size=view.getUint32(from),header=8;
      if(size===1){if(from+16>end||view.getUint32(from+8)!==0)return '';size=view.getUint32(from+12);header=16}
      else if(size===0)size=end-from;
      if(size<header||from+size>end)return '';
      const body=from+header, stop=from+size;
      if(lyrics&&type==='data'&&body+8<stop)return new TextDecoder().decode(bytes.subarray(body+8,stop)).trim();
      if(['moov','udta','meta','ilst','©lyr'].includes(type)){
        const found=atoms(body+(type==='meta'?4:0),stop,depth+1,type==='©lyr');
        if(found)return found;
      }
      from=stop;
    }return '';
  }
  return four(4)==='ftyp'?atoms(0,bytes.length,0):'';
}
