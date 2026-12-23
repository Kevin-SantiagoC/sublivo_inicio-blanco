(() => {
 const db=window.SublivoDB;
 const textColor=s=>/^#[a-f0-9]{6}$/i.test(s||"")?s:undefined;
 const safeImage=s=>{
   if(!s)return "";
   if(/^img\/[\w\u00c0-\u024f .()/-]+$/u.test(s)&&!s.includes(".."))return s;
   try{const u=new URL(s);if(u.protocol==="https:"&&u.origin===db.url&&u.pathname.startsWith("/storage/v1/object/public/productos/"))return u.href;}catch{}
   return "";
 };
 const legacy=window.PRODUCTS||[];
 const legacyDec=window.DECANTS||[];
 const safeKey=(s,id)=>typeof s==="string"&&/^[\w .'-]+$/.test(s)?s:id;
 window.cargarCatalogoSublivo=async()=>{
   if(!db?.ready)return {preview:true};
   // Solamente datos autorizados por RLS; no volver a mostrar el listado antiguo si falla.
   const products=await db.all("productos","select=*,variantes(*)&order=orden.asc,id.asc");
   const replicas=[],decants=[];
   for(const p of products){
     const base={i:safeKey(p.clave_catalogo,p.id),n:p.nombre,b:p.marca,g:p.genero,img:safeImage(p.imagen_url),o:p.precio_original,x:p.descripcion,favorito:p.favorito};
     const vals=p.variantes||[];
     const full=vals.find(v=>v.presentacion==="Completo");
     const ok=v=>!!v&&v.disponible&&Number(v.precio)>0&&(v.mililitros!=null?(p.stock_ml==null||p.stock_ml>=v.mililitros):(p.stock_completo==null||p.stock_completo>0));
     if(p.categoria==="replica"){
       if(full)replicas.push({...base,p:Number(full.precio),disponible:ok(full),variante_id:full.id});
     }else{
       const precios={},variants={};
       for(const ml of [5,10,15]){
         const v=vals.find(v=>v.mililitros===ml);
         if(v){precios[ml]=ok(v)?Number(v.precio):"agotado";variants[ml]=v.id;}
       }
       if(Object.keys(precios).length||full)decants.push({
         ...base,id:base.i,precios,variants,color:textColor(p.color_liquido),tapa:textColor(p.color_tapa),
         fotoAjustada:p.foto_ajustada,completo:full?{p:Number(full.precio),disponible:ok(full),variante_id:full.id}:null
       });
     }
   }
   window.PRODUCTS=replicas;window.DECANTS=decants;
   return {preview:false};
 };
 window.fotoSeguraSublivo=safeImage;
})();
