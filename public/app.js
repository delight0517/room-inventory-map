const $ = s => document.querySelector(s);
const esc = s => String(s ?? "").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const paths = {
  home:'<path d="m3 10 9-7 9 7v10H3z"/><path d="M9 20v-7h6v7"/>',
  storage:'<rect x="4" y="3" width="16" height="18" rx="2"/><path d="M4 12h16M9 7h6M9 16h6"/>',
  map:'<path d="m3 6 6-3 6 3 6-3v15l-6 3-6-3-6 3zM9 3v15M15 6v15"/>',
  search:'<circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 5 5"/>',
  scan:'<path d="M3 9V5a2 2 0 0 1 2-2h4M15 3h4a2 2 0 0 1 2 2v4M21 15v4a2 2 0 0 1-2 2h-4M9 21H5a2 2 0 0 1-2-2v-4M3 12h18"/>',
  plus:'<path d="M12 5v14M5 12h14"/>', close:'<path d="m6 6 12 12M18 6 6 18"/>',
  box:'<path d="m3 7 9-4 9 4v10l-9 4-9-4zM3 7l9 4 9-4M12 11v10M7 5l10 4"/>',
  cabinet:'<rect x="5" y="3" width="14" height="18" rx="2"/><path d="M12 3v18M9 11v3M15 11v3"/>',
  drawer:'<rect x="4" y="4" width="16" height="16" rx="2"/><path d="M4 12h16M9 8h6M9 16h6"/>',
  room:'<path d="M3 3h18v18h-7v-5H8v5H3z"/>',
  back:'<path d="m14 6-6 6 6 6"/>', edit:'<path d="m4 20 4-1 12-12-3-3L5 16zM14 7l3 3"/>',
  camera:'<path d="M3 8h4l2-3h6l2 3h4v12H3z"/><circle cx="12" cy="14" r="3"/>',
  item:'<path d="M5 5h14v15H5zM8 9h8M8 13h8M8 17h5"/>'
};
const icon = (name,size=22) => `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths[name]||paths.box}</svg>`;
const kinds = {room:"방",cabinet:"옷장·가구",drawer:"서랍·선반",box:"보관함"};
const nav = [["spaces","수납공간","storage"],["map","평면도","map"],["search","물건 검색","search"],["scan","QR 스캔","scan"]];
let data={spaces:[],items:[]}, revision=0, view="spaces", selected=null, roomId=null, filterId=null, query="", loaded=false, dirty=false, saving=false, failed=false, conflict=false;
let categoryFilter="";
const categoryOf=i=>String(i.category||"미분류").trim()||"미분류";
let scanStream=null, scanFrame=0, scanMode=null, scanEpoch=0;
const id=()=>crypto.randomUUID();
const space=id=>data.spaces.find(s=>s.id===id);
const children=id=>data.spaces.filter(s=>s.parentId===id);
const items=id=>data.items.filter(i=>i.spaceId===id);
const rooms=()=>data.spaces.filter(s=>s.kind==="room");
function chain(id) {
  let result=[], seen=new Set(), s=space(id);
  while(s&&!seen.has(s.id)){seen.add(s.id);result.unshift(s);s=space(s.parentId)}
  return result;
}
const placePath=id=>chain(id).map(s=>s.name).join(" · ");
function toast(message) {
  const t=$("#toast");t.textContent=message;t.classList.add("show");
  clearTimeout(toast.timer);toast.timer=setTimeout(()=>t.classList.remove("show"),3500);
}
async function api(path,options={}) {
  const r=await fetch(path,{credentials:"same-origin",...options});
  let d;try{d=await r.json()}catch{throw Error("로그인 상태를 확인하세요.")}
  if(!r.ok){const e=Error(d.error||"요청에 실패했어요.");e.status=r.status;throw e}return d;
}
function status(message){$("#sync").textContent=message}
async function save() {
  dirty=true;if(saving)return;
  saving=true;failed=false;
  while(dirty){
    dirty=false;status("저장 중");
    try{
      if(LocalProfiles.active)await LocalProfiles.save(data);
      else {
        const r=await api("/api/state",{method:"PUT",headers:{"content-type":"application/json"},body:JSON.stringify({revision,data})});
        revision=r.revision;
      }
    }catch(e){dirty=true;failed=true;conflict=e.status===409;status("저장 실패");toast(e.message);break}
  }
  saving=false;if(!failed)status(LocalProfiles.active?"기기에 저장됨":"계정에 저장됨");
}
function navigate(next, id=null){
  if(next==="scan"){openScan();return}
  view=next;selected=id;query="";render();window.scrollTo({top:0,behavior:"smooth"});
}
function renderNav(){
  const html=nav.map(([v,label,ic])=>`<button class="nav-btn ${view===v?"active":""}" data-nav="${v}">${icon(ic)}<span>${label}</span></button>`).join("");
  $("#nav").innerHTML=html;$("#mobileNav").innerHTML=html;
  $("#crumb").textContent=nav.find(n=>n[0]===view)?.[1]||"수납공간";
}
function heroArt(){
  return `<svg viewBox="0 0 380 205" role="img" aria-label="방과 가구의 예시 평면도">
    <g transform="translate(29 17)">
      <path d="M15 10H315V166H190M145 166H15V10" fill="#f7faf1" stroke="#55725b" stroke-width="6" stroke-linejoin="round"/>
      <path d="M145 166v-40a40 40 0 0 1 40 40" fill="none" stroke="#91a892" stroke-width="2"/>
      <rect x="25" y="20" width="76" height="47" rx="4" fill="#c4d8bd" stroke="#688369" stroke-width="2"/>
      <path d="M50 20v47M76 20v47" stroke="#688369" stroke-width="2"/>
      <rect x="28" y="92" width="77" height="61" rx="5" fill="#e5d8b9" stroke="#9c8968" stroke-width="2"/>
      <rect x="33" y="96" width="67" height="16" rx="3" fill="#f5edd8" stroke="#b5a17f"/>
      <rect x="218" y="23" width="83" height="32" rx="4" fill="#c2d9d9" stroke="#698b88" stroke-width="2"/>
      <path d="M233 56v9h35v-9" fill="none" stroke="#698b88" stroke-width="2"/>
      <rect x="269" y="111" width="32" height="40" rx="3" fill="#c4d8bd" stroke="#688369" stroke-width="2"/>
      <circle cx="170" cy="83" r="13" fill="#2d704d"/><path d="M164 83h12m-6-6v12" stroke="white" stroke-width="2" stroke-linecap="round"/>
    </g></svg>`;
}
function art(kind){
  const base='<ellipse cx="60" cy="81" rx="40" ry="6" fill="#203e3015"/>';
  let shapes="";
  if(kind==="cabinet") shapes=`<path d="m32 19 45-8 15 8-45 9z" fill="#c3d6ba" stroke="#64816a" stroke-width="2"/><path d="M32 19v55l15 8V28z" fill="#9ab495" stroke="#64816a" stroke-width="2"/><path d="m47 28 45-9v54l-45 9z" fill="#d4e3c9" stroke="#64816a" stroke-width="2"/><path d="M69 24v54m-5-28v9m10-12v9" stroke="#64816a" stroke-width="2" stroke-linecap="round"/>`;
  else if(kind==="drawer") shapes=`<path d="m25 38 49-12 23 11-49 13z" fill="#eddbb5" stroke="#997c50" stroke-width="2"/><path d="M25 38v32l23 12V50z" fill="#c4a77a" stroke="#997c50" stroke-width="2"/><path d="m48 50 49-13v32L48 82z" fill="#dfc79d" stroke="#997c50" stroke-width="2"/><path d="m48 66 49-13m-32 1 15-4m-15 19 15-4" stroke="#997c50" stroke-width="2" stroke-linecap="round"/>`;
  else if(kind==="room") shapes=`<path d="m19 43 46-22 36 19-46 24z" fill="#d2d1e8" stroke="#777b99" stroke-width="2"/><path d="M19 43V24l46-22v19m0 0V2l36 19v19" fill="#e4e2f1" stroke="#777b99" stroke-width="2"/><path d="m19 43 36 21 46-24" fill="none" stroke="#777b99" stroke-width="2"/>`;
  else shapes=`<path d="m23 36 46-14 28 14-47 16z" fill="#d6e4e8" stroke="#66828b" stroke-width="2"/><path d="M23 36v31l27 15V52z" fill="#9fbcc6" stroke="#66828b" stroke-width="2"/><path d="m50 52 47-16v30L50 82z" fill="#bfd4dc" stroke="#66828b" stroke-width="2"/><path d="m65 47 1 10 14-5V42" fill="#edf4f5" stroke="#66828b" stroke-width="2"/>`;
  return `<svg viewBox="0 0 120 94" aria-hidden="true">${base}${shapes}</svg>`;
}
function card(s){
  const count=items(s.id).length, sub=children(s.id).length;
  return `<button class="space-card" data-open="${esc(s.id)}"><div class="card-art ${s.kind}">${art(s.kind)}</div><div class="card-body"><span class="tag">${kinds[s.kind]}</span><strong>${esc(s.name)}</strong><p>${esc(placePath(s.parentId)||"내 공간")} · 물건 ${count}개${sub?" · 하위 공간 "+sub+"개":""}</p></div></button>`;
}
function rowItem(i){
  return `<button class="list-row" data-item="${esc(i.id)}"><span class="thumb">${i.photo?'<img alt="" src="'+esc(photoSrc(i.photo))+'">':icon("item")}</span><span class="row-text"><strong>${esc(i.name)}</strong><small><span class="category-tag">${esc(categoryOf(i))}</span> ${esc(placePath(i.spaceId)||"위치 없음")}${i.note?" · "+esc(i.note):""}</small></span>${icon("edit",18)}</button>`;
}
function photoSrc(pid){return LocalProfiles.active?(data.photos?.[pid]||""):"/api/photo/"+encodeURIComponent(pid)}
function templateCard(kind,title,desc){
  return `<button class="space-card" data-add="${kind}"><div class="card-art ${kind}">${art(kind)}</div><div class="card-body"><strong>${title}</strong><p>${desc}</p></div></button>`;
}
function locationPreview(s){
  const path=chain(s.id),r=path.find(x=>x.kind==="room");if(!r||s.kind==="room")return "";
  const first=path[1]?.id, furniture=children(r.id);
  return `<button class="location-preview" data-locate="${esc(r.id)}"><span class="mini-board" aria-hidden="true">${furniture.map((f,n)=>{
    const p=f.plan||{x:(n%3)*30+3,y:Math.floor(n/3)*22+4,w:24,h:17};
    return `<i class="${f.id===first?"current":""}" style="left:${p.x}%;top:${p.y}%;width:${p.w}%;height:${p.h}%"></i>`;
  }).join("")}</span><span><strong>평면도에서 위치 보기</strong><small>${esc(r.name)} · ${esc(path[1]?.name||"")}</small></span></button>`;
}
function spacesPage(){
  if(selected && space(selected)){
    const s=space(selected), kids=children(s.id), contents=items(s.id);
    return `<button class="back" data-back="${esc(s.parentId||"")}">${icon("back")} 상위 공간</button>
      <div class="heading"><div><p class="eyebrow">${esc(placePath(s.id))}</p><h1>${esc(s.name)}</h1><p class="sub">${kinds[s.kind]}의 수납 기록</p></div><button class="secondary" data-edit-space="${esc(s.id)}">${icon("edit")} 수정</button></div>
      <div class="actions"><button class="primary" data-add-child="${esc(s.id)}">${icon("plus")} 하위 공간</button><button class="secondary" data-add-item="${esc(s.id)}">${icon("plus")} 물건 등록</button><button class="secondary" data-bind="${esc(s.id)}">${icon("scan")} QR 연결</button><button class="secondary" data-qr="${esc(s.id)}">${icon("scan")} QR 만들기·인쇄</button></div>
      ${s.kind!=="room"?`<div class="section-head"><h2>가구 내부</h2><button class="secondary" data-layout="${esc(s.id)}">칸 배치 편집</button></div>${interiorView(s.id)}`:""}
      ${locationPreview(s)}
      <div class="section-head"><h2>하위 수납공간</h2></div><div class="cards">${kids.map(card).join("")||'<p class="empty-note">서랍이나 보관함을 추가해 보세요.</p>'}</div>
      <div class="section-head" style="margin-top:26px"><h2>이 공간의 물건</h2><small>${contents.length}개</small></div><div class="list">${contents.map(rowItem).join("")||'<p class="empty-note">아직 등록한 물건이 없어요.</p>'}</div>`;
  }
  const all=data.spaces.filter(s=>s.kind!=="room");
  const filtered=filterId ? all.filter(s=>chain(s.id).some(c=>c.id===filterId)) : all.filter(s=>s.kind==="cabinet" || space(s.parentId)?.kind==="room" || !s.parentId);
  return `<div class="heading"><div><p class="eyebrow">MY HOME INVENTORY</p><h1>수납공간</h1><p class="sub">옷장부터 작은 서랍까지, 물건의 자리를 기록해요.</p></div></div>
    <div class="room-actions"><button class="primary" data-add="room">${icon("plus")} 내 방 만들기</button>
    <button class="secondary" data-photo-room>${icon("camera")} 사진으로 방 만들기</button>
    <button class="secondary" data-add="cabinet">${icon("plus")} 공간 추가</button></div>
    <section class="hero"><div class="hero-copy"><p class="eyebrow">공간 지도</p><h2>어디에 뒀더라?</h2><p>방의 평면도에서 가구를 찾고, 서랍 안의 물건까지 확인하세요.</p><button class="secondary" data-nav="map">${icon("map")} 평면도 보기</button></div><div class="hero-art">${heroArt()}<span class="art-label">평면도 예시</span></div></section>
    <div class="section-head"><h2>내 수납공간</h2><small>${all.length}개 공간</small></div>
    ${rooms().length?`<div class="filters"><button class="pill ${!filterId?"active":""}" data-filter="">전체</button>${rooms().map(r=>`<button class="pill ${filterId===r.id?"active":""}" data-filter="${esc(r.id)}">${esc(r.name)}</button>`).join("")}</div>`:""}
    ${filtered.length?`<div class="cards">${filtered.map(card).join("")}</div>`:
      `<p class="empty-note">아직 등록된 수납공간이 없어요. 아래에서 종류를 골라 첫 공간을 만들어 보세요.</p><div class="cards">
      ${templateCard("cabinet","옷장·가구","옷장, 책상, 수납장")}
      ${templateCard("drawer","서랍·선반","가구 안의 작은 공간")}
      ${templateCard("box","보관함","상자와 파우치")}</div>`}
    <div class="actions"><button class="secondary" data-add="room">${icon("plus")} 방 추가</button><button class="secondary" data-nav="scan">${icon("scan")} QR 스캔</button></div>`;
}
function editMapPage(){
  const rs=rooms();if(!rs.some(r=>r.id===roomId))roomId=rs[0]?.id||null;
  const fs=children(roomId).filter(s=>s.kind!=="room");
  return `<div class="heading"><div><p class="eyebrow">FLOOR PLAN</p><h1>평면도 편집</h1><p class="sub">방을 위에서 본 모습으로 가구 위치를 배치해요.</p></div><button class="primary" data-add="room">${icon("plus")} 방 추가</button></div><div class="actions"><button class="secondary" id="exitMapEdit">물건 지도 보기</button><button class="secondary" id="roomVision">${icon("camera")} 사진으로 방 초안</button></div>
    ${rs.length?`<div class="filters">${rs.map(r=>`<button class="pill ${r.id===roomId?"active":""}" data-room="${esc(r.id)}">${esc(r.name)}</button>`).join("")}</div>
      <div class="panel"><div class="section-head"><h2>${esc(space(roomId)?.name)}</h2><button class="secondary" data-add-child="${esc(roomId)}">${icon("plus")} 가구 추가</button></div>
      <div class="map-board" id="board">${fs.map((s,n)=>{let p=s.plan||{x:(n%3)*30+3,y:Math.floor(n/3)*22+4,w:24,h:17};return `<button class="map-furniture ${s.kind}" data-furn="${esc(s.id)}" style="left:${p.x}%;top:${p.y}%;width:${p.w}%;height:${p.h}%">${icon(s.kind)}<span>${esc(s.name)}</span></button>`}).join("")}</div>
      <p class="map-help">가구를 끌어서 위치를 바꾸세요. 아래에서 위치와 크기를 숫자로 조정할 수도 있어요.</p>
      <div class="list map-adjust">${fs.map(s=>`<button class="list-row" data-edit-space="${esc(s.id)}"><span class="row-text">${esc(s.name)}</span><span>위치·크기 수정</span></button>`).join("")}</div></div>`:
      `<div class="panel"><h2>먼저 방을 추가해 주세요</h2><p class="sub">방을 만든 뒤 옷장과 가구를 평면도에 놓을 수 있어요.</p><button class="primary" data-add="room" style="margin-top:15px">${icon("plus")} 방 추가</button></div>`}`;
}
function searchPage(){
  return `<div class="heading"><div><p class="eyebrow">FIND YOUR ITEMS</p><h1>물건 검색</h1><p class="sub">이름이나 수납공간으로 물건을 찾아요.</p></div></div>
    <label class="searchbox">${icon("search")}<input id="searchInput" type="search" placeholder="예: 충전기, 속옷, 책상" value="${esc(query)}" autocomplete="off"></label><label class="field">장르<select id="categoryFilter">${option("","전체 장르",categoryFilter)}${[...new Set(data.items.map(categoryOf))].sort().map(c=>option(c,c,categoryFilter)).join("")}</select></label><div id="results"></div>`;
}
function renderResults(){
  const q=query.trim().toLocaleLowerCase("ko"), matches=data.items.filter(i=>(!categoryFilter||categoryOf(i)===categoryFilter)&&[i.name,categoryOf(i),i.note,placePath(i.spaceId)].join(" ").toLocaleLowerCase("ko").includes(q));
  const sp=q?data.spaces.filter(s=>placePath(s.id).toLocaleLowerCase("ko").includes(q)):[];
  $("#results").innerHTML=`<div class="section-head"><h2>${q?"검색 결과":"전체 물건"}</h2><small>${matches.length}개</small></div><div class="list">${matches.map(rowItem).join("")||'<p class="empty-note">찾는 물건이 없어요.</p>'}</div>
    ${sp.length?`<div class="section-head" style="margin-top:22px"><h2>수납공간</h2></div><div class="list">${sp.map(s=>`<button class="list-row" data-open="${esc(s.id)}"><span class="thumb">${icon(s.kind)}</span><span class="row-text"><strong>${esc(s.name)}</strong><small>${esc(placePath(s.id))}</small></span></button>`).join("")}</div>`:""}`;
}
function render(){
  renderNav();if(!loaded)return;
  $("#content").innerHTML=view==="map"?mapPage():view==="search"?searchPage():spacesPage();
  if(view==="search"){const el=$("#searchInput");el.addEventListener("input",e=>{query=e.target.value;renderResults()});$("#categoryFilter").onchange=e=>{categoryFilter=e.target.value;renderResults()};renderResults()}
  if(view==="map" && mapEditing){wireMap();$("#roomVision").onclick=openRoomVision;$("#exitMapEdit").onclick=()=>{mapEditing=false;render()}}
  else if(view==="map")wireExplorer();
}
function wireMap(){
  const board=$("#board");if(!board)return;
  board.querySelectorAll("[data-furn]").forEach(el=>{
    let start=null, moved=false;
    el.addEventListener("pointerdown",e=>{const b=board.getBoundingClientRect(),r=el.getBoundingClientRect();start={x:e.clientX,y:e.clientY,left:(r.left-b.left)/b.width*100,top:(r.top-b.top)/b.height*100};moved=false;el.setPointerCapture(e.pointerId)});
    el.addEventListener("pointermove",e=>{
      if(!start)return;const b=board.getBoundingClientRect(),s=space(el.dataset.furn),dx=e.clientX-start.x,dy=e.clientY-start.y;
      if(Math.abs(dx)+Math.abs(dy)>5)moved=true;if(!moved)return;
      const w=parseFloat(el.style.width),h=parseFloat(el.style.height);
      const x=Math.max(0,Math.min(100-w,start.left+dx/b.width*100)),y=Math.max(0,Math.min(100-h,start.top+dy/b.height*100));
      el.style.left=x+"%";el.style.top=y+"%";s.plan={x,y,w,h};
    });
    el.addEventListener("pointerup",()=>{start=null;if(moved){save();setTimeout(()=>moved=false,50)}});
    el.addEventListener("pointercancel",()=>{start=null;if(moved)save()});
    el.addEventListener("click",()=>{if(!moved)navigate("spaces",el.dataset.furn)});
  });
}
const dlg=$("#dialog"), body=$("#dialogBody");
function modal(title,html){
  stopScan();
  body.innerHTML=`<div class="modal"><div class="modal-head"><h2>${esc(title)}</h2><button class="close" data-close aria-label="닫기">${icon("close")}</button></div>${html}</div>`;
  if(!dlg.open)dlg.showModal();
}
function closeModal(){stopScan();dlg.close()}
dlg.addEventListener("close",stopScan);
const option=(v,label,chosen)=>`<option value="${esc(v)}" ${v===chosen?"selected":""}>${esc(label)}</option>`;
function parentOptions(chosen,exclude=null){
  return option("","방 선택 또는 새 방 만들기",chosen)+data.spaces.filter(s=>!exclude||!chain(s.id).some(c=>c.id===exclude)).map(s=>option(s.id,placePath(s.id),chosen)).join("");
}
function spaceForm(kind="cabinet",parentId=null,editId=null){
  const current=space(editId), k=current?.kind||kind, parent=current?.parentId??parentId??filterId??rooms()[0]?.id??"";
  const p=current?.plan||{w:24,h:17};
  const roomOnly=k==="room";
  modal(current?"공간 수정":roomOnly?"내 방 만들기":"공간 추가",`<form id="spaceForm">
    <label class="field" ${roomOnly?'hidden':''}>공간 종류<select name="kind" ${current?"disabled":""}>${Object.entries(kinds).map(([v,l])=>option(v,l,k)).join("")}</select></label>
    <label class="field">${roomOnly?"방 이름":"공간 이름"}<input name="name" required maxlength="160" placeholder="${roomOnly?"예: 내 침실":"예: 침실 옷장"}" value="${esc(current?.name||"")}"></label>
    <div id="parentField"><label class="field">위치<select name="parent">${parentOptions(parent,editId)}</select></label>
    <label class="field" id="newRoomField">새 방 이름<input name="newRoom" maxlength="160" placeholder="예: 내 방"></label></div>
    <div id="planField"><label class="field">왼쪽 위치 (%)<input name="x" type="number" min="0" max="92" value="${p.x??4}"></label>
    <label class="field">위쪽 위치 (%)<input name="y" type="number" min="0" max="92" value="${p.y??4}"></label>
    <label class="field">평면도 가구 너비 (%)<input name="w" type="number" min="8" max="90" value="${p.w}"></label>
    <label class="field">평면도 가구 깊이 (%)<input name="h" type="number" min="8" max="90" value="${p.h}"></label></div>
    <label class="field">연결할 QR 내용 (선택)<input name="qr" maxlength="1000" placeholder="스캔한 코드 또는 직접 입력" value="${esc(current?.qr||"")}"></label>
    <button class="primary" type="submit">${current?"변경 저장":roomOnly?"방 만들기":"공간 만들기"}</button>
    ${current?'<button type="button" class="danger" id="deleteSpace" style="margin-top:12px;width:100%">공간 삭제</button>':""}</form>`);
  const f=$("#spaceForm");
  function toggle(){
    const kindNow=current?.kind||f.elements.kind.value, par=f.elements.parent.value;
    $("#parentField").hidden=kindNow==="room";
    $("#newRoomField").hidden=kindNow==="room"||!!par;
    f.elements.newRoom.required=kindNow!=="room"&&!par;
    $("#planField").hidden=kindNow==="room"||!!par&&space(par)?.kind!=="room";
  }
  f.elements.kind.addEventListener("change",toggle);f.elements.parent.addEventListener("change",toggle);toggle();
  f.addEventListener("submit",e=>{
    e.preventDefault();const fd=new FormData(f), kind=current?.kind||fd.get("kind"), name=String(fd.get("name")).trim(), qr=String(fd.get("qr")).trim();
    if(!name){toast("이름을 입력하세요.");return}
    if(qr&&data.spaces.some(s=>s.qr===qr&&s.id!==editId)){toast("이미 다른 공간에 연결된 QR이에요.");return}
    let parentId=kind==="room"?null:String(fd.get("parent")||"");
    if(kind!=="room"&&!parentId){
      const n=String(fd.get("newRoom")||"").trim();if(!n){toast("방 이름을 입력하세요.");return}
      parentId=id();data.spaces.push({id:parentId,name:n,kind:"room",parentId:null});
    }
    const w=Math.max(8,Math.min(90,Number(fd.get("w"))||24)),h=Math.max(8,Math.min(90,Number(fd.get("h"))||17));
    const plan={x:Math.max(0,Math.min(Number(fd.get("x"))||0,100-w)),y:Math.max(0,Math.min(Number(fd.get("y"))||0,100-h)),w,h};
    if(current)Object.assign(current,{name,parentId,qr,plan});
    else data.spaces.push({id:id(),name,kind,parentId,qr,plan:{...plan,x:Math.min(100-w,4+(children(parentId).length%3)*29),y:Math.min(100-h,4+Math.floor(children(parentId).length/3)*20)}});
    closeModal();save();
    if(!current&&kind==="room")navigate("spaces",data.spaces.at(-1).id);else render();
    toast(current?"공간을 수정했어요.":"공간을 추가했어요.");
  });
  if(current)$("#deleteSpace").onclick=()=>{
    const ids=new Set(data.spaces.filter(s=>chain(s.id).some(c=>c.id===editId)).map(s=>s.id));
    if(!confirm("이 공간과 하위 공간, 안의 물건을 모두 삭제할까요?"))return;
    data.spaces=data.spaces.filter(s=>!ids.has(s.id));data.items=data.items.filter(i=>!ids.has(i.spaceId));
    selected=null;filterId=null;roomId=null;closeModal();save();render();
  };
}
async function photoBlob(file){
  const bitmap=await createImageBitmap(file), scale=Math.min(1,1000/Math.max(bitmap.width,bitmap.height));
  const canvas=document.createElement("canvas");canvas.width=Math.round(bitmap.width*scale);canvas.height=Math.round(bitmap.height*scale);
  canvas.getContext("2d").drawImage(bitmap,0,0,canvas.width,canvas.height);bitmap.close();
  return new Promise((resolve,reject)=>canvas.toBlob(b=>b?resolve(b):reject(Error("사진 변환 실패")),"image/jpeg",.78));
}
function itemForm(itemId=null,spaceId=null){
  const current=data.items.find(i=>i.id===itemId), chosen=current?.spaceId||spaceId||selected||"";
  if(!data.spaces.length){toast("먼저 공간을 추가해 주세요.");spaceForm("room");return}
  modal(current?"물건 수정":"물건 등록",`<form id="itemForm">
    ${current?'<button type="button" class="secondary" id="itemLocation">보관 위치 보기</button>':""}
    <label class="field">물건 이름<input name="name" required maxlength="160" placeholder="예: 휴대폰 충전기" value="${esc(current?.name||"")}"></label>
    <label class="field">장르<input name="category" list="categoryNames" maxlength="80" placeholder="예: 속옷" value="${esc(current?.category||"")}"></label>
    <datalist id="categoryNames">${[...new Set(data.items.map(categoryOf).filter(c=>c!=="미분류"))].map(c=>`<option value="${esc(c)}"></option>`).join("")}</datalist>
    <label class="field">보관 위치<select name="space" required>${option("","위치를 선택하세요",chosen)}${data.spaces.map(s=>option(s.id,placePath(s.id),chosen)).join("")}</select></label>
    <label class="field">메모·검색어<textarea name="note" maxlength="1000" placeholder="색상, 종류 등">${esc(current?.note||"")}</textarea></label>
    ${current?.photo?`<img src="${esc(photoSrc(current.photo))}" alt="물건 사진" style="max-width:100%;max-height:140px;border-radius:10px">`:""}
    <label class="field">사진 (선택)<input name="photo" type="file" accept="image/*"></label>
    <button class="primary" type="submit">물건 저장</button>
    ${current?'<button type="button" class="danger" id="deleteItem" style="margin-top:12px;width:100%">물건 삭제</button>':""}</form>`);
  const f=$("#itemForm");
  if(current)$("#itemLocation").onclick=()=>{closeModal();navigate("spaces",current.spaceId)};
  f.onsubmit=async e=>{
    e.preventDefault();const fd=new FormData(f),name=String(fd.get("name")).trim(), target=String(fd.get("space"));
    if(!name||!space(target))return;
    const submit=f.querySelector("[type=submit]");submit.disabled=true;
    try{
      let photo=current?.photo||"";
      const file=fd.get("photo");
      if(file?.size){
        const blob=await photoBlob(file);
        if(LocalProfiles.active){
          photo=id();data.photos||={};
          data.photos[photo]=await new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(reader.result);reader.onerror=reject;reader.readAsDataURL(blob)});
        }else{const r=await api("/api/photo",{method:"POST",headers:{"content-type":"image/jpeg"},body:blob});photo=r.id}
      }
      const record={name,category:String(fd.get("category")||"").trim()||"미분류",spaceId:target,note:String(fd.get("note")).trim(),photo};
      if(current)Object.assign(current,record);else data.items.push({id:id(),...record});
      closeModal();save();render();toast("물건을 저장했어요.");
    }catch(err){toast(err.message)}finally{submit.disabled=false}
  };
  if(current)$("#deleteItem").onclick=()=>{if(confirm("이 물건을 삭제할까요?")){data.items=data.items.filter(i=>i.id!==itemId);closeModal();save();render()}};
}
function stopScan(){
  scanEpoch++;if(scanFrame)cancelAnimationFrame(scanFrame);scanFrame=0;
  if(scanStream){scanStream.getTracks().forEach(t=>t.stop());scanStream=null}
  scanMode=null;
}
function handleCode(raw,mode){
  const code=String(raw||"").trim();if(!code)return;
  if(code.length>1000){toast("QR 내용이 너무 길어요.");return}
  if(mode?.bind){
    const s=space(mode.bind);if(!s)return;
    if(data.spaces.some(x=>x.qr===code&&x.id!==s.id)){toast("이미 다른 공간에 연결된 QR이에요.");return}
    s.qr=code;closeModal();save();render();toast("QR을 공간에 연결했어요.");return;
  }
  const linked=spaceFromUrl(code);
  if(linked){closeModal();navigate("spaces",linked.id);toast("연결된 공간을 열었어요.");return}
  const match=data.spaces.find(s=>s.qr===code);
  if(match){closeModal();navigate("spaces",match.id);toast("연결된 공간을 열었어요.");return}
  modal("새 QR 연결",`<p class="muted">등록되지 않은 QR이에요. 연결할 공간을 선택해 주세요.</p>
    <form id="linkForm"><label class="field">수납공간<select name="space" required>${option("","공간 선택","")}${data.spaces.map(s=>option(s.id,placePath(s.id),"")).join("")}</select></label>
    <button class="primary" type="submit">QR 연결</button></form>
    ${!data.spaces.length?'<button class="secondary" data-add="room">방부터 추가</button>':""}`);
  $("#linkForm").onsubmit=e=>{e.preventDefault();const s=space(new FormData(e.target).get("space"));if(s){s.qr=code;closeModal();save();navigate("spaces",s.id);toast("QR을 연결했어요.")}};
}
function openScan(bind=null){
  modal(bind?"공간에 QR 연결":"QR 스캔",`<p class="muted">집에 붙어 있는 QR을 카메라에 비춰 주세요. 처음에는 공간에 연결할 수 있어요.</p>
    <div class="scan-target" style="margin-top:14px"><video class="scanner" id="video" playsinline muted></video></div>
    <div class="actions"><button class="primary" id="startCam">${icon("camera")} 카메라 켜기</button></div>
    <label class="field">QR 사진에서 읽기<input id="qrPhoto" type="file" accept="image/*" capture="environment"></label>
    <form id="codeForm"><label class="field">코드 직접 입력<input name="code" maxlength="1000" placeholder="QR 내용 또는 식별 코드"></label><button class="secondary" type="submit">코드 확인</button></form>`);
  scanMode={bind};const mode=scanMode;
  $("#codeForm").onsubmit=e=>{e.preventDefault();handleCode(new FormData(e.target).get("code"),mode)};
  $("#qrPhoto").onchange=async e=>{
    const f=e.target.files[0];if(!f)return;
    try{const b=await createImageBitmap(f),c=document.createElement("canvas");c.width=b.width;c.height=b.height;const ctx=c.getContext("2d");ctx.drawImage(b,0,0);b.close();const im=ctx.getImageData(0,0,c.width,c.height);const found=jsQR(im.data,im.width,im.height);if(found)handleCode(found.data,mode);else toast("QR을 찾지 못했어요. 더 선명한 사진을 선택하세요.")}catch{toast("사진을 읽지 못했어요.")}
  };
  $("#startCam").onclick=async()=>{
    const epoch=scanEpoch, video=$("#video"), button=$("#startCam");button.disabled=true;
    try{
      if(!navigator.mediaDevices?.getUserMedia)throw Error();
      const stream=await navigator.mediaDevices.getUserMedia({video:{facingMode:{ideal:"environment"}},audio:false});
      if(epoch!==scanEpoch||!dlg.open){stream.getTracks().forEach(t=>t.stop());return}
      scanStream=stream;video.srcObject=stream;await video.play();
      const c=document.createElement("canvas"),ctx=c.getContext("2d",{willReadFrequently:true});
      const tick=()=>{
        if(!scanStream||epoch!==scanEpoch)return;
        if(video.readyState>=2&&video.videoWidth){
          c.width=Math.min(video.videoWidth,800);c.height=Math.round(video.videoHeight*c.width/video.videoWidth);ctx.drawImage(video,0,0,c.width,c.height);
          const im=ctx.getImageData(0,0,c.width,c.height), found=jsQR(im.data,im.width,im.height,{inversionAttempts:"dontInvert"});
          if(found){handleCode(found.data,mode);return}
        }
        scanFrame=requestAnimationFrame(tick);
      };tick();button.textContent="카메라 사용 중";
    }catch{button.disabled=false;toast("카메라 권한을 확인하거나 QR 사진을 선택하세요.")}
  };
}
document.addEventListener("click",e=>{
  const b=e.target.closest("button");if(!b||b.disabled)return;const d=b.dataset;
  if("close" in d){closeModal();return}
  if("photoRoom" in d){openRoomVision();return}
  if(d.nav){navigate(d.nav);return}
  if(d.open){closeModalIfOpen();navigate("spaces",d.open);return}
  if("back" in d){navigate("spaces",d.back||null);return}
  if("filter" in d){filterId=d.filter||null;render();return}
  if(d.room){roomId=d.room;render();return}
  if(d.locate){roomId=d.locate;navigate("map");return}
  if(d.add){spaceForm(d.add,selected||filterId||roomId);return}
  if(d.addChild){spaceForm(space(d.addChild)?.kind==="room"?"cabinet":"drawer",d.addChild);return}
  if(d.editSpace){spaceForm(null,null,d.editSpace);return}
  if(d.addItem){itemForm(null,d.addItem);return}
  if(d.item){itemForm(d.item);return}
  if(d.bind){openScan(d.bind);return}
  if(d.layout){openLayout(d.layout);return}
  if(d.qr){qrPrintForm(d.qr);return}
});
function closeModalIfOpen(){if(dlg.open)closeModal()}
async function init(){
  $("#brandIcon").innerHTML=icon("home",26);renderNav();
  try{
    const r=await api("/api/state");data=r.data;revision=r.revision;loaded=true;
    $("#account").textContent=r.user;status("계정 연결됨");render();openLinkedSpace();
  }catch(e){
    if(e.status===401){welcomePage();return}
    status("연결 실패");$("#content").innerHTML=`<div class="panel"><h2>공간을 불러오지 못했어요</h2><p class="sub">${esc(e.message)}</p><button class="primary" id="retry" style="margin-top:14px">다시 시도</button><p class="sub"><a href="/signin-with-chatgpt?return_to=%2F" target="_top">로그인</a></p></div>`;
    $("#retry").onclick=init;
  }
}
function downloadBackup(){
  const url=URL.createObjectURL(new Blob([JSON.stringify(data,null,2)],{type:"application/json"}));
  const a=document.createElement("a");a.href=url;a.download="room-inventory.json";a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
}
$("#sync").parentElement.onclick=()=>{
  if(!failed)return;
  if(conflict){
    modal("다른 기기에서 변경됨",`<p class="muted">현재 변경사항을 파일로 보관한 뒤 최신 계정 데이터를 다시 불러올 수 있어요.</p>
      <div class="actions"><button class="secondary" id="backupNow">변경사항 내려받기</button><button class="primary" id="reloadNow">최신 데이터 불러오기</button></div>`);
    $("#backupNow").onclick=downloadBackup;
    $("#reloadNow").onclick=async()=>{if(!confirm("이 기기의 저장되지 않은 변경사항을 지우고 최신 데이터를 불러올까요?"))return;
      try{const r=await api("/api/state");data=r.data;revision=r.revision;dirty=false;failed=false;conflict=false;status("계정에 저장됨");closeModal();navigate("spaces")}catch(e){toast(e.message)}};
  }else if(confirm("저장에 실패한 변경사항을 다시 저장할까요?"))save();
};
$("#accountBtn").onclick=()=>accountPanel();
window.addEventListener("beforeunload",e=>{if(dirty||saving){e.preventDefault();e.returnValue=""}});
init();

