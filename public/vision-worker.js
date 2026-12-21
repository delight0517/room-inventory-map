// The image stays in this worker. Only library and model files are fetched.
let detector;
self.onmessage=async ({data})=>{
  try {
    if(!detector){
      self.postMessage({type:'status',text:'AI 모델을 불러오는 중…'});
      const {pipeline,env}=await import('https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.7.2/dist/transformers.min.js');
      env.allowLocalModels=false;
      detector=await pipeline('zero-shot-object-detection','Xenova/owlvit-base-patch32',{dtype:'q8',device:'wasm',progress_callback:p=>{
        if(p.status==='progress')self.postMessage({type:'status',text:'모델 다운로드 '+Math.round(p.progress||0)+'%'});
      }});
    }
    self.postMessage({type:'status',text:'사진 속 물체를 찾는 중…'});
    const results=await detector(data.image,data.labels,{threshold:0.10,top_k:40});
    self.postMessage({type:'result',results});
  } catch(e){self.postMessage({type:'error',text:String(e?.message||e)});}
};
