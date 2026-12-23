import { createHmac } from "node:crypto";
const reply=(status,body)=>new Response(JSON.stringify(body),{status,headers:{"Content-Type":"application/json","Cache-Control":"no-store"}});
export default async function(req,context){
  if(req.method!=="POST")return reply(405,{message:"Método no permitido."});
  const url=process.env.SUPABASE_URL?.replace(/\/$/,"");
  const secret=process.env.SUPABASE_SECRET_KEY;
  if(!url||!secret||!/^https:\/\/[a-z0-9-]+\.supabase\.co$/i.test(url)||!secret.startsWith("sb_secret_"))
    return reply(503,{message:"La tienda todavía no tiene configurado el registro de pedidos."});
  if(req.headers.get("origin")!==new URL(req.url).origin)return reply(403,{message:"Origen no permitido."});
  if(!req.headers.get("content-type")?.includes("application/json"))return reply(415,{message:"Formato no permitido."});
  try{
    const raw=await req.text(); if(raw.length>16000)return reply(413,{message:"Pedido demasiado grande."});
    const d=JSON.parse(raw);
    const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    if(!uuid.test(d.idempotencia)||!Array.isArray(d.items)||d.items.length<1||d.items.length>40||
      !d.items.every(x=>x&&uuid.test(x.variante_id)&&Number.isSafeInteger(x.cantidad)&&x.cantidad>=1&&x.cantidad<=20&&Number.isSafeInteger(x.precio)&&x.precio>0)||
      !d.cliente||d.cliente.autorizacion!==true)return reply(400,{message:"Revisa los datos del pedido."});
    const origen=createHmac("sha256",secret).update(context.ip||"sin-ip").digest("hex");
    const r=await fetch(url+"/rest/v1/rpc/registrar_pedido_sublivo",{
      method:"POST",headers:{apikey:secret,"Content-Type":"application/json"},
      body:JSON.stringify({p_idempotencia:d.idempotencia,p_cliente:d.cliente,p_items:d.items,p_origen:origen}),
      signal:AbortSignal.timeout(12000)
    });
    const result=await r.json();
    if(!r.ok)return reply(result.code==="22023"?400:502,{message:result.code==="22023"?result.message:"No se pudo registrar el pedido. Intenta de nuevo."});
    return reply(200,result);
  }catch{return reply(503,{message:"No se pudo registrar el pedido. Intenta de nuevo."});}
}
