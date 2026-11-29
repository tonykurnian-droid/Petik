const pitchNames='C C# D D# E F F# G G# A A# B'.split(' ');
const chordTypes={
  '':[0,4,7],m:[0,3,7],'5':[0,7],dim:[0,3,6],aug:[0,4,8],sus2:[0,2,7],sus4:[0,5,7],
  '6':[0,4,7,9],m6:[0,3,7,9],'7':[0,4,7,10],maj7:[0,4,7,11],m7:[0,3,7,10],
  mMaj7:[0,3,7,11],dim7:[0,3,6,9],m7b5:[0,3,6,10],'7b5':[0,4,6,10],'7#5':[0,4,8,10],
  '7sus4':[0,5,7,10],'7sus2':[0,2,7,10],add9:[0,4,7,14],madd9:[0,3,7,14],
  add11:[0,4,7,17],madd11:[0,3,7,17],'6/9':[0,4,7,9,14],'m6/9':[0,3,7,9,14],
  '9':[0,4,7,10,14],maj9:[0,4,7,11,14],m9:[0,3,7,10,14],
  '11':[0,4,7,10,14,17],m11:[0,3,7,10,14,17],maj11:[0,4,7,11,14,17],
  '13':[0,4,7,10,14,21],m13:[0,3,7,10,14,21],maj13:[0,4,7,11,14,21],
  '7b9':[0,4,7,10,13],'7#9':[0,4,7,10,15],'7#11':[0,4,7,10,18],'7b13':[0,4,7,10,20],
  'maj7#11':[0,4,7,11,18],'9sus4':[0,5,7,10,14]
};
function pitchClass(s){
  return ({C:0,D:2,E:4,F:5,G:7,A:9,B:11}[s[0]]+(s[1]==='#'?1:s[1]==='b'?-1:0)+12)%12;
}
function parseSymbol(text){
  const clean=text.trim().replaceAll('♭','b').replaceAll('♯','#');
  if(clean==='—')return {name:clean};
  const m=/^([A-Ga-g][b#]?)(.*?)(?:\/([A-Ga-g][b#]?))?$/.exec(clean);
  if(!m)return null;
  const root=pitchClass(m[1][0].toUpperCase()+m[1].slice(1)),bass=m[3]?pitchClass(m[3][0].toUpperCase()+m[3].slice(1)):root;
  const aliases={min:'m',maj:'',sus:'sus4','+':'aug','°':'dim','ø':'m7b5','ø7':'m7b5','°7':'dim7',M7:'maj7'};
  const suff=m[2],quality=Object.hasOwn(aliases,suff)?aliases[suff]:suff;
  if(!Object.hasOwn(chordTypes,quality))return null;
  return {root,bass,quality,name:pitchNames[root]+quality+(bass!==root?'/'+pitchNames[bass]:'')};
}
// Search playable four-fret shapes in standard tuning. Require every listed
// tone for smaller chords, allow the fifth to be omitted for extended voicings.
const shapeCache=new Map();
function chordShape(symbol){
  if(shapeCache.has(symbol))return shapeCache.get(symbol);
  const chord=parseSymbol(symbol);if(!chord||chord.root===undefined)return null;
  const {root,bass,quality}=chord;
  if(quality==='5'&&bass===root){
    const eFret=(root-4+12)%12,aFret=(root-9+12)%12;
    return eFret<=aFret?[eFret,eFret+2,eFret+2,-1,-1,-1]:[-1,aFret,aFret+2,aFret+2,-1,-1];
  }
  const tones=chordTypes[quality].map(step=>(root+step)%12);
  const required=new Set(tones.filter((v,i)=>tones.length<5||chordTypes[quality][i]!==7));
  const tuning=[40,45,50,55,59,64];
  let best=null,minimum=Infinity;
  for(let pos=1;pos<=12;pos++){
    const options=tuning.map(open=>[-1,0,...[0,1,2,3].map(i=>pos+i)].filter(f=>f<0||tones.includes((open+f)%12)||(open+f)%12===bass));
    const shape=[];
    function visit(string,lowest){
      if(string===6){
        const played=shape.map((f,i)=>f<0?-1:(tuning[i]+f)%12);
        if(![...required].every(t=>played.includes(t)))return;
        const held=shape.filter(f=>f>0);
        const fingers=new Set(held).size;if(fingers>4)return;
        const used=shape.filter(f=>f>=0).length;
        const cost=(Math.max(0,...held))*.6+held.length*.25+shape.slice(shape.findIndex(f=>f>=0)).filter(f=>f<0).length*4+Math.abs(used-(quality==='5'?3:5));
        if(cost<minimum){minimum=cost;best=shape.slice()}
        return;
      }
      for(const fret of options[string]){
        const midi=tuning[string]+fret;
        if(fret>=0&&(lowest===null?midi%12!==bass:midi<lowest))continue;
        shape.push(fret);visit(string+1,lowest??(fret>=0?midi:null));shape.pop();
      }
    }
    visit(0,null);
  }
  shapeCache.set(symbol,best);return best;
}
