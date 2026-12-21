import http from "node:http";
import { DatabaseSync } from "node:sqlite";
import { readFileSync, mkdirSync } from "node:fs";
import { resolve } from "node:path";
import { randomBytes, randomUUID, createHash, scrypt, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";
import worker from "../dist/server/index.js";

const derive=promisify(scrypt);
const publicUrl=new URL(process.env.PUBLIC_URL || "http://localhost:8080");
const port=Number(process.env.PORT || 8080), host=process.env.HOST || "127.0.0.1";
const directory=resolve(process.env.DATA_DIR || "./data");
const memory=process.env.INVENTORY_TEST_MEMORY==="1";
if(!memory)mkdirSync(directory,{recursive:true});
const db=new DatabaseSync(memory?":memory:":resolve(directory,"inventory.sqlite"));
db.exec(readFileSync(new URL("../drizzle/0000_inventory.sql",import.meta.url),"utf8"));
db.exec(`
  PRAGMA journal_mode=WAL;
  CREATE TABLE IF NOT EXISTS users (id TEXT PRIMARY KEY, email TEXT UNIQUE NOT NULL, salt TEXT NOT NULL, hash TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS sessions (hash TEXT PRIMARY KEY, user_id TEXT NOT NULL, expires INTEGER NOT NULL);
  CREATE TABLE IF NOT EXISTS photos (key TEXT PRIMARY KEY, type TEXT NOT NULL, body BLOB NOT NULL);
`);
const DB={prepare(sql){return {bind(...args){return {
  async first(){return db.prepare(sql).get(...args)||null},
  async run(){const r=db.prepare(sql).run(...args);return {meta:{changes:Number(r.changes)}}}
}}}}};
const BUCKET={
  async put(key,body,options){db.prepare("INSERT OR REPLACE INTO photos VALUES (?, ?, ?)").run(key,options.httpMetadata.contentType,new Uint8Array(body))},
  async get(key){const r=db.prepare("SELECT type, body FROM photos WHERE key = ?").get(key);return r?{body:r.body,httpMetadata:{contentType:r.type}}:null}
};
const digest=s=>createHash("sha256").update(s).digest("hex");
const escape=s=>String(s).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const cookie=token=>`room_session=${token}; HttpOnly; SameSite=Lax; Path=/; Max-Age=2592000${publicUrl.protocol==="https:"?"; Secure":""}`;
function session(req){
  const token=(req.headers.cookie||"").split(";").map(s=>s.trim()).find(s=>s.startsWith("room_session="))?.slice(13);
  if(!token)return null;
  return db.prepare("SELECT users.id, users.email FROM sessions JOIN users ON users.id=sessions.user_id WHERE sessions.hash=? AND sessions.expires>?").get(digest(token),Date.now())||null;
}
function redirect(res,path,extra={}){res.writeHead(303,{location:path,"cache-control":"no-store",...extra});res.end()}
function form(res,register=false,message=""){
  res.writeHead(200,{"content-type":"text/html; charset=utf-8","cache-control":"no-store","x-content-type-options":"nosniff"});
  res.end(`<!doctype html><html lang="ko"><meta name="viewport" content="width=device-width,initial-scale=1"><title>방 정리 지도 로그인</title>
  <style>body{font:16px system-ui;background:#f5f6f2;color:#23352e;margin:0;padding:24px}main{max-width:380px;margin:9vh auto;background:white;padding:25px;border-radius:18px}label{display:grid;gap:6px;margin:15px 0}input,button{font:inherit;padding:12px;border:1px solid #cbd8cb;border-radius:9px}button{background:#246449;color:white;width:100%}a{color:#246449}p{line-height:1.5}</style>
  <main><h1>${register?"계정 만들기":"로그인"}</h1><p>방 정리 지도</p>${message?`<p role="alert">${escape(message)}</p>`:""}
  <form method="post" action="${register?"/register":"/login"}"><label>이메일<input type="email" name="email" required maxlength="254" autocomplete="email"></label>
  <label>비밀번호<input type="password" name="password" required minlength="10" maxlength="128" autocomplete="${register?"new-password":"current-password"}"></label>
  <button>${register?"계정 만들기":"로그인"}</button></form><p><a href="${register?"/login":"/register"}">${register?"로그인으로 돌아가기":"새 계정 만들기"}</a></p></main></html>`);
}
const attempts=new Map();
async function readBody(req,max=5000000){
  const chunks=[];let size=0;
  for await(const chunk of req){size+=chunk.length;if(size>max)throw Error("body too large");chunks.push(chunk)}
  return Buffer.concat(chunks);
}
http.createServer(async(req,res)=>{
  try{
    const url=new URL(req.url,publicUrl.origin),path=url.pathname;
    if(req.method==="POST" && req.headers.origin!==publicUrl.origin){res.writeHead(403);res.end();return}
    if(path==="/signin-with-chatgpt"){redirect(res,"/login");return}
    if(path==="/login"||path==="/register"){
      if(req.method==="GET"){form(res,path==="/register");return}
      if(req.method!=="POST"){res.writeHead(405);res.end();return}
      const ip=req.socket.remoteAddress,now=Date.now(),a=attempts.get(ip);
      if(a&&a.until>now&&a.count>=12){res.writeHead(429);res.end("잠시 후 다시 시도하세요.");return}
      attempts.set(ip,a&&a.until>now?{count:a.count+1,until:a.until}:{count:1,until:now+600000});
      if(attempts.size>10000)for(const [k,v] of attempts)if(v.until<now)attempts.delete(k);
      const fields=new URLSearchParams((await readBody(req,8192)).toString()),email=(fields.get("email")||"").trim().toLowerCase(),password=fields.get("password")||"";
      if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)||email.length>254||password.length<10||password.length>128){form(res,path==="/register","이메일과 10자 이상의 비밀번호를 입력하세요.");return}
      let user=db.prepare("SELECT * FROM users WHERE email=?").get(email);
      if(path==="/register"){
        if(user){form(res,true,"이미 등록된 이메일입니다.");return}
        const salt=randomBytes(16).toString("hex"),hash=(await derive(password,salt,64)).toString("hex");
        user={id:randomUUID(),email};
        db.prepare("INSERT INTO users VALUES (?, ?, ?, ?)").run(user.id,email,salt,hash);
      }else{
        const hash=await derive(password,user?.salt||"00000000000000000000000000000000",64);
        if(!user||!timingSafeEqual(hash,Buffer.from(user.hash,"hex"))){form(res,false,"이메일 또는 비밀번호가 올바르지 않습니다.");return}
      }
      const token=randomBytes(32).toString("hex");
      db.prepare("INSERT INTO sessions VALUES (?, ?, ?)").run(digest(token),user.id,now+2592000000);
      attempts.delete(ip);redirect(res,"/",{"set-cookie":cookie(token)});return;
    }
    if(path==="/signout-with-chatgpt"){
      if(req.method==="GET"){
        res.writeHead(200,{"content-type":"text/html; charset=utf-8","cache-control":"no-store"});
        res.end('<!doctype html><html lang="ko"><meta name="viewport" content="width=device-width,initial-scale=1"><form method="post"><p>로그아웃할까요?</p><button>로그아웃</button></form><a href="/">돌아가기</a>');return;
      }
      if(req.method!=="POST"){res.writeHead(405);res.end();return}
      const token=(req.headers.cookie||"").split(";").map(s=>s.trim()).find(s=>s.startsWith("room_session="))?.slice(13);
      if(token)db.prepare("DELETE FROM sessions WHERE hash=?").run(digest(token));
      redirect(res,"/login",{"set-cookie":"room_session=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0"});return;
    }
    if (["GET","HEAD"].includes(req.method) && ["/","/about","/about.css","/about.js","/app.css","/app.js","/jsQR.js","/qrcode.js","/local-profiles.js","/map-inventory.js","/multi-photo.js","/vision-worker.js"].includes(path)) {
      const response=await worker.fetch(new Request(url),{DB,BUCKET});
      res.writeHead(response.status,Object.fromEntries(response.headers));res.end(Buffer.from(await response.arrayBuffer()));return;
    }
    const user=session(req);
    if(!user && path.startsWith("/api/")){res.writeHead(401,{"content-type":"application/json"});res.end(JSON.stringify({error:"로그인이 필요합니다."}));return}
    if(!user){redirect(res,"/login");return}
    const headers=new Headers();
    for(const [k,v] of Object.entries(req.headers))if(typeof v==="string"&&!k.startsWith("oai-authenticated-"))headers.set(k,v);
    headers.set("oai-authenticated-user-id",user.id);headers.set("oai-authenticated-user-email",user.email);
    const body=["GET","HEAD"].includes(req.method)?undefined:await readBody(req);
    const request=new Request(url,{method:req.method,headers,...(body?{body}:{})});
    const response=await worker.fetch(request,{DB,BUCKET});
    res.writeHead(response.status,Object.fromEntries(response.headers));res.end(Buffer.from(await response.arrayBuffer()));
  }catch{if(!res.headersSent)res.writeHead(500);res.end("요청을 처리하지 못했습니다.")}
}).listen(port,host,()=>console.log(`방 정리 지도 · ${publicUrl.origin} (listen ${host}:${port})`));
