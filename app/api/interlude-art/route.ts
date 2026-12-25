import { currentSession, requireAdmin } from "@/lib/server/access";
import { supabaseAdmin } from "@/lib/server/supabaseAdmin";

const folder = "interlude-art";
export async function GET() {
  if (!await currentSession()) return new Response(null, {status:401});
  const bucket = supabaseAdmin().storage.from("music");
  const {data,error} = await bucket.list(folder,{limit:1000});
  if (error) return new Response(null,{status:503});
  const covers: Record<string,string> = {};
  for (const file of data) {
    if (!/^[\w-]+\.jpg$/.test(file.name)) continue;
    covers[file.name.slice(0,-4)] = bucket.getPublicUrl(folder+"/"+file.name).data.publicUrl+"?v="+encodeURIComponent(file.updated_at ?? "");
  }
  return Response.json(covers, {headers:{"Cache-Control":"no-store"}});
}

async function change(request:Request) {
  if (!await requireAdmin()) return new Response(null,{status:403});
  const id = new URL(request.url).searchParams.get("id") || "";
  if (!/^[a-zA-Z0-9_-]{1,80}$/.test(id)) return new Response(null,{status:400});
  const db = supabaseAdmin();
  const {data} = await db.from("tracks").select("id").eq("id",id).maybeSingle();
  if (!data) return new Response(null,{status:404});
  const bucket = db.storage.from("music");
  const path = folder+"/"+id+".jpg";
  if (request.method === "DELETE") {
    const {error} = await bucket.remove([path]);
    return new Response(null,{status:error?503:204});
  }
  const bytes = new Uint8Array(await request.arrayBuffer());
  if (request.headers.get("content-type") !== "image/jpeg" || bytes.length > 500000 ||
    bytes[0]!==255 || bytes[1]!==216 || bytes[2]!==255 || bytes.at(-2)!==255 || bytes.at(-1)!==217)
    return new Response(null,{status:400});
  const {error} = await bucket.upload(path,bytes,{upsert:true,contentType:"image/jpeg",cacheControl:"0"});
  return new Response(null,{status:error?503:204});
}
export {change as POST, change as DELETE};
