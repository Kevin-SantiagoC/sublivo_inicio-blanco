(() => {
"use strict";
const db=window.SublivoDB,$=s=>document.querySelector(s);
const esc=v=>String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"})[c]);
const money=n=>new Intl.NumberFormat("es-CO",{style:"currency",currency:"COP",maximumFractionDigits:0}).format(Number(n)||0);
const dt=v=>v?new Date(v).toLocaleString("es-CO",{dateStyle:"short",timeStyle:"short",timeZone:"America/Bogota"}):"—";
const day=()=>new Date().toLocaleDateString("es-CO",{dateStyle:"long",timeZone:"America/Bogota"});
let products=[],orders=[],tab="resumen",query="",filter="todos",period=30,loading=false;
let modalBusy=false;
const status=p=>p.cancelado?["Cancelado","cancel"]:p.estado_entrega==="entregado"?(p.estado_pago==="pagado"?["Completado","done"]:["Entregado, por cobrar","due"]):p.estado_pago==="pagado"?["Por entregar","delivery"]:["En revisión","review"];
const badge=p=>{const [t,c]=status(p);return `<span class="badge ${c}">${t}</span>`};
const name=p=>[p.nombre,p.apellidos].filter(Boolean).join(" ");
const msg=(text,error=false)=>{$("#notice").textContent=text;$("#notice").className=error?"error":"";$("#notice").hidden=!text;};
const problem=e=>msg("Error: "+e.message,true);
const profile=async p=>{
 $("#login").hidden=true;$("#app").hidden=false;$("#account-name").textContent=p.nombre;$("#today").textContent=day();
 await refresh();
};
if(!db.ready)$("#login-error").textContent="Falta completar la clave pública en config-supabase.js.";
$("#login-form").onsubmit=async e=>{
 e.preventDefault();const f=e.currentTarget,b=f.querySelector("button");
 $("#login-error").textContent="";b.disabled=true;try{await profile(await db.login(f.email.value.trim(),f.password.value));f.reset();}catch(e){$("#login-error").textContent=e.message;}finally{b.disabled=false;}
};
async function logout(){try{await db.logout();}catch{} products=[];orders=[];$("#app").hidden=true;$("#login").hidden=false;$("#login-form").reset();if($("#modal").open)$("#modal").close();}
$("#logout").onclick=$("#logout-mobile").onclick=logout;
$("#refresh").onclick=refresh;
async function refresh(){
 if(loading)return;loading=true;$("#refresh").disabled=true;
 try{
  [products,orders]=await Promise.all([
   db.all("productos","select=*,variantes(*)&order=orden.asc,id.asc",true),
   db.all("pedidos","select=*,detalle_pedido(*)&order=creado_en.desc,id.desc",true)
  ]);
  $("#order-count").textContent=orders.filter(p=>!p.cancelado&&(p.estado_pago!=="pagado"||p.estado_entrega!=="entregado")).length;
  render();
 }catch(e){problem(e);}finally{loading=false;$("#refresh").disabled=false;}
}
function nav(t){tab=t;query="";filter="todos";render();}
$("#nav").onclick=e=>{const b=e.target.closest("[data-tab]");if(b)nav(b.dataset.tab);};
const metric=(l,n,s="")=>`<div class="metric"><span>${esc(l)}</span><strong>${esc(n)}</strong>${s?`<span class="sub">${esc(s)}</span>`:""}</div>`;
const orderRows=list=>list.length?`<div class="panel desktop-orders table-scroll"><table><thead><tr><th>Pedido</th><th>Cliente / ciudad</th><th>Estado</th><th>Total</th><th></th></tr></thead><tbody>${list.map(p=>`<tr><td><strong class="code">${esc(p.codigo)}</strong><br><span class="muted">${dt(p.creado_en)}</span></td><td>${esc(name(p))}<br><span class="muted">${esc(p.ciudad)}</span></td><td>${badge(p)}</td><td><strong>${money(p.total)}</strong>${!p.envio_confirmado?'<br><span class="muted">Envío pendiente</span>':""}</td><td><button class="secondary compact" data-order="${p.id}">Ver pedido</button></td></tr>`).join("")}</tbody></table></div><div class="order-list-mobile">${list.map(p=>`<article class="order-card"><div class="line"><strong class="code">${esc(p.codigo)}</strong><strong>${money(p.total)}</strong></div><div>${badge(p)}</div><div class="line"><span>${esc(name(p))}</span><span>${esc(p.ciudad)}</span></div><span class="muted">${dt(p.creado_en)}${!p.envio_confirmado?" · Envío pendiente":""}</span><button class="secondary compact" data-order="${p.id}">Ver pedido</button></article>`).join("")}</div>`:'<div class="empty">No hay pedidos para mostrar.</div>';
function summary(){
 const valid=orders.filter(p=>!p.cancelado),paid=valid.filter(p=>p.estado_pago==="pagado"),due=valid.filter(p=>p.estado_entrega==="entregado"&&p.estado_pago==="pendiente"),delivery=valid.filter(p=>p.estado_entrega==="pendiente"&&p.estado_pago==="pagado");
 return `<div class="metrics">${metric("Pagos confirmados",money(paid.reduce((s,p)=>s+Number(p.total),0)),paid.length+" pedidos")}${metric("Por entregar",delivery.length,"Pagos confirmados")}${metric("Entregados por cobrar",money(due.reduce((s,p)=>s+Number(p.total),0)),due.length+" pedidos")}${metric("Productos visibles",products.filter(p=>p.visible&&!p.eliminado).length,products.filter(p=>!p.eliminado).length+" en catálogo")}</div><div class="panel-head"><h2>Pedidos recientes</h2><button class="secondary compact" data-goto="pedidos">Ver todos</button></div>${orderRows(orders.slice(0,8))}`;
}
const orderFilters=[["todos","Todos"],["review","En revisión"],["delivery","Por entregar"],["due","Por cobrar"],["done","Completados"],["cancel","Cancelados"]];
const prodFilters=[["todos","Todos"],["visibles","Visibles"],["ocultos","Ocultos"],["favoritos","Destacados"],["replica","Réplicas"],["decant","Decants"],["hombre","Hombre"],["mujer","Mujer"]];
const filterButton=(f,t)=>`<button class="filter ${filter===f?"active":""}" data-filter="${f}">${esc(t)}</button>`;
function ordersList(){return `<div class="toolbar"><input id="search" type="search" placeholder="Número, nombre, celular o ciudad" value="${esc(query)}"></div><div class="filters">${orderFilters.map(([f,t])=>filterButton(f,t+(f==="todos"?"":(" · "+orders.filter(p=>status(p)[1]===f).length)))).join("")}</div><div id="filtered"></div>`;}
const image=p=>window.fotoSeguraSublivo(p.imagen_url)||"img/imagotipo.png";
const imagePath=p=>image(p).startsWith("img/")?"../"+image(p):image(p);
function productCard(p){
 const v=p.variantes||[];
 return `<article class="product"><div class="prod-main"><img src="${esc(imagePath(p))}" alt=""><div><span class="muted">${esc(p.codigo||"Sin código")} · ${esc(p.marca)} · ${esc(p.genero)}</span><h3>${esc(p.nombre)}</h3><span class="muted">${p.categoria==="decant"?"Decant":"Réplica"}</span></div></div><div class="prod-prices">${v.sort((a,b)=>(a.mililitros||999)-(b.mililitros||999)).map(x=>`<span class="presentation">${esc(x.presentacion)}<strong>${x.disponible?money(x.precio):"Agotado"}</strong></span>`).join("")}</div><div class="prod-status"><span>Stock: ${p.categoria==="decant"?(p.stock_ml===null?"sin medir":p.stock_ml+" ml")+" · ":""}${p.stock_completo===null?"unidades sin medir":p.stock_completo+" un."}</span><label class="toggle"><input type="checkbox" data-toggle="visible" data-product="${p.id}" ${p.visible?"checked":""}> Visible</label><label class="toggle"><input type="checkbox" data-toggle="favorito" data-product="${p.id}" ${p.favorito?"checked":""}> Destacado</label></div><div class="prod-actions"><button data-edit="${p.id}" class="secondary compact">Editar</button><button data-delete="${p.id}" class="danger compact">Eliminar</button></div></article>`;
}
function productList(){return `<div class="toolbar"><input id="search" type="search" placeholder="Nombre, marca o código" value="${esc(query)}"><button class="primary" id="new-product">+ Nuevo perfume</button></div><div class="filters">${prodFilters.map(([f,t])=>filterButton(f,t)).join("")}</div><div id="filtered"></div>`;}
function filtered(){
 const q=query.toLocaleLowerCase().trim(),root=$("#filtered");if(!root)return;
 if(tab==="pedidos"){root.innerHTML=orderRows(orders.filter(p=>(filter==="todos"||status(p)[1]===filter)&&[p.codigo,p.nombre,p.apellidos,p.celular,p.ciudad,p.correo].join(" ").toLowerCase().includes(q)));return;}
 const list=products.filter(p=>!p.eliminado&&[p.nombre,p.marca,p.codigo].join(" ").toLowerCase().includes(q)&&(filter==="todos"||(filter==="visibles"&&p.visible)||(filter==="ocultos"&&!p.visible)||(filter==="favoritos"&&p.favorito)||filter===p.categoria||filter===p.genero));
 root.innerHTML=`<p class="muted" style="margin:0 0 11px">${list.length} productos</p>`+(list.length?`<div class="cards">${list.map(productCard).join("")}</div>`:'<div class="empty">No hay productos para mostrar.</div>');
}
function reports(){
 const since=Date.now()-period*864e5,paid=orders.filter(p=>!p.cancelado&&p.estado_pago==="pagado"&&p.pagado_en&&new Date(p.pagado_en).getTime()>=since),all=orders.filter(p=>new Date(p.creado_en).getTime()>=since);
 const sold={};paid.forEach(p=>(p.detalle_pedido||[]).forEach(i=>{const k=i.nombre_producto+" · "+i.presentacion;sold[k]=(sold[k]||0)+i.cantidad;}));
 const ranking=Object.entries(sold).sort((a,b)=>b[1]-a[1]).slice(0,10);
 const total=paid.reduce((s,p)=>s+Number(p.total),0);
 return `<div class="toolbar"><label>Periodo<select id="period">${[7,30,90,365].map(n=>`<option value="${n}" ${n===period?"selected":""}>Últimos ${n} días</option>`).join("")}</select></label><button class="secondary" id="csv">Descargar CSV de pagos</button></div><div class="metrics">${metric("Pagos registrados",money(total))}${metric("Pedidos registrados",all.length)}${metric("Pedidos pagados",paid.length)}${metric("Promedio por pago",money(paid.length?total/paid.length:0))}</div><div class="panel"><div class="panel-head"><h3>Presentaciones más vendidas en pedidos pagados</h3></div>${ranking.length?ranking.map(([n,v])=>`<div class="report-row"><div class="line"><span>${esc(n)}</span><strong>${v} un.</strong></div><div class="bar-chart"><span style="width:${100*v/ranking[0][1]}%"></span></div></div>`).join(""):'<p class="empty">Aún no hay pagos registrados en este periodo.</p>'}</div><p class="muted">El reporte refleja confirmaciones manuales registradas en el panel, no extractos bancarios.</p>`;
}
function render(){
 $("#heading").textContent={resumen:"Resumen",pedidos:"Pedidos",productos:"Productos",reportes:"Reportes"}[tab];
 document.querySelectorAll("[data-tab]").forEach(b=>b.classList.toggle("active",b.dataset.tab===tab));
 $("#content").innerHTML=tab==="resumen"?summary():tab==="pedidos"?ordersList():tab==="productos"?productList():reports();
 filtered();
}
function modal(title,html){$("#modal-title").textContent=title;$("#modal-content").innerHTML=html;if(!$("#modal").open)$("#modal").showModal();}
$("#modal-close").onclick=()=>{if(!modalBusy)$("#modal").close();};
$("#modal").addEventListener("cancel",e=>{if(modalBusy)e.preventDefault();});
function modalError(text){const e=$("#modal-error");if(e)e.textContent=text;}
async function showOrder(id){
 const p=orders.find(o=>o.id===id);if(!p)return;
 let hist=[];try{hist=await db.table("historial_estados","select=*&pedido_id=eq."+id+"&order=creado_en.desc&limit=30",{auth:true});}catch(e){problem(e);}
 const wa="https://wa.me/57"+String(p.celular||"").replace(/^57/,"").replace(/\D/g,"");
 modal(p.codigo,`<div class="section"><div class="line"><span>${badge(p)}</span><strong>${money(p.total)}</strong></div><span class="muted">Registrado: ${dt(p.creado_en)} · ${!p.envio_confirmado?"Envío por confirmar":"Envío confirmado"}</span><div class="line"><span>Pago</span><strong>${p.estado_pago==="pagado"?"Pagado":"Pendiente"} · ${dt(p.pagado_en)}</strong></div><div class="line"><span>Entrega</span><strong>${p.estado_entrega==="entregado"?"Entregado":"Pendiente"} · ${dt(p.entregado_en)}</strong></div></div>
 <div class="section"><h3>Cliente</h3><strong>${esc(name(p))}</strong><span>${esc(p.celular)} · ${esc(p.ciudad)}</span><span>${esc(p.direccion)}</span><a class="secondary" target="_blank" rel="noopener noreferrer" href="${esc(wa)}">Contactar por WhatsApp</a></div>
 <div class="section"><h3>Productos</h3>${(p.detalle_pedido||[]).map(x=>`<div class="line"><span>${x.cantidad} × ${esc(x.nombre_producto)} · ${esc(x.presentacion)}</span><strong>${money(x.total)}</strong></div>`).join("")}<hr style="border:0;border-top:1px solid #eee"><div class="line"><span>Subtotal</span><strong>${money(p.subtotal)}</strong></div><div class="line"><span>Envío</span><strong>${p.envio_confirmado?money(p.envio):"Por confirmar"}</strong></div><div class="line"><span>Descuento</span><strong>${money(p.descuento)}</strong></div><div class="line"><strong>Total registrado</strong><strong>${money(p.total)}</strong></div>
 ${!p.cancelado&&p.estado_pago==="pendiente"?`<form id="adjust-form" class="form-grid"><div class="grid2"><label>Envío (COP)<input type="number" min="0" step="1" name="envio" value="${p.envio}" required></label><label>Descuento (COP)<input type="number" min="0" step="1" name="descuento" value="${p.descuento}" required></label></div><button class="secondary">Confirmar o ajustar envío y descuento</button></form>`:""}</div>
 ${!p.cancelado?`<div class="section"><h3>Acciones</h3><p class="muted">Verifica el dinero en tu cuenta antes de confirmar el pago. La entrega se marca aparte.</p><label>Medio de pago<input id="medio" value="${esc(p.medio_pago||"")}" placeholder="Nequi, transferencia, efectivo..."></label><div class="status-actions"><button class="primary" data-action="pago">${p.estado_pago==="pagado"?"Revertir pago":"Confirmar pago recibido"}</button><button class="secondary" data-action="entrega">${p.estado_entrega==="entregado"?"Revertir entrega":p.estado_pago==="pagado"?"Marcar entregado":"Entregado, pago pendiente"}</button></div>${p.estado_pago==="pendiente"&&p.estado_entrega==="pendiente"?`<label>Motivo de cancelación<input id="motivo" placeholder="Opcional"></label><button class="danger" data-action="cancelar">Cancelar pedido</button>`:""}</div>`:`<div class="section"><h3>Pedido cancelado</h3><p>${esc(p.motivo_cancelacion||"Sin motivo registrado")}</p></div>`}
 <div class="section"><h3>Historial</h3><div class="history">${hist.length?hist.map(h=>`<span>${dt(h.creado_en)} · ${status(h)[0]}</span>`).join(""):"No hay cambios registrados."}</div></div><p id="modal-error" class="error" role="alert"></p>`);
 const adjust=$("#adjust-form");
 if(adjust)adjust.onsubmit=async e=>{e.preventDefault();await orderChange(id,()=>db.rpc("ajustar_pedido_sublivo",{p_id:id,p_envio:Number(adjust.envio.value),p_descuento:Number(adjust.descuento.value)}));};
 $("#modal-content").querySelectorAll("[data-action]").forEach(b=>b.onclick=async()=>{
  const a=b.dataset.action;let patch;
  if(a==="pago"){if(p.estado_pago==="pendiente"&&!p.envio_confirmado){modalError("Primero confirma el costo del envío.");return;}if(p.estado_pago==="pagado"&&!confirm("¿Revertir la confirmación de pago?"))return;patch={estado_pago:p.estado_pago==="pagado"?"pendiente":"pagado",medio_pago:$("#medio").value.trim()||null};}
  if(a==="entrega"){if(p.estado_entrega==="entregado"&&!confirm("¿Revertir la entrega registrada?"))return;patch={estado_entrega:p.estado_entrega==="entregado"?"pendiente":"entregado"};}
  if(a==="cancelar"){if(!confirm("¿Cancelar este pedido?"))return;patch={cancelado:true,motivo_cancelacion:$("#motivo").value.trim()||null};}
  await orderChange(id,()=>db.table("pedidos","id=eq."+id,{method:"PATCH",body:patch,headers:{Prefer:"return=representation"},auth:true}).then(v=>{if(!v.length)throw Error("No se pudo modificar el pedido.");}));
 });
}
async function orderChange(id,action){
 if(modalBusy)return;modalBusy=true;$("#modal-content").querySelectorAll("button").forEach(b=>b.disabled=true);
 try{await action();await refresh();await showOrder(id);msg("Pedido actualizado correctamente.");}catch(e){modalError(e.message);}finally{modalBusy=false;$("#modal-content").querySelectorAll("button").forEach(b=>b.disabled=false);}
}
const field=(label,key,value="",type="text",extra="")=>`<label>${label}<input name="${key}" type="${type}" value="${esc(value??"")}" ${extra}></label>`;
const opts=(vals,sel)=>vals.map(([v,t])=>`<option value="${v}" ${v===sel?"selected":""}>${t}</option>`).join("");
function showProduct(id){
 const p=products.find(x=>x.id===id)||{categoria:"replica",genero:"mujer",visible:true,variantes:[]};
 const isEdit=!!id;
 modal(isEdit?"Editar perfume":"Nuevo perfume",`<form id="product-form" class="form-grid"><div class="grid2">${field("Nombre *","nombre",p.nombre,"text","required maxlength=150")}${field("Marca *","marca",p.marca,"text","required maxlength=150")}${field("Código","codigo",p.codigo,"text","maxlength=80")}<label>Género<select name="genero">${opts([["mujer","Mujer"],["hombre","Hombre"],["unisex","Unisex"]],p.genero)}</select></label><label>Categoría<select name="categoria" ${isEdit?"disabled":""}>${opts([["replica","Réplica / perfume completo"],["decant","Decant"]],p.categoria)}</select></label>${field("Línea","linea",p.linea)}${field("Concentración","concentracion",p.concentracion)}${field("Familia olfativa","familia_olfativa",p.familia_olfativa)}<label class="field-span">Descripción<textarea name="descripcion">${esc(p.descripcion||"")}</textarea></label></div><fieldset><legend>Precios y disponibilidad</legend><div id="variants"></div></fieldset><fieldset><legend>Inventario</legend><div class="grid2">${field("Stock decants (ml)","stock_ml",p.stock_ml,"number","min=0 step=1 placeholder='Sin medir'")}${field("Stock completos (unidades)","stock_completo",p.stock_completo,"number","min=0 step=1 placeholder='Sin medir'")}${field("Precio original para comparar","precio_original",p.precio_original,"number","min=0 step=1")}</div><p class="muted" style="margin-top:8px">Vacío = sin medir. El stock se actualiza manualmente.</p></fieldset><fieldset><legend>Fotografía</legend><div class="form-grid">${p.imagen_url?`<img class="image-preview" src="${esc(imagePath(p))}" alt="Foto actual">`:""}<label>Subir foto (JPG, PNG, WebP · máx. 2 MB)<input name="foto" type="file" accept="image/jpeg,image/png,image/webp"></label><label>Ruta actual (opcional)<input name="imagen_url" value="${esc(p.imagen_url||"")}" placeholder="img/archivo.jpg"></label><div class="grid2">${field("Color líquido (hex)","color_liquido",p.color_liquido,"text","pattern='#[0-9a-fA-F]{6}' placeholder='#f6cade'")}${field("Color tapa (hex)","color_tapa",p.color_tapa,"text","pattern='#[0-9a-fA-F]{6}' placeholder='#101936'")}</div></div></fieldset><div class="checkrow"><label><input type="checkbox" name="visible" ${p.visible?"checked":""}> Visible en tienda</label><label><input type="checkbox" name="favorito" ${p.favorito?"checked":""}> Destacado</label></div><p id="modal-error" role="alert" class="error"></p><div class="form-actions"><button type="button" class="secondary" id="product-cancel">Cancelar</button><button class="primary" type="submit">Guardar producto</button></div></form>`);
 const f=$("#product-form");
 const drawVariants=()=>{const labels=f.categoria.value==="replica"?["Completo"]:["5 ml","10 ml","15 ml","Completo"];$("#variants").innerHTML=labels.map((l,i)=>{const v=p.variantes.find(v=>v.presentacion===l);return `<div class="variant-row" data-pres="${l}"><strong>${l}</strong><input type="number" min="0" step="1" aria-label="Precio ${l}" data-price value="${v&&v.precio?Number(v.precio):""}" placeholder="Precio COP"><label><input data-available type="checkbox" ${v?.disponible?"checked":""}>Disponible</label></div>`}).join("");};
 drawVariants();f.categoria.onchange=drawVariants;
 $("#product-cancel").onclick=()=>{if(!modalBusy)$("#modal").close();};
 f.onsubmit=async e=>{
  e.preventDefault();if(modalBusy)return;
  const list=[...f.querySelectorAll(".variant-row")].filter(r=>r.querySelector("[data-price]").value!==""||r.querySelector("[data-available]").checked||p.variantes.some(v=>v.presentacion===r.dataset.pres)).map(r=>({presentacion:r.dataset.pres,precio:Number(r.querySelector("[data-price]").value),disponible:r.querySelector("[data-available]").checked}));
  if(!list.length||list.some(v=>v.disponible&&v.precio<=0)){modalError("Agrega una presentación y un precio positivo para cada opción disponible.");return;}
  modalBusy=true;f.querySelectorAll("button").forEach(b=>b.disabled=true);
  try{
   const payload={};for(const k of ["codigo","nombre","marca","genero","categoria","descripcion","linea","concentracion","familia_olfativa","imagen_url","color_liquido","color_tapa"])payload[k]=f.elements[k].value.trim();
   for(const k of ["stock_ml","stock_completo","precio_original"])payload[k]=f.elements[k].value===""?null:Number(f.elements[k].value);
   payload.visible=f.visible.checked;payload.favorito=f.favorito.checked;payload.foto_ajustada=p.foto_ajustada||false;
   if(payload.imagen_url&&!window.fotoSeguraSublivo(payload.imagen_url))throw Error("Usa una ruta img/ válida o una foto subida a Supabase.");
   if(f.foto.files[0]){payload.imagen_url=await db.upload(f.foto.files[0]);payload.foto_ajustada=true;}
   await db.rpc("guardar_producto_sublivo",{p_id:id||null,p_producto:payload,p_variantes:list});
   $("#modal").close();await refresh();msg("Producto guardado correctamente.");
  }catch(e){modalError(e.message);}finally{modalBusy=false;f.querySelectorAll("button").forEach(b=>b.disabled=false);}
 };
}
$("#content").addEventListener("click",async e=>{
 const b=e.target.closest("button");if(!b)return;
 if(b.dataset.goto){nav(b.dataset.goto);return;}
 if(b.dataset.filter){filter=b.dataset.filter;document.querySelectorAll("[data-filter]").forEach(x=>x.classList.toggle("active",x.dataset.filter===filter));filtered();return;}
 if(b.dataset.order){await showOrder(b.dataset.order);return;}
 if(b.dataset.edit){showProduct(b.dataset.edit);return;}
 if(b.id==="new-product"){showProduct(null);return;}
 if(b.dataset.delete){
  if(!confirm("¿Eliminar este perfume de la tienda? Se conserva el historial de ventas."))return;
  b.disabled=true;try{await db.table("productos","id=eq."+b.dataset.delete,{method:"PATCH",body:{eliminado:true,visible:false},auth:true});await refresh();msg("Producto eliminado del catálogo.");}catch(e){problem(e);b.disabled=false;}return;
 }
 if(b.id==="csv"){
  const paid=orders.filter(p=>!p.cancelado&&p.estado_pago==="pagado"&&p.pagado_en&&new Date(p.pagado_en).getTime()>=Date.now()-period*864e5);
  const cell=x=>{let s=String(x??"");if(/^[=+\-@\t\r]/.test(s))s="'"+s;return '"'+s.replace(/"/g,'""')+'"';};
  const csv=[["Pedido","Fecha pago","Ciudad","Total COP","Medio pago"],...paid.map(p=>[p.codigo,dt(p.pagado_en),p.ciudad,p.total,p.medio_pago])].map(row=>row.map(cell).join(";")).join("\r\n");
  const u=URL.createObjectURL(new Blob(["\ufeff"+csv],{type:"text/csv;charset=utf-8"})),a=document.createElement("a");a.href=u;a.download="sublivo_pagos.csv";a.click();setTimeout(()=>URL.revokeObjectURL(u),2000);
 }
});
$("#content").addEventListener("input",e=>{if(e.target.id==="search"){query=e.target.value;filtered();}});
$("#content").addEventListener("change",async e=>{
 const t=e.target;if(t.id==="period"){period=Number(t.value);render();return;}
 if(t.dataset.toggle){t.disabled=true;try{await db.table("productos","id=eq."+t.dataset.product,{method:"PATCH",body:{[t.dataset.toggle]:t.checked},auth:true});await refresh();msg("Catálogo actualizado.");}catch(e){problem(e);t.checked=!t.checked;t.disabled=false;}}
});
})();
