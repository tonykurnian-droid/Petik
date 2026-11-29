// Check within a timestamped segment so choruses in separate sections can repeat.
function containsPhraseLoop(text){
  const words=text.toLowerCase().normalize('NFKC').replace(/[’']/gu,'').match(/[\p{L}\p{N}]+/gu)||[];
  for(let start=0;start+16<=words.length;start++){
    for(let width=4;width<=16 && start+4*width<=words.length;width++){
      const repeated=words.slice(start+width,start+4*width);
      if(repeated.every((word,i)=>word===words[start+i%width]))return true;
    }
  }
  return false;
}
function unreliable(result){
  const chunks=result.chunks?.length?result.chunks:[result];
  return chunks.some(part=>containsPhraseLoop(part.text||''));
}
let transcriber;
self.onmessage=async({data})=>{
  try{
    self.postMessage({status:'Menyiapkan model suara di perangkat…'});
    const {pipeline,env}=await import('https://cdn.jsdelivr.net/npm/@xenova/transformers@2.17.2/dist/transformers.min.js');
    env.allowLocalModels=false;
    env.backends.onnx.wasm.numThreads=1;
    transcriber??=await pipeline('automatic-speech-recognition','Xenova/whisper-tiny',{
      quantized:true,progress_callback:p=>{
        if(p.status==='progress')self.postMessage({status:'Menyiapkan '+p.file.split('/').pop()+' · '+Math.round(p.progress||0)+'%'});
      }
    });
    self.postMessage({status:'Mendengarkan vokal…'});
    const decode=options=>transcriber(data.mono,{...(data.language?{language:data.language}:{}),task:'transcribe',return_timestamps:true,...options,chunk_callback_function:c=>{
      if(c.is_last===false)self.postMessage({status:'Masih membaca vokal…'});
    }});
    let result=await decode({chunk_length_s:25,stride_length_s:4});
    if(unreliable(result)){
      self.postMessage({status:'Frasa berulang terdeteksi. Membaca ulang dalam potongan lebih pendek…'});
      result=await decode({chunk_length_s:12,stride_length_s:2});
      // Changed wording on a retry does not establish that the lyrics are accurate.
      if(unreliable(result)||!result.text?.trim()){
        self.postMessage({unreadable:true});return;
      }
    }
    self.postMessage({result});
  }catch(error){self.postMessage({error:true});}
};
