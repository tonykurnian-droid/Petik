// Keep a separate, editable accompaniment so the detailed transcription
// and corrections in either arrangement are available after changing views.
function practiceChords(detailed,duration){
  if(!detailed.length)return [];
  const sustained=detailed.filter((entry,i)=>{
    const end=detailed[i+1]?.t??duration;
    return end-entry.t>=1.5;
  });
  if(!sustained.length){
    let longest=0;
    for(let i=1;i<detailed.length;i++){
      const span=j=>(detailed[j+1]?.t??duration)-detailed[j].t;
      if(span(i)>span(longest))longest=i;
    }
    return [{t:0,name:detailed[longest].name}];
  }
  const result=[];
  for(const entry of sustained){
    if(result.length&&result[result.length-1].name===entry.name)continue;
    result.push({t:result.length?entry.t:0,name:entry.name});
  }
  return result;
}

// Upgrade untouched detector timestamps while retaining user-edited markers.
function upgradeTiming(track,original,updated,duration){
  const moves=new Map(original.map((row,i)=>[row.name+'@'+row.t,updated[i].t]));
  return track.map((row,i)=>{
    const t=moves.get(row.name+'@'+row.t);
    if(!i||row.edited||t===undefined)return row;
    const lower=(row.t+track[i-1].t)/2,upper=(row.t+(track[i+1]?.t??duration))/2;
    return t>lower&&t<upper?{...row,t}:row;
  });
}