// Interior rectangles are percentages of the cabinet face. Space IDs remain
// unchanged so item locations and QR links continue to refer to the same space.
function gridRect(n, rows, cols) {
  return {x:(n%cols)*100/cols,y:Math.floor(n/cols)*100/rows,w:100/cols,h:100/rows};
}
function interiorCells(sid) {
  const kids=children(sid), cols=Math.max(1,Math.ceil(Math.sqrt(kids.length)));
  return kids.map((s,n)=>({...s,cell:s.cell||gridRect(n,Math.ceil(kids.length/cols),cols)}));
}
function cellStyle(r) {
  return 'left:'+r.x+'%;top:'+r.y+'%;width:'+r.w+'%;height:'+r.h+'%';
}
function interiorView(sid) {
  const cells=interiorCells(sid);
  if(!cells.length)return '<p class="empty-note">칸 배치 편집에서 선반과 서랍을 만들 수 있어요.</p>';
  return '<div class="interior-board">'+cells.map((s,n)=>'<button class="interior-cell" style="'+cellStyle(s.cell)+'" data-open="'+esc(s.id)+'" aria-label="'+esc(s.name)+'"><strong>'+(n+1)+'</strong></button>').join('')+'</div><div class="cell-legend">'+cells.map((s,n)=>'<button class="list-row" data-open="'+esc(s.id)+'"><span class="cell-number">'+(n+1)+'</span><span class="row-text"><strong>'+esc(s.name)+'</strong><small>'+esc(kinds[s.kind])+' · 물건 '+items(s.id).length+'개</small></span></button>').join('')+'</div>';
}
function overlaps(a,b) {
  const e=0.01;
  return a.x<b.x+b.w-e&&a.x+a.w>b.x+e&&a.y<b.y+b.h-e&&a.y+a.h>b.y+e;
}
const furnitureLabels={'wardrobe':'옷장','cabinet':'수납장','desk':'책상','shelf':'선반','bed':'침대','table':'테이블','sofa':'소파','chair':'의자'};
const cellLabels={'drawer':'서랍','shelf':'선반','storage bin':'보관함','compartment':'수납칸'};
async function detectPhoto(file,labels,onStatus){
  const bitmap=await createImageBitmap(file), scale=Math.min(1,1024/Math.max(bitmap.width,bitmap.height));
  const canvas=document.createElement('canvas');canvas.width=Math.max(1,Math.round(bitmap.width*scale));canvas.height=Math.max(1,Math.round(bitmap.height*scale));
  canvas.getContext('2d').drawImage(bitmap,0,0,canvas.width,canvas.height);bitmap.close();
  const image=canvas.toDataURL('image/jpeg',.85), worker=new Worker('/vision-worker.js',{type:'module'});
  return new Promise((resolve,reject)=>{
    const finish=()=>{clearTimeout(timer);worker.terminate()};
    const timer=setTimeout(()=>{finish();reject(Error('AI 분석 시간이 초과됐어요.'))},300000);
    worker.onmessage=({data:d})=>{if(d.type==='status')onStatus(d.text);else if(d.type==='result'){finish();resolve({image,width:canvas.width,height:canvas.height,results:d.results})}else if(d.type==='error'){finish();reject(Error(d.text))}};
    worker.onerror=()=>{finish();reject(Error('AI 모델을 불러오지 못했어요.'))};
    worker.postMessage({image,labels:Object.keys(labels)});
  });
}
function detectionRect(box,w,h){
  const x=Math.max(0,Math.min(99,box.xmin/w*100)),y=Math.max(0,Math.min(99,box.ymin/h*100));
  return {x,y,w:Math.max(1,Math.min(100-x,(box.xmax-box.xmin)/w*100)),h:Math.max(1,Math.min(100-y,(box.ymax-box.ymin)/h*100))};
}
function photoNotice(){return '무료 AI 모델을 처음 사용할 때 인터넷으로 모델 파일을 내려받습니다. 사진은 기기에서 분석합니다. 가려진 구조와 실제 평면 깊이는 확인할 수 없습니다.'}
function openRoomVision(){
  modal('사진으로 방 초안',`<p class="muted">${photoNotice()}</p><label class="field">방 이름<input id="visionRoomName" maxlength="160" value="내 방"></label>
    <label class="field">사진 선택<input id="roomPhoto" type="file" accept="image/*"></label><label class="field">카메라로 촬영<input id="roomCamera" type="file" accept="image/*" capture="environment"></label>
    <p class="muted" id="roomHint">사진을 선택하면 가구 후보를 찾습니다.</p><div id="roomCandidates"></div>`);
  async function analyze(e){
    const file=e.target.files[0];if(!file)return;
    const hint=$('#roomHint'), target=$('#roomCandidates');target.innerHTML='';
    const inputs=[$('#roomPhoto'),$('#roomCamera')];inputs.forEach(x=>x.disabled=true);
    try{
      const r=await detectPhoto(file,furnitureLabels,t=>{if(hint.isConnected)hint.textContent=t});
      if(!hint.isConnected)return;
      const found=r.results.filter(x=>furnitureLabels[x.label]&&x.score>=.12).slice(0,20);
      hint.textContent=found.length?'후보 이름과 평면 위치를 확인하세요. 좌표는 사진에서 옮긴 초기값입니다.':'가구를 찾지 못했어요. 다른 각도에서 촬영해 보세요.';
      target.innerHTML='<img class="vision-photo" alt="분석한 방 사진" src="'+r.image+'">'+found.map((x,n)=>{
        const b=detectionRect(x.box,r.width,r.height);
        return `<div class="candidate"><label><input type="checkbox" checked> 가구 ${n+1} · ${Math.round(x.score*100)}%</label><label class="field">이름<input class="candidate-name" maxlength="160" value="${esc(furnitureLabels[x.label])}"></label><div class="candidate-coords">${['x','y','w','h'].map((k,j)=>`<label>${['왼쪽','위','너비','깊이'][j]} %<input data-coord="${k}" type="number" min="${j<2?0:8}" max="90" value="${Math.max(j<2?0:8,Math.min(90,Math.round(b[k])))}"></label>`).join('')}</div></div>`;
      }).join('')+'<button class="primary" id="applyRoomVision">선택한 방과 가구 만들기</button>';
      $('#applyRoomVision').onclick=()=>{
        const name=$('#visionRoomName').value.trim();if(!name){toast('방 이름을 입력하세요.');return}
        const records=[];
        for(const el of target.querySelectorAll('.candidate')){
          if(!el.querySelector('[type=checkbox]').checked)continue;
          const label=el.querySelector('.candidate-name').value.trim(),p={};
          el.querySelectorAll('[data-coord]').forEach(i=>p[i.dataset.coord]=Number(i.value));
          if(!label||p.x<0||p.y<0||p.w<8||p.h<8||p.x+p.w>100||p.y+p.h>100){toast('이름과 평면 좌표를 확인하세요.');return}
          records.push({name:label,plan:p});
        }
        const rid=id();data.spaces.push({id:rid,name,kind:'room',parentId:null});
        records.forEach(r=>data.spaces.push({id:id(),parentId:rid,kind:'cabinet',...r}));
        roomId=rid;closeModal();save();navigate('map');toast('방 초안을 만들었어요. 평면도에서 위치를 조정하세요.');
      };
    }catch{if(hint.isConnected)hint.textContent='AI 분석에 실패했어요. 인터넷 연결과 기기 메모리를 확인하고 다시 시도하세요.'}
    finally{inputs.forEach(x=>x.disabled=false)}
  }
  $('#roomPhoto').onchange=analyze;$('#roomCamera').onchange=analyze;
}
// Estimate repeated straight boundaries from image gradients, entirely on device.
async function estimateGrid(file) {
  const bitmap=await createImageBitmap(file);
  const canvas=document.createElement('canvas'), scale=Math.min(1,640/Math.max(bitmap.width,bitmap.height));
  const w=canvas.width=Math.max(2,Math.round(bitmap.width*scale)), h=canvas.height=Math.max(2,Math.round(bitmap.height*scale));
  const ctx=canvas.getContext('2d',{willReadFrequently:true});
  ctx.drawImage(bitmap,0,0,w,h);bitmap.close();
  const rgba=ctx.getImageData(0,0,w,h).data, gray=new Float32Array(w*h);
  for(let i=0;i<gray.length;i++)gray[i]=rgba[i*4]*.299+rgba[i*4+1]*.587+rgba[i*4+2]*.114;
  const xs=new Float64Array(w),ys=new Float64Array(h);
  for(let y=1;y<h;y++)for(let x=1;x<w;x++){
    const p=y*w+x;
    xs[x]+=Math.abs(gray[p]-gray[p-1])/h;
    ys[y]+=Math.abs(gray[p]-gray[p-w])/w;
  }
  function countLines(scores) {
    const len=scores.length, margin=Math.max(3,Math.round(len*.07)), gap=Math.max(4,Math.round(len*.09));
    const values=Array.from(scores), inner=values.slice(margin,len-margin).sort((a,b)=>a-b);
    if(!inner.length)return 1;
    const median=inner[Math.floor(inner.length/2)], peak=Math.max(...inner);
    if(peak<3)return 1;
    const candidates=[];
    for(let i=margin;i<len-margin;i++)if(values[i]>=Math.max(3,median*1.7,peak*.48)&&values[i]>=values[i-1]&&values[i]>values[i+1])candidates.push(i);
    const chosen=[];
    for(const i of candidates.sort((a,b)=>values[b]-values[a]))if(chosen.every(j=>Math.abs(i-j)>gap))chosen.push(i);
    return Math.min(6,chosen.length+1);
  }
  return {rows:countLines(ys),cols:countLines(xs),preview:canvas.toDataURL('image/jpeg',.7)};
}
function openLayout(sid) {
  const parent=space(sid);if(!parent)return;
  let draft=interiorCells(sid).map(s=>({...s,cell:{...s.cell}}));
  let active=draft[0]?.id||null, preview='', rows=1,cols=1;
  modal('가구 칸 배치 편집', '<p class="muted">'+esc(parent.name)+' 내부를 편집하세요. 변경사항은 저장할 때 적용됩니다.</p>'+
    '<label class="field">가구 내부 사진으로 초안 만들기<input id="layoutPhoto" type="file" accept="image/*"></label><label class="field">카메라로 촬영<input id="layoutCamera" type="file" accept="image/*" capture="environment"></label>'+
    '<p class="muted" id="photoHint">'+photoNotice()+'</p><div id="layoutPreview"></div>'+
    '<div class="layout-controls"><label>행 <input id="layoutRows" type="number" min="1" max="6" value="1"></label><label>열 <input id="layoutCols" type="number" min="1" max="6" value="1"></label><button class="secondary" id="makeGrid">격자 적용</button></div>'+
    '<p class="muted">칸을 선택하거나 끌어서 이동하세요. 겹치는 위치에는 놓을 수 없습니다.</p>'+
    '<div id="layoutBoard" class="interior-board editing"></div>'+
    '<div id="cellFields"></div><div class="layout-controls"><button class="secondary" id="splitX">좌우 분할</button><button class="secondary" id="splitY">상하 분할</button><button class="secondary" id="addCell">칸 추가</button></div>'+
    '<button class="primary" id="saveLayout" style="margin-top:16px">배치 저장</button>');
  const rowsEl=$('#layoutRows'),colsEl=$('#layoutCols');
  function syncFields() {
    const s=draft.find(x=>x.id===active);
    $('#cellFields').innerHTML=s?'<label class="field">칸 이름<input id="cellName" maxlength="160" value="'+esc(s.name)+'"></label><label class="field">종류<select id="cellKind">'+['drawer','box','cabinet'].map(k=>option(k,kinds[k],s.kind)).join('')+'</select></label>':'';
    if(s){$('#cellName').oninput=e=>{s.name=e.target.value};$('#cellKind').onchange=e=>{s.kind=e.target.value}}
  }
  function draw() {
    const board=$('#layoutBoard');
    board.innerHTML=draft.map((s,n)=>'<button class="interior-cell '+(s.id===active?'chosen':'')+'" data-cell="'+esc(s.id)+'" style="'+cellStyle(s.cell)+'" aria-label="'+esc(s.name)+'">'+(n+1)+'</button>').join('');
    board.querySelectorAll('[data-cell]').forEach(el=>{
      const s=draft.find(x=>x.id===el.dataset.cell);
      let start=null, hover=null;
      el.onpointerdown=e=>{if(e.button!==0)return;start={x:e.clientX,y:e.clientY,rect:{...s.cell}};el.setPointerCapture(e.pointerId)};
      el.onpointermove=e=>{
        if(!start)return;
        const b=board.getBoundingClientRect(),r=start.rect;
        const x=Math.max(0,Math.min(100-r.w,Math.round(r.x+(e.clientX-start.x)/b.width*100)));
        const y=Math.max(0,Math.min(100-r.h,Math.round(r.y+(e.clientY-start.y)/b.height*100)));
        const next={...r,x,y};
        hover=draft.find(t=>t!==s&&overlaps(next,t.cell)&&x+r.w/2>=t.cell.x&&x+r.w/2<=t.cell.x+t.cell.w&&y+r.h/2>=t.cell.y&&y+r.h/2<=t.cell.y+t.cell.h)||null;
        if(!draft.some(t=>t!==s&&overlaps(next,t.cell))){s.cell=next;el.style.left=x+'%';el.style.top=y+'%'}
      };
      el.onpointerup=()=>{
        if(start&&hover&&Math.abs(start.rect.w-hover.cell.w)<.01&&Math.abs(start.rect.h-hover.cell.h)<.01){
          const target={...hover.cell}, origin=start.rect;
          if(!draft.some(t=>t!==s&&t!==hover&&(overlaps(target,t.cell)||overlaps(origin,t.cell)))){s.cell=target;hover.cell=origin}
        }
        start=null;hover=null;active=s.id;draw()
      };
      el.onpointercancel=()=>{if(start)s.cell=start.rect;start=null;hover=null;draw()};
      el.onclick=()=>{if(active!==s.id){active=s.id;draw()}};
    });
    syncFields();
  }
  function fresh(r) {return {id:id(),parentId:sid,name:'칸 '+(draft.length+1),kind:'drawer',cell:r}}
  $('#makeGrid').onclick=()=>{
    rows=Math.max(1,Math.min(6,Math.floor(Number(rowsEl.value)||1)));
    cols=Math.max(1,Math.min(6,Math.floor(Number(colsEl.value)||1)));
    if(rows*cols<draft.length){toast('기존 칸보다 작은 격자는 적용할 수 없어요.');return}
    if(draft.length&&!confirm('기존 칸을 순서대로 새 격자에 배치할까요?'))return;
    const old=draft.slice();
    draft=[];
    for(let n=0;n<rows*cols;n++){const s=old[n]||fresh(gridRect(n,rows,cols));s.cell=gridRect(n,rows,cols);draft.push(s)}
    active=draft[0].id;draw();
  };
  function split(axis) {
    const s=draft.find(x=>x.id===active);if(!s){toast('먼저 칸을 만드세요.');return}
    const r=s.cell, size=axis==='x'?'w':'h';
    if(r[size]<10){toast('칸이 너무 작아요.');return}
    const half={...r,[size]:r[size]/2,[axis]:r[axis]+r[size]/2};
    s.cell={...r,[size]:r[size]/2};
    const next=fresh(half);draft.push(next);active=next.id;draw();
  }
  $('#splitX').onclick=()=>split('x');$('#splitY').onclick=()=>split('y');
  $('#addCell').onclick=()=>{
    for(let y=0;y<=80;y+=5)for(let x=0;x<=80;x+=5){
      const r={x,y,w:20,h:20};
      if(!draft.some(s=>overlaps(r,s.cell))){const s=fresh(r);draft.push(s);active=s.id;draw();return}
    }
    toast('빈 공간이 없어요. 기존 칸을 분할하세요.');
  };
  async function analyzeLayout(e){
    const file=e.target.files[0];if(!file)return;
    const hint=$('#photoHint');hint.textContent='사진 분석 중…';
    const inputs=[$('#layoutPhoto'),$('#layoutCamera')];inputs.forEach(x=>x.disabled=true);
    try{
      const result=await detectPhoto(file,cellLabels,t=>{if(hint.isConnected)hint.textContent=t});
      if(!dlg.open||!hint.isConnected)return;
      const proposals=[];
      for(const x of result.results){
        if(!cellLabels[x.label]||x.score<.12)continue;
        const rect=detectionRect(x.box,result.width,result.height);
        if(rect.w<5||rect.h<5||[...draft.map(s=>s.cell),...proposals.map(p=>p.cell)].some(r=>overlaps(r,rect)))continue;
        proposals.push({cell:rect,name:cellLabels[x.label],kind:x.label==='storage bin'?'box':'drawer',score:x.score});
      }
      const target=$('#layoutPreview');target.innerHTML='<img class="layout-photo" alt="분석한 가구 사진" src="'+result.image+'">'+proposals.map((p,n)=>`<label class="candidate"><input type="checkbox" checked data-proposal="${n}"> ${esc(p.name)} · ${Math.round(p.score*100)}%</label>`).join('')+(proposals.length?'<button class="secondary" id="addProposals">선택한 칸 초안에 추가</button>':'');
      hint.textContent=proposals.length?'사진에서 찾은 칸입니다. 기존 칸과 겹치는 후보는 제외했습니다. 추가 후 위치를 조정하세요.':'추가할 칸을 찾지 못했어요. 열린 서랍을 가까이 촬영하거나 직접 편집하세요.';
      if(proposals.length)$('#addProposals').onclick=()=>{
        target.querySelectorAll('[data-proposal]:checked').forEach(el=>{const p=proposals[Number(el.dataset.proposal)];draft.push({id:id(),parentId:sid,name:p.name,kind:p.kind,cell:p.cell});active=draft.at(-1).id});
        target.innerHTML='';draw();hint.textContent='선택한 칸을 초안에 추가했어요. 배치 저장으로 적용하세요.';
      };
    }catch{if(hint.isConnected)hint.textContent='AI 분석에 실패했어요. 인터넷 연결과 기기 메모리를 확인하세요.'}
    finally{inputs.forEach(x=>x.disabled=false)}
  }
  $('#layoutPhoto').onchange=analyzeLayout;$('#layoutCamera').onchange=analyzeLayout;
  $('#saveLayout').onclick=()=>{
    if(draft.some(s=>!s.name.trim())){toast('모든 칸의 이름을 입력하세요.');return}
    for(const s of draft){const existing=space(s.id);if(existing)Object.assign(existing,{name:s.name.trim(),kind:s.kind,cell:s.cell});else data.spaces.push({...s,name:s.name.trim()})}
    closeModal();save();render();toast('가구 배치를 저장했어요.');
  };
  draw();
}

