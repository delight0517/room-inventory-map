// Device profiles are encrypted with a password-derived key. Keys live only
// in memory while the profile is unlocked.
const LocalProfiles = (() => {
  const enc=new TextEncoder(), dec=new TextDecoder();
  let current=null, key=null, dbPromise;
  const b64=bytes=>{
    let s='';for(let i=0;i<bytes.length;i+=8192)s+=String.fromCharCode(...bytes.subarray(i,i+8192));
    return btoa(s);
  };
  const bytes=s=>Uint8Array.from(atob(s),c=>c.charCodeAt(0));
  function db() {
    if(!dbPromise)dbPromise=new Promise((resolve,reject)=>{
      const r=indexedDB.open('room-inventory-profiles',1);
      r.onupgradeneeded=()=>r.result.createObjectStore('profiles',{keyPath:'id'});
      r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);
    });
    return dbPromise;
  }
  async function transaction(mode,action) {
    const d=await db();
    return new Promise((resolve,reject)=>{
      const tx=d.transaction('profiles',mode),r=action(tx.objectStore('profiles'));
      tx.oncomplete=()=>resolve(r.result);tx.onerror=()=>reject(tx.error);tx.onabort=()=>reject(tx.error||Error('저장 실패'));
    });
  }
  async function derive(password,salt) {
    const material=await crypto.subtle.importKey('raw',enc.encode(password),'PBKDF2',false,['deriveKey']);
    return crypto.subtle.deriveKey({name:'PBKDF2',salt:bytes(salt),iterations:250000,hash:'SHA-256'},material,{name:'AES-GCM',length:256},false,['encrypt','decrypt']);
  }
  async function encrypt(k,data) {
    const iv=crypto.getRandomValues(new Uint8Array(12));
    const cipher=await crypto.subtle.encrypt({name:'AES-GCM',iv},k,enc.encode(JSON.stringify(data)));
    return {iv:b64(iv),cipher:b64(new Uint8Array(cipher))};
  }
  async function decrypt(k,record) {
    const plain=await crypto.subtle.decrypt({name:'AES-GCM',iv:bytes(record.iv)},k,bytes(record.cipher));
    return JSON.parse(dec.decode(plain));
  }
  return {
    get active(){return !!current},
    get name(){return current?.name||''},
    list:()=>transaction('readonly',s=>s.getAll()),
    async create(name,password) {
      if(!crypto.subtle)throw Error('HTTPS 연결이 필요합니다.');
      if(!name)throw Error('프로필 이름을 입력하세요.');
      if(password.length<8)throw Error('암호는 8자 이상이어야 합니다.');
      const salt=b64(crypto.getRandomValues(new Uint8Array(16))),k=await derive(password,salt);
      const initial={spaces:[],items:[],photos:{}};
      const record={id:crypto.randomUUID(),name,salt,version:1,...await encrypt(k,initial)};
      await transaction('readwrite',s=>s.add(record));current=record;key=k;return initial;
    },
    async unlock(id,password) {
      const record=await transaction('readonly',s=>s.get(id));
      if(!record)throw Error('프로필을 찾을 수 없어요.');
      try {
        const k=await derive(password,record.salt),data=await decrypt(k,record);
        current=record;key=k;return data;
      } catch {throw Error('암호가 틀렸거나 파일을 읽을 수 없어요.')}
    },
    async save(data) {
      if(!current||!key)throw Error('프로필 잠금이 필요합니다.');
      const record={...current,...await encrypt(key,data)};
      await transaction('readwrite',s=>s.put(record));current=record;
    },
    lock(){current=null;key=null},
    async exportFile() {
      if(!current)return;
      const url=URL.createObjectURL(new Blob([JSON.stringify(current)],{type:'application/json'}));
      const a=document.createElement('a');a.href=url;a.download='room-profile.json';a.click();
      setTimeout(()=>URL.revokeObjectURL(url),1000);
    },
    async importFile(file) {
      if(file.size>30000000)throw Error('파일이 너무 큽니다.');
      const r=JSON.parse(await file.text());
      if(r.version!==1||typeof r.id!=='string'||typeof r.name!=='string'||typeof r.salt!=='string'||typeof r.iv!=='string'||typeof r.cipher!=='string')throw Error('올바른 프로필 파일이 아닙니다.');
      if(await transaction('readonly',s=>s.get(r.id)))throw Error('같은 프로필이 이미 있습니다.');
      await transaction('readwrite',s=>s.add(r));
    }
  };
})();
