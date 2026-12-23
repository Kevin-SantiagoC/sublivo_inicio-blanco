(() => {
  const c=window.SUBLIVO_CONFIG||{};
  const url=String(c.url||"").replace(/\/$/,"");
  const key=String(c.publishableKey||"").trim();
  const ready=/^https:\/\/[a-z0-9-]+\.supabase\.co$/i.test(url)&&key.startsWith("sb_publishable_");
  let session=null;
  const decode=async r=>{
    const raw=await r.text(); let data;
    try{data=raw?JSON.parse(raw):null;}catch{data=null;}
    if(!r.ok) throw new Error(data?.message||data?.msg||data?.error_description||"No se pudo completar la solicitud ("+r.status+").");
    return data;
  };
  const request=async(path,{method="GET",body,headers={},auth=false}={})=>{
    if(!ready)throw Error("Configura la URL y clave pública de Supabase.");
    const h={apikey:key,...headers};
    if(auth){if(!session?.access_token)throw Error("Inicia sesión nuevamente.");h.Authorization="Bearer "+session.access_token;}
    if(body!==undefined&&!(body instanceof Blob)) {h["Content-Type"]="application/json";body=JSON.stringify(body);}
    return decode(await fetch(url+path,{method,headers:h,body,cache:"no-store"}));
  };
  const table=(name,query="",opts={})=>request("/rest/v1/"+name+(query?"?"+query:""),opts);
  const rpc=(name,body,auth=true)=>request("/rest/v1/rpc/"+name,{method:"POST",body,auth});
  // Sesión en memoria: recargar el panel requiere volver a iniciar sesión.
  const login=async(email,password)=>{
    session=await request("/auth/v1/token?grant_type=password",{method:"POST",body:{email,password}});
    try{
      const p=await table("administradores","select=nombre,activo&id=eq."+encodeURIComponent(session.user.id),{auth:true});
      if(!p?.[0]?.activo)throw Error("Este usuario no tiene permisos de administrador.");
      return p[0];
    }catch(e){session=null;throw e;}
  };
  const logout=async()=>{try{if(session)await request("/auth/v1/logout",{method:"POST",auth:true});}finally{session=null;}};
  const upload=async file=>{
    const ext={"image/jpeg":"jpg","image/png":"png","image/webp":"webp"}[file.type];
    if(!ext||file.size>2097152)throw Error("Usa JPG, PNG o WebP de máximo 2 MB.");
    const path=crypto.randomUUID()+"."+ext;
    await request("/storage/v1/object/productos/"+path,{method:"POST",body:file,headers:{"Content-Type":file.type,"x-upsert":"false"},auth:true});
    return url+"/storage/v1/object/public/productos/"+path;
  };
  const all=async(name,params,auth=false)=>{
    const result=[];
    for(let n=0;n<100;n++){
      const rows=await table(name,params+"&limit=500&offset="+(500*n),{auth});
      result.push(...rows); if(rows.length<500)return result;
    }
    throw Error("Demasiados registros. Reduce el intervalo de consulta.");
  };
  window.SublivoDB={ready,table,rpc,login,logout,upload,all,url};
})();