function welcomePage() {
  loaded=false;status("시작하기");$("#account").textContent="프로필 선택";
  $("#content").innerHTML=`<div class="heading"><div><p class="eyebrow">MY HOME INVENTORY</p><h1>내 방 정리 시작하기</h1><p class="sub">무료 프로필을 만들고 방과 가구를 기록하세요.</p></div></div>
    <div class="panel"><h2>이 기기에 무료 프로필 만들기</h2><p class="sub">암호로 보호된 기록을 이 브라우저에 저장합니다. 다른 기기로 옮기려면 암호화 파일을 내보내세요.</p>
    <div class="actions"><button class="primary" id="createProfile">프로필 만들기</button><button class="secondary" id="unlockProfile">기존 프로필 열기</button></div></div>
    <div class="panel" style="margin-top:16px"><h2>계정으로 동기화</h2><p class="sub">ChatGPT 계정으로 로그인하면 같은 계정의 기기에서 기록을 불러옵니다. 계정이 없다면 로그인 화면에서 ChatGPT 계정을 만들어 주세요. 가입과 계정 관리는 ChatGPT에서 진행합니다.</p>
    <div class="actions"><a class="secondary" href="/signin-with-chatgpt?return_to=%2F" target="_top">로그인·계정 만들기</a></div></div>`;
  $("#createProfile").onclick=()=>profileForm(true);
  $("#unlockProfile").onclick=()=>profileForm(false);
}
function activateProfile(d) {
  data=d;data.spaces||=[];data.items||=[];loaded=true;dirty=false;failed=false;conflict=false;
  $("#account").textContent=LocalProfiles.name;status("기기에 저장됨");closeModal();navigate("spaces");openLinkedSpace();
  if(!data.spaces.length)spaceForm("room");
}
async function profileForm(create) {
  let profiles=[];
  try{profiles=await LocalProfiles.list()}catch{toast("브라우저 저장소를 열 수 없어요.");return}
  modal(create?"무료 프로필 만들기":"프로필 열기",`<p class="muted">프로필은 이 브라우저에 암호화해 저장합니다. 암호를 잊으면 복구할 수 없습니다.</p>
    <form id="profileForm">
      ${create?'<label class="field">프로필 이름<input name="name" required maxlength="80" autocomplete="nickname"></label>':
      `<label class="field">프로필 선택<select name="profile" required>${option("","선택하세요","")}${profiles.map(p=>option(p.id,p.name,"")).join("")}</select></label>`}
      <label class="field">암호<input name="password" type="password" required minlength="8" autocomplete="${create?"new-password":"current-password"}"></label>
      ${create?'<label class="field">암호 확인<input name="confirm" type="password" required minlength="8" autocomplete="new-password"></label>':""}
      <button class="primary" type="submit">${create?"프로필 만들기":"잠금 해제"}</button>
    </form>
    <div class="actions"><button class="secondary" id="profileMode">${create?"기존 프로필 열기":"새 프로필 만들기"}</button></div>
    <label class="field">암호화 프로필 파일 가져오기<input type="file" id="importProfile" accept=".json,application/json"></label>`);
  $("#profileMode").onclick=()=>profileForm(!create);
  $("#importProfile").onchange=async e=>{
    const file=e.target.files[0];if(!file)return;
    try{await LocalProfiles.importFile(file);toast("프로필 파일을 가져왔어요.");profileForm(false)}catch(err){toast(err.message)}
  };
  $("#profileForm").onsubmit=async e=>{
    e.preventDefault();const f=new FormData(e.target),password=String(f.get("password"));
    if(create&&password!==f.get("confirm")){toast("암호가 일치하지 않아요.");return}
    const button=e.target.querySelector("button");button.disabled=true;
    try{
      const d=create?await LocalProfiles.create(String(f.get("name")).trim(),password):await LocalProfiles.unlock(f.get("profile"),password);
      activateProfile(d);
    }catch(err){toast(err.message)}finally{button.disabled=false}
  };
}
function accountPanel() {
  if(!loaded){profileForm(false);return}
  const local=LocalProfiles.active;
  modal("내 계정",`<p class="muted">${local?"기기별 암호화 프로필":"동기화 계정"}</p>
    <p style="overflow-wrap:anywhere;margin:9px 0 18px">${esc($("#account").textContent)}</p>
    ${local?'<div class="actions"><button class="secondary" id="exportProfile">암호화 파일 내보내기</button><button class="secondary" id="lockProfile">잠그고 계정 전환</button></div>':
    '<a class="secondary" href="/signout-with-chatgpt?return_to=%2F" target="_top">로그아웃</a>'}
    ${!local?'<div class="actions"><button class="secondary" id="deviceProfile">기기별 프로필 사용</button></div>':""}`);
  if(local){
    $("#exportProfile").onclick=async()=>{if(dirty||saving){toast("저장이 끝난 후 내보내세요.");return}await LocalProfiles.exportFile()};
    $("#lockProfile").onclick=()=>{if(dirty||saving){toast("저장 상태를 확인하세요.");return}LocalProfiles.lock();location.reload()};
  }else $("#deviceProfile").onclick=()=>{if(dirty||saving){toast("저장 상태를 확인하세요.");return}profileForm(false)};
}
function spaceFromUrl(value) {
  try{
    const u=new URL(value);
    if(u.origin!==location.origin||u.pathname!==location.pathname||!u.hash.startsWith("#space="))return null;
    return space(decodeURIComponent(u.hash.slice(7)))||null;
  }catch{return null}
}
function openLinkedSpace() {
  const s=spaceFromUrl(location.href);
  if(s){navigate("spaces",s.id);history.replaceState(null,"",location.pathname+location.search)}
}
function qrPrintForm(sid) {
  const s=space(sid);if(!s)return;
  const url=new URL(location.pathname,location.origin);url.hash="space="+encodeURIComponent(sid);
  let svg;
  try{const qr=qrcode(0,"M");qr.addData(url.href);qr.make();svg=qr.createSvgTag({cellSize:4,margin:16,scalable:true})}
  catch{toast("QR을 만들지 못했어요.");return}
  modal("전용 QR 만들기·인쇄",`<p class="muted">${esc(placePath(sid))}</p>
    <div class="qr-preview">${svg}</div>
    <div class="layout-controls"><label>QR 크기 (mm)<input id="qrSize" type="number" min="15" max="100" value="30"></label>
    <label>장수<input id="qrCopies" type="number" min="1" max="50" value="1"></label></div>
    <p class="muted">크기에는 흰 여백이 포함됩니다. 인쇄 설정에서 배율 100%를 선택하세요. 작은 QR은 먼저 시험 인쇄하세요.</p>
    <div class="actions"><button class="primary" id="printQr">종이에 인쇄</button><button class="secondary" id="downloadQr">SVG 저장</button></div>
    <p class="muted">QR을 열려면 해당 공간이 있는 계정 또는 기기 프로필에 로그인해야 합니다.</p>`);
  $("#printQr").onclick=()=>{
    const mm=Number($("#qrSize").value),count=Number($("#qrCopies").value);
    if(!Number.isInteger(mm)||mm<15||mm>100||!Number.isInteger(count)||count<1||count>50){toast("크기와 장수를 확인하세요.");return}
    const sheet=document.createElement("div");sheet.id="qrPrintSheet";
    sheet.style.setProperty("--qr-mm",mm+"mm");
    sheet.innerHTML=Array.from({length:count},()=>'<div class="qr-label">'+svg+'<span>'+esc(s.name)+'</span></div>').join("");
    document.body.append(sheet);
    try{window.print()}finally{sheet.remove()}
  };
  $("#downloadQr").onclick=()=>{
    const u=URL.createObjectURL(new Blob([svg],{type:"image/svg+xml"})),a=document.createElement("a");
    a.href=u;a.download="room-qr.svg";a.click();setTimeout(()=>URL.revokeObjectURL(u),1000);
  };
}
