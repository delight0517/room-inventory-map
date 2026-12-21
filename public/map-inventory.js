// Search and location browsing share the same floor plan and space IDs.
let mapEditing=false, explorerItem=null, explorerSpace=null, explorerQuery="", lastMove=null;
function mapPage(){return mapEditing?editMapPage():`<div class="heading"><div><p class="eyebrow">FLOOR PLAN</p><h1>물건 위치 지도</h1><p class="sub">물건을 검색하고 선택하면 평면도와 수납칸에서 위치를 확인할 수 있어요.</p></div><button class="secondary" id="mapEditToggle">평면도 편집</button></div>
  <label class="searchbox">${icon("search")}<input id="mapSearch" type="search" placeholder="물건 이름, 장르, 공간 검색" value="${esc(explorerQuery)}"></label>
  <div class="explorer-layout"><section id="explorerStage" class="panel"></section><section class="panel explorer-results"><div class="section-head"><h2>물건 목록</h2><small id="resultCount"></small></div>
  <p class="map-help">물건을 선택하거나 손잡이를 끌어 공간에 놓으세요. 공간 위에 잠시 머물면 안으로 이동합니다.</p><div id="explorerResults" class="list"></div></section></div>
  <div id="moveNotice" role="status"></div>`;}
function explorerMatches(){
  const q=explorerQuery.trim().toLocaleLowerCase("ko");
  return data.items.filter(i=>[i.name,categoryOf(i),i.note,placePath(i.spaceId)].join(" ").toLocaleLowerCase("ko").includes(q));
}
function selectExplorerItem(i,reveal=false){
  if(!i)return;
  explorerItem=i.id;explorerSpace=i.spaceId;
  const r=chain(i.spaceId).find(s=>s.kind==="room");roomId=r?.id||null;
  drawExplorerStage();drawExplorerResults();
  if(reveal&&matchMedia("(max-width:1050px)").matches)$("#explorerStage")?.scrollIntoView({behavior:"smooth",block:"start"});
}
function focusExplorerSpace(sid){
  const s=space(sid);if(!s)return;
  explorerSpace=sid;
  const r=chain(sid).find(x=>x.kind==="room");roomId=r?.id||null;
  drawExplorerStage();
}
function drawExplorerStage(){
  const stage=$("#explorerStage");if(!stage)return;
  const rs=rooms();
  if(!rs.some(r=>r.id===roomId))roomId=rs[0]?.id||null;
  if(!space(explorerSpace)||!chain(explorerSpace).some(s=>s.id===roomId))explorerSpace=roomId;
  const item=data.items.find(i=>i.id===explorerItem), path=chain(explorerSpace);
  const itemPath=item?chain(item.spaceId):[], furnitureId=itemPath.find(s=>s.parentId===roomId)?.id;
  const fs=children(roomId).filter(s=>s.kind!=="room"), kids=children(explorerSpace);
  const current=space(explorerSpace);
  const boardSpace=current?.id===item?.spaceId&&space(current?.parentId)?.kind!=="room"?space(current?.parentId):current;
  stage.innerHTML=rs.length?`<div class="section-head"><h2>방 평면도</h2></div>
    <div class="filters">${rs.map(r=>`<button class="pill ${r.id===roomId?"active":""}" data-ex-space="${esc(r.id)}" data-drop-space="${esc(r.id)}">${esc(r.name)}</button>`).join("")}</div>
    ${item?`<div class="located-info" role="status"><strong>${esc(item.name)}</strong><span>${esc(placePath(item.spaceId)||"위치 없음")}</span><button class="secondary" id="showItemPlace">물건 위치로</button></div>`:""}
    <div class="map-board">${fs.map((s,n)=>{const p=s.plan||{x:(n%3)*30+3,y:Math.floor(n/3)*22+4,w:24,h:17};return `<button class="map-furniture ${s.kind} ${s.id===furnitureId?"located":""}" data-ex-space="${esc(s.id)}" data-drop-space="${esc(s.id)}" style="left:${p.x}%;top:${p.y}%;width:${p.w}%;height:${p.h}%">${icon(s.kind)}<span>${esc(s.name)}</span></button>`}).join("")}</div>
    <div class="section-head"><h2>수납 위치</h2></div>
    <div class="explorer-path">${path.map(s=>`<button class="pill" data-ex-space="${esc(s.id)}" data-drop-space="${esc(s.id)}">${esc(s.name)}</button>`).join("")}</div>
    ${boardSpace&&boardSpace.kind!=="room"&&children(boardSpace.id).length?`<div class="interior-board explorer-interior">${interiorCells(boardSpace.id).map((s,n)=>`<button class="interior-cell ${s.id===item?.spaceId?"located":""}" style="${cellStyle(s.cell)}" data-ex-space="${esc(s.id)}" data-drop-space="${esc(s.id)}" aria-label="${esc(s.name)}">${n+1}</button>`).join("")}</div>`:""}
    <div class="cell-legend">${kids.map(s=>`<button class="list-row ${s.id===item?.spaceId?"located":""}" data-ex-space="${esc(s.id)}" data-drop-space="${esc(s.id)}"><span class="row-text"><strong>${esc(s.name)}</strong><small>${esc(kinds[s.kind])} · 물건 ${items(s.id).length}개</small></span></button>`).join("")}</div>
    <p class="map-help">공간을 누르면 안의 칸을 볼 수 있어요. 물건을 놓으면 해당 공간으로 이동합니다.</p>`:
    '<p class="empty-note">먼저 방을 추가해 주세요.</p><button class="primary" data-add="room">방 추가</button>';
  stage.querySelectorAll("[data-ex-space]").forEach(b=>b.onclick=()=>focusExplorerSpace(b.dataset.exSpace));
  if($("#showItemPlace"))$("#showItemPlace").onclick=()=>{
    selectExplorerItem(item);
    const target=$("#explorerStage .explorer-interior .located")||$("#explorerStage .map-furniture.located");
    target?.scrollIntoView({behavior:"smooth",block:"nearest"});target?.focus({preventScroll:true});
  };
}
function drawExplorerResults(){
  const list=$("#explorerResults");if(!list)return;
  const matches=explorerMatches();$("#resultCount").textContent=matches.length+"개";
  list.innerHTML=matches.map(i=>`<div class="explorer-row ${i.id===explorerItem?"selected":""}">
    <button class="drag-handle" data-drag-item="${esc(i.id)}" aria-label="${esc(i.name)} 끌어서 이동" title="끌어서 이동">⠿</button>
    <button class="explorer-select" data-select-item="${esc(i.id)}"><strong>${esc(i.name)}</strong><small>${esc(placePath(i.spaceId)||"위치 없음")}</small></button>
    <button class="move-button" data-move-item="${esc(i.id)}">이동</button></div>`).join("")||'<p class="empty-note">찾는 물건이 없어요.</p>';
  list.querySelectorAll("[data-select-item]").forEach(b=>b.onclick=()=>selectExplorerItem(data.items.find(i=>i.id===b.dataset.selectItem),true));
  list.querySelectorAll("[data-move-item]").forEach(b=>b.onclick=()=>moveItemForm(b.dataset.moveItem));
  list.querySelectorAll("[data-drag-item]").forEach(b=>wireItemDrag(b));
}
function moveInventoryItem(i,sid){
  if(!i||!space(sid)||i.spaceId===sid)return;
  lastMove={id:i.id,from:i.spaceId,to:sid};i.spaceId=sid;
  selectExplorerItem(i);save();showMoveNotice();
}
function showMoveNotice(){
  const n=$("#moveNotice");if(!n||!lastMove)return;
  n.innerHTML=`<div class="located-info"><span>물건 위치를 변경했어요.</span><button class="secondary" id="undoMove">되돌리기</button></div>`;
  $("#undoMove").onclick=()=>{
    const i=data.items.find(x=>x.id===lastMove.id);
    if(i&&i.spaceId===lastMove.to&&space(lastMove.from)){i.spaceId=lastMove.from;selectExplorerItem(i);save();toast("이동을 되돌렸어요.")}
    lastMove=null;n.innerHTML="";
  };
}
function moveItemForm(id){
  const i=data.items.find(x=>x.id===id);if(!i)return;
  modal("물건 위치 이동",`<p class="muted">${esc(i.name)}</p><form id="moveItemForm"><label class="field">이동할 공간<select name="space" required>${data.spaces.map(s=>option(s.id,placePath(s.id),i.spaceId)).join("")}</select></label><button class="primary">위치 변경</button></form>`);
  $("#moveItemForm").onsubmit=e=>{e.preventDefault();const sid=new FormData(e.target).get("space");closeModal();moveInventoryItem(i,sid)};
}
function wireExplorer(){
  $("#mapEditToggle").onclick=()=>{mapEditing=true;render()};
  $("#mapSearch").oninput=e=>{explorerQuery=e.target.value;drawExplorerResults()};
  drawExplorerStage();drawExplorerResults();showMoveNotice();
}
function wireItemDrag(handle){
  let start=null, dragging=false, ghost=null, target=null, hoverId=null, timer=0, frame=0, point=null;
  function hit(){
    if(!point)return null;
    return document.elementFromPoint(point.x,point.y)?.closest("[data-drop-space]")||null;
  }
  function highlight(el){
    if(target!==el){target?.classList.remove("drop-hover");target=el;target?.classList.add("drop-hover")}
    const id=el?.dataset.dropSpace||null;
    if(id!==hoverId){
      clearTimeout(timer);hoverId=id;
      if(id&&id!==explorerSpace)timer=setTimeout(()=>{
        if(!dragging||hit()?.dataset.dropSpace!==id)return;
        focusExplorerSpace(id);target=null;hoverId=null;highlight(hit());
      },750);
    }
  }
  function scrollFrame(){
    if(!dragging)return;
    const stage=$("#explorerStage");
    const box=stage?.getBoundingClientRect();
    if(stage&&box&&point.x>=box.left&&point.x<=box.right&&point.y>=box.top&&point.y<=box.bottom&&stage.scrollHeight>stage.clientHeight+2){
      if(point.y<box.top+45)stage.scrollTop-=9;
      else if(point.y>box.bottom-45)stage.scrollTop+=9;
    }else if(point.y<55)window.scrollBy(0,-10);
    else if(point.y>window.innerHeight-55)window.scrollBy(0,10);
    highlight(hit());frame=requestAnimationFrame(scrollFrame);
  }
  function finish(cancel){
    clearTimeout(timer);cancelAnimationFrame(frame);
    const sid=dragging&&!cancel?hit()?.dataset.dropSpace:null;
    target?.classList.remove("drop-hover");ghost?.remove();
    document.body.classList.remove("item-dragging");
    const wasDragging=dragging;start=null;dragging=false;target=null;hoverId=null;point=null;
    if(wasDragging&&sid)moveInventoryItem(data.items.find(i=>i.id===handle.dataset.dragItem),sid);
    else if(wasDragging&&!cancel)toast("공간 위에 놓아 주세요.");
    else if(!wasDragging&&!cancel)moveItemForm(handle.dataset.dragItem);
  }
  handle.onpointerdown=e=>{
    if(e.button!==0)return;
    e.preventDefault();start={x:e.clientX,y:e.clientY};point=start;handle.setPointerCapture(e.pointerId);
  };
  handle.onpointermove=e=>{
    if(!start)return;point={x:e.clientX,y:e.clientY};
    if(!dragging&&Math.hypot(point.x-start.x,point.y-start.y)>7){
      dragging=true;document.body.classList.add("item-dragging");
      ghost=document.createElement("div");ghost.className="drag-ghost";
      ghost.textContent=data.items.find(i=>i.id===handle.dataset.dragItem)?.name||"물건";
      document.body.append(ghost);frame=requestAnimationFrame(scrollFrame);
    }
    if(dragging){ghost.style.left=point.x+12+"px";ghost.style.top=point.y+12+"px";highlight(hit())}
  };
  handle.onpointerup=()=>{if(start)finish(false)};
  handle.onpointercancel=()=>{if(start)finish(true)};
  // Keyboard activation provides the same destination picker.
  handle.onclick=e=>{if(e.detail===0)moveItemForm(handle.dataset.dragItem)};
}
