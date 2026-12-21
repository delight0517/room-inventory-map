// Photos and previews live only in memory. The worker fetches model files only.
openRoomVision = function () {
  modal('여러 사진으로 방 초안', `
    <p class="muted">사진은 이 기기에서 분석하며 저장하거나 서버로 보내지 않습니다. 처음에는 무료 모델 파일을 인터넷에서 받습니다. 사람, 문서 등 민감한 부분은 촬영 전에 가려 주세요.</p>
    <p class="muted">사진만으로 실제 깊이, 가려진 서랍, 정확한 치수를 알 수 없습니다. 평면 위치와 내부 칸은 추정값이므로 직접 확인하세요.</p>
    <fieldset class="room-choice"><legend>사진을 연결할 방</legend>
      <label><input type="radio" name="multiTarget" value="new" checked> 새 방 만들기</label>
      <label><input type="radio" name="multiTarget" value="existing" ${rooms().length?'':'disabled'}> 기존 방 선택</label>
    </fieldset>
    <label class="field" id="multiExistingField" hidden>기존 방<select id="multiRoom"><option value="">방을 선택하세요</option>${rooms().map(r=>option(r.id,r.name,roomId)).join('')}</select></label>
    <label class="field">새 방 이름<input id="multiName" maxlength="160" value="내 방"></label>
    <label class="field">사진 여러 장 선택<input id="multiFiles" type="file" accept="image/*" multiple></label>
    <label class="field">카메라로 추가<input id="multiCamera" type="file" accept="image/*" capture="environment"></label>
    <div id="multiList"></div><button class="primary" id="multiAnalyze">사진 분석</button>
    <p id="multiStatus" role="status"></p><div id="multiReview"></div>`);
  const files=[]; let busy=false, worker=null, generation=0;
  const list=$('#multiList'), statusEl=$('#multiStatus'), review=$('#multiReview'), analyze=$('#multiAnalyze');
  const roomSelect=$('#multiRoom'), nameEl=$('#multiName');
  const targetMode=()=>document.querySelector('input[name="multiTarget"]:checked').value;
  const syncRoom=()=>{const existing=targetMode()==='existing';$('#multiExistingField').hidden=!existing;
    nameEl.closest('label').hidden=existing;nameEl.disabled=existing;roomSelect.disabled=!existing;
    if(!existing)roomSelect.value='';};
  const resetReview=()=>{syncRoom();review.innerHTML='';statusEl.textContent='대상 방을 변경했어요. 다시 분석하세요.'};
  document.querySelectorAll('input[name="multiTarget"]').forEach(x=>x.onchange=resetReview);
  roomSelect.onchange=resetReview;syncRoom();
  function showFiles(){
    list.innerHTML=files.map((f,n)=>`<div class="candidate">사진 ${n+1} · ${esc(f.name)} <button class="secondary" data-remove-photo="${n}">제거</button></div>`).join('');
    list.querySelectorAll('[data-remove-photo]').forEach(b=>b.onclick=()=>{files.splice(+b.dataset.removePhoto,1);showFiles()});
    review.innerHTML='';statusEl.textContent='';
  }
  function add(e){
    for(const f of e.target.files){if(files.length>=8){toast('사진은 최대 8장입니다.');break}if(f.type.startsWith('image/'))files.push(f)}
    e.target.value='';showFiles();
  }
  $('#multiFiles').onchange=add;$('#multiCamera').onchange=add;
  const labels={...furnitureLabels,...cellLabels};
  async function run(file){
    const bmp=await createImageBitmap(file), scale=Math.min(1,1024/Math.max(bmp.width,bmp.height));
    const c=document.createElement('canvas');c.width=Math.max(1,Math.round(bmp.width*scale));c.height=Math.max(1,Math.round(bmp.height*scale));
    c.getContext('2d').drawImage(bmp,0,0,c.width,c.height);bmp.close();
    const image=c.toDataURL('image/jpeg',.82);
    const results=await new Promise((resolve,reject)=>{
      const timer=setTimeout(()=>{worker?.terminate();reject(Error('분석 시간 초과'))},300000);
      worker.onmessage=({data:d})=>{
        if(d.type==='status')statusEl.textContent=d.text;
        if(d.type==='result'){clearTimeout(timer);resolve(d.results)}
        if(d.type==='error'){clearTimeout(timer);reject(Error(d.text))}
      };
      worker.onerror=()=>{clearTimeout(timer);reject(Error('모델 연결 실패'))};
      worker.postMessage({image,labels:Object.keys(labels)});
    });
    return {image,results,width:c.width,height:c.height};
  }
  analyze.onclick=async()=>{
    if(targetMode()==='existing'&&!roomSelect.value){toast('기존 방을 선택하세요.');return}
    if(targetMode()==='new'&&!nameEl.value.trim()){toast('새 방 이름을 입력하세요.');return}
    if(busy||!files.length){if(!files.length)toast('사진을 선택하세요.');return}
    busy=true;const token=++generation;
    const inputs=[$('#multiFiles'),$('#multiCamera'),analyze,roomSelect];
    document.querySelectorAll('input[name="multiTarget"]').forEach(x=>x.disabled=true);
    inputs.forEach(x=>x.disabled=true);list.querySelectorAll('button').forEach(x=>x.disabled=true);
    review.innerHTML='';worker=new Worker('/vision-worker.js',{type:'module'});
    const furniture=[], cells=[], previews=[];
    try{
      for(let n=0;n<files.length;n++){
        if(!statusEl.isConnected||token!==generation)break;
        statusEl.textContent=`사진 ${n+1}/${files.length} 분석 중…`;
        const r=await run(files[n]);previews.push(r.image);
        const found=r.results.filter(x=>labels[x.label]&&x.score>=.12).slice(0,30);
        for(const x of found){
          const rec={name:labels[x.label],photo:n,score:x.score,label:x.label};
          if(furnitureLabels[x.label])furniture.push(rec);else cells.push(rec);
        }
      }
      if(!statusEl.isConnected)return;
      // Cells are assigned explicitly because image coordinates do not establish ownership.
      drawReview(furniture,cells,previews);
      statusEl.textContent='후보를 확인하세요. 같은 가구와 칸은 병합 대상으로 지정할 수 있습니다.';
    }catch(e){if(statusEl.isConnected)statusEl.textContent='분석 실패: 인터넷 연결과 기기 메모리를 확인하고 다시 시도하세요. '+e.message}
    finally{worker?.terminate();worker=null;busy=false;document.querySelectorAll('input[name="multiTarget"]').forEach(x=>x.disabled=x.value==='existing'&&!rooms().length);inputs.forEach(x=>x.disabled=false);syncRoom();list.querySelectorAll('button').forEach(x=>x.disabled=false)}
  };
  // Stop the model when the dialog is dismissed.
  const observer=new MutationObserver(()=>{if(!statusEl.isConnected){generation++;worker?.terminate();observer.disconnect()}});
  observer.observe(body,{childList:true,subtree:true});
  function drawReview(furniture,cells,previews){
    review.innerHTML=`
      <details><summary>분석 사진 보기</summary>${previews.map((src,n)=>`<p>사진 ${n+1}</p><img class="vision-photo" alt="사진 ${n+1}" src="${src}">`).join('')}</details>
      <h3>가구 후보</h3><p class="muted">같은 가구는 앞선 후보에 병합하세요. 위치는 평면도 기준 %이며 끌어서 나중에 조정할 수 있습니다.</p>
      ${furniture.map((f,n)=>`<div class="candidate" data-furn-c="${n}">
        <label><input type="checkbox" class="keep" checked> 가구 ${n+1} · 사진 ${f.photo+1} · ${Math.round(f.score*100)}%</label>
        <label class="field">이름<input class="fname" maxlength="160" value="${esc(f.name)}"></label>
        <label class="field">같은 가구에 병합<select class="merge">${option('','별도 가구','')}${furniture.slice(0,n).map((v,j)=>option(String(j),'가구 '+(j+1)+' · '+v.name,'')).join('')}${rooms().find(r=>r.id===roomSelect.value)?children(roomSelect.value).filter(s=>s.kind==='cabinet').map(s=>option('existing:'+s.id,'기존 · '+s.name,'')).join(''):''}</select></label>
        <div class="candidate-coords">${['x','y','w','h'].map((k,j)=>`<label>${['왼쪽','위','너비','깊이'][j]} %<input type="number" data-k="${k}" value="${[4+(n%3)*31,4+(Math.floor(n/3)%4)*23,24,17][j]}"></label>`).join('')}</div>
      </div>`).join('')}
      <h3>열린 옷장과 서랍의 내부 칸</h3><p class="muted">칸이 속한 가구를 지정하세요. 같은 칸은 앞선 칸에 병합하고, 놓친 칸은 직접 추가하세요.</p>
      <div id="multiCells"></div><button class="secondary" id="addMultiCell">칸 후보 추가</button>
      <button class="primary" id="commitMulti">확인한 초안 저장</button>`;
    const cellBox=$('#multiCells'), cellData=cells.slice();
    function drawCells(){
      cellBox.innerHTML=cellData.map((c,n)=>`<div class="candidate" data-cell-c="${n}">
        <label><input type="checkbox" class="keep" checked> 칸 ${n+1} · ${c.photo>=0?'사진 '+(c.photo+1):'직접 추가'}</label>
        <label class="field">이름<input class="cname" maxlength="160" value="${esc(c.name)}"></label>
        <label class="field">소속 가구<select class="owner">${option('','선택하세요','')}${furniture.map((f,j)=>option(String(j),'가구 '+(j+1)+' · '+f.name,'')).join('')}${children(roomSelect.value).filter(s=>s.kind==='cabinet').map(s=>option('existing:'+s.id,'기존 · '+s.name,'')).join('')}</select></label>
        <label class="field">같은 칸에 병합<select class="cmerge">${option('','별도 칸','')}${cellData.slice(0,n).map((v,j)=>option(String(j),'칸 '+(j+1)+' · '+v.name,'')).join('')}${children(roomSelect.value).filter(s=>s.kind==='cabinet').flatMap(s=>children(s.id)).map(s=>option('existing:'+s.id,'기존 · '+placePath(s.id),'')).join('')}</select></label>
      </div>`).join('');
    }
    drawCells();
    $('#addMultiCell').onclick=()=>{
      // Preserve edits when adding a row.
      const el=document.createElement('div');el.className='candidate';const n=cellData.length;cellData.push({name:'서랍',photo:-1});
      el.dataset.cellC=n;el.innerHTML=`<label><input type="checkbox" class="keep" checked> 칸 ${n+1} · 직접 추가</label><label class="field">이름<input class="cname" maxlength="160" value="서랍"></label>
        <label class="field">소속 가구<select class="owner">${option('','선택하세요','')}${furniture.map((f,j)=>option(String(j),'가구 '+(j+1)+' · '+f.name,'')).join('')}${children(roomSelect.value).filter(s=>s.kind==='cabinet').map(s=>option('existing:'+s.id,'기존 · '+s.name,'')).join('')}</select></label>
        <label class="field">같은 칸에 병합<select class="cmerge">${option('','별도 칸','')}${cellData.slice(0,n).map((v,j)=>option(String(j),'칸 '+(j+1),'')).join('')}${children(roomSelect.value).filter(s=>s.kind==='cabinet').flatMap(s=>children(s.id)).map(s=>option('existing:'+s.id,'기존 · '+placePath(s.id),'')).join('')}</select></label>`;cellBox.append(el);
    };
    $('#commitMulti').onclick=()=>{
      if(saving||dirty||failed){toast('기존 변경 저장 상태를 먼저 확인하세요.');return}
      const rid=roomSelect.value||id(), roomName=nameEl.value.trim();
      if(!roomSelect.value&&!roomName){toast('방 이름을 입력하세요.');return}
      const added=[], resolved=new Map(), rows=[...review.querySelectorAll('[data-furn-c]')];
      const existing=children(roomSelect.value).filter(s=>s.kind==='cabinet');
      for(let n=0;n<rows.length;n++){
        const el=rows[n];if(!el.querySelector('.keep').checked)continue;
        const merge=el.querySelector('.merge').value;
        if(merge){
          const dest=merge.startsWith('existing:')?existing.find(s=>s.id===merge.slice(9))?.id:resolved.get(+merge);
          if(!dest){toast('병합 대상 가구를 선택해 주세요.');return}resolved.set(n,dest);continue;
        }
        const name=el.querySelector('.fname').value.trim(), plan={};
        el.querySelectorAll('[data-k]').forEach(i=>plan[i.dataset.k]=Number(i.value));
        if(!name||Object.values(plan).some(v=>!Number.isFinite(v))||plan.x<0||plan.y<0||plan.w<8||plan.h<8||plan.x+plan.w>100||plan.y+plan.h>100){toast('가구 이름과 평면 좌표를 확인하세요.');return}
        const fid=id();resolved.set(n,fid);added.push({id:fid,parentId:rid,kind:'cabinet',name,plan});
      }
      const cellRows=[...cellBox.querySelectorAll('[data-cell-c]')], pending=[], cellResolved=new Map();
      for(let n=0;n<cellRows.length;n++){
        const el=cellRows[n];if(!el.querySelector('.keep').checked)continue;
        const owner=el.querySelector('.owner').value;
        const parentId=owner.startsWith('existing:')?existing.find(s=>s.id===owner.slice(9))?.id:owner!==''?resolved.get(+owner):null;
        const merge=el.querySelector('.cmerge').value;
        if(merge!==''){
          const existingCell=merge.startsWith('existing:')?data.spaces.find(s=>s.id===merge.slice(9)&&existing.some(f=>f.id===s.parentId)):null;
          const dest=existingCell?.parentId||cellResolved.get(+merge);
          if(!dest||parentId&&dest!==parentId){toast('같은 가구의 유효한 칸에 병합하세요.');return}cellResolved.set(n,dest);continue
        }
        const name=el.querySelector('.cname').value.trim();
        if(!parentId||!name){toast('각 칸의 이름과 소속 가구를 확인하세요.');return}
        cellResolved.set(n,parentId);pending.push({id:id(),parentId,kind:cellData[n].label==='storage bin'?'box':'drawer',name});
      }
      // Lay out new cells without moving existing cells or their item references.
      for(const parentId of new Set(pending.map(c=>c.parentId))){
        const group=pending.filter(c=>c.parentId===parentId);
        if(children(parentId).length){
          const occupied=interiorCells(parentId).map(c=>c.cell);
          const slots=Array.from({length:100},(_,n)=>gridRect(n,10,10)).filter(r=>!occupied.some(o=>overlaps(r,o)));
          if(slots.length<group.length){toast('기존 가구에 빈 칸이 부족합니다. 병합하거나 내부 배치를 편집하세요.');return}
          group.forEach((c,n)=>c.cell=slots[n]);continue
        }
        const cols=Math.ceil(Math.sqrt(group.length)), rowsN=Math.ceil(group.length/cols);
        group.forEach((c,n)=>c.cell=gridRect(n,rowsN,cols));
      }
      if(!roomSelect.value)data.spaces.push({id:rid,name:roomName,kind:'room',parentId:null});
      data.spaces.push(...added,...pending);roomId=rid;closeModal();save();mapEditing=true;navigate('map');
      toast('초안을 저장했어요. 평면도와 내부 칸을 확인하세요.');
    };
  }
};
