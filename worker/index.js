const assets = /*ASSETS*/null;
const json = (data, status=200) => new Response(JSON.stringify(data), {
  status, headers: {"content-type":"application/json; charset=utf-8", "cache-control":"no-store", "x-content-type-options":"nosniff"}
});
const initial = () => ({spaces:[], items:[]});
function validState(d) {
  return d && Array.isArray(d.spaces) && Array.isArray(d.items) &&
    d.spaces.length <= 1500 && d.items.length <= 10000 &&
    d.spaces.every(s => s && typeof s.id === "string" && typeof s.name === "string" && s.name.length <= 160 && ["room","cabinet","drawer","box"].includes(s.kind)) &&
    d.items.every(i => i && typeof i.id === "string" && typeof i.name === "string" && i.name.length <= 160 && typeof i.spaceId === "string");
}
export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const publicAsset = assets[url.pathname];
    if (publicAsset && (request.method === "GET" || request.method === "HEAD"))
      return new Response(request.method === "HEAD" ? null : publicAsset[1], {
        headers:{"content-type":publicAsset[0],"cache-control":"no-cache","x-content-type-options":"nosniff","referrer-policy":"same-origin"}
      });
    const user = request.headers.get("oai-authenticated-user-id");
    const email = request.headers.get("oai-authenticated-user-email");
    if (!user || !email) {
      if (url.pathname === "/") return Response.redirect(new URL("/signin-with-chatgpt?return_to=%2F", url), 302);
      return json({error:"로그인이 필요합니다."}, 401);
    }
    if (request.method !== "GET" && request.method !== "HEAD" && request.headers.get("origin") !== url.origin)
      return json({error:"요청 출처를 확인할 수 없습니다."}, 403);
    try {
      if (url.pathname === "/api/state" && request.method === "GET") {
        const row = await env.DB.prepare("SELECT revision, data FROM inventories WHERE user_id = ?").bind(user).first();
        return json({user:email, revision:row?.revision ?? 0, data:row ? JSON.parse(row.data) : initial()});
      }
      if (url.pathname === "/api/state" && request.method === "PUT") {
        const body = await request.text();
        if (body.length > 4000000) return json({error:"저장할 데이터가 너무 큽니다."}, 413);
        let payload;
        try { payload = JSON.parse(body); } catch { return json({error:"잘못된 데이터입니다."}, 400); }
        if (!validState(payload.data) || !Number.isSafeInteger(payload.revision) || payload.revision < 0)
          return json({error:"잘못된 데이터입니다."}, 400);
        const data = JSON.stringify(payload.data), now = new Date().toISOString(), rev = payload.revision;
        const result = rev === 0
          ? await env.DB.prepare("INSERT OR IGNORE INTO inventories (user_id, revision, data, updated_at) VALUES (?, 1, ?, ?)").bind(user, data, now).run()
          : await env.DB.prepare("UPDATE inventories SET revision = revision + 1, data = ?, updated_at = ? WHERE user_id = ? AND revision = ?").bind(data, now, user, rev).run();
        if (!result.meta.changes) return json({error:"다른 기기에서 변경되었습니다. 새로고침 후 다시 시도하세요."}, 409);
        return json({revision:rev+1});
      }
      if (url.pathname === "/api/photo" && request.method === "POST") {
        const type = request.headers.get("content-type")?.split(";")[0];
        if (!["image/jpeg","image/png","image/webp"].includes(type)) return json({error:"지원하지 않는 사진 형식입니다."}, 400);
        const bytes = await request.arrayBuffer();
        if (bytes.byteLength > 2500000) return json({error:"사진이 너무 큽니다."}, 413);
        const id = crypto.randomUUID();
        await env.BUCKET.put("photos/"+encodeURIComponent(user)+"/"+id, bytes, {httpMetadata:{contentType:type}});
        return json({id});
      }
      if (url.pathname.startsWith("/api/photo/") && request.method === "GET") {
        const id = url.pathname.slice(11);
        if (!/^[a-f0-9-]{36}$/.test(id)) return json({error:"사진 없음"}, 404);
        const obj = await env.BUCKET.get("photos/"+encodeURIComponent(user)+"/"+id);
        if (!obj) return json({error:"사진 없음"}, 404);
        return new Response(obj.body, {headers:{"content-type":obj.httpMetadata?.contentType || "image/jpeg","cache-control":"private, max-age=3600","x-content-type-options":"nosniff"}});
      }
      const asset = assets[url.pathname];
      if (asset && (request.method === "GET" || request.method === "HEAD")) return new Response(request.method === "HEAD" ? null : asset[1], {
        headers:{"content-type":asset[0],"cache-control":"no-cache","x-content-type-options":"nosniff","referrer-policy":"same-origin"}
      });
      return json({error:"찾을 수 없습니다."}, 404);
    } catch {
      return json({error:"저장 서비스에 연결할 수 없습니다. 잠시 후 다시 시도하세요."}, 503);
    }
  }
};
