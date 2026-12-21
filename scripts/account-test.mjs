import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { createServer } from 'node:net';
import { once } from 'node:events';

const probe=createServer();
probe.listen(0,'127.0.0.1');
await once(probe,'listening');
const port=probe.address().port;
await new Promise(resolve=>probe.close(resolve));
const origin='http://127.0.0.1:'+port;
const server=spawn(process.execPath,['server/local.mjs'],{
  env:{...process.env,PORT:String(port),HOST:'127.0.0.1',PUBLIC_URL:origin,INVENTORY_TEST_MEMORY:'1'},
  stdio:['ignore','pipe','pipe']
});
try {
  await Promise.race([
    once(server.stdout,'data'),
    once(server,'exit').then(()=>{throw Error('Server failed to start')}),
    new Promise((_,reject)=>setTimeout(()=>reject(Error('Startup timeout')),10000).unref())
  ]);
  const request=(path,options={})=>fetch(origin+path,{redirect:'manual',...options});
  const password=randomBytes(24).toString('hex');
  const suffix=randomBytes(8).toString('hex');
  async function auth(route,email){
    const r=await request(route,{method:'POST',headers:{origin,'content-type':'application/x-www-form-urlencoded'},
      body:new URLSearchParams({email,password})});
    assert.equal(r.status,303);
    return r.headers.get('set-cookie').split(';')[0];
  }
  const a=await auth('/register','a-'+suffix+'@example.test');
  const b=await auth('/register','b-'+suffix+'@example.test');
  const state=async cookie=>(await request('/api/state',{headers:{cookie}})).json();
  const data={spaces:[{id:'room-a',name:'침실',kind:'room',parentId:null}],items:[]};
  const put=(cookie,revision,requestOrigin=origin)=>request('/api/state',{
    method:'PUT',headers:{cookie,origin:requestOrigin,'content-type':'application/json'},
    body:JSON.stringify({revision,data})
  });
  assert.equal((await request('/api/state')).status,401);
  assert.equal((await put(a,0,'https://example.test')).status,403);
  assert.equal((await put(a,0)).status,200);
  assert.equal((await put(a,0)).status,409);
  assert.deepEqual((await state(a)).data,data);
  assert.deepEqual((await state(b)).data,{spaces:[],items:[]});
  const logout=await request('/signout-with-chatgpt',{method:'POST',headers:{cookie:a,origin}});
  assert.equal(logout.status,303);
  assert.equal((await request('/api/state',{headers:{cookie:a}})).status,401);
  const again=await auth('/login','a-'+suffix+'@example.test');
  assert.deepEqual((await state(again)).data,data);
  for(const path of ['/map-inventory.js','/multi-photo.js','/vision-worker.js','/about'])
    assert.equal((await request(path)).status,200,path);
  console.log('PASS: registration, isolation, save, conflict, logout, relogin and assets (local SQLite memory)');
} finally {
  server.kill();
}
