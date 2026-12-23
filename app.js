(async () => {
let conectado = false;
try {
  const resultado = await window.cargarCatalogoSublivo();
  conectado = !resultado.preview;
  if (!conectado) document.body.insertAdjacentHTML("afterbegin", '<div class="catalogo-aviso">Vista previa del catálogo: configura Supabase para habilitar pedidos.</div>');
} catch (e) {
  window.PRODUCTS=[]; window.DECANTS=[];
  document.body.insertAdjacentHTML("afterbegin", '<div class="catalogo-aviso" role="alert">No pudimos cargar los productos. <button onclick="location.reload()">Reintentar</button></div>');
}
/* SUBLIVO · lógica del sitio: carrito, favoritos, filtros y barra inferior.
   Los productos vienen de products.js. Cambia WA por el número de WhatsApp de la tienda. */
const WA = "573006487150"; // ← número de WhatsApp de la tienda (código país + número, sin +)
// Vial de decant dibujado en SVG (el color de la tapa cambia con el tema: rosado o azul)
const VIAL = { 5: [56, 118], 10: [66, 156], 15: [78, 196] }; // ancho y alto por tamaño
// Color del decant: d.color = líquido, d.tapa = tapa (si falta, el mismo color más oscuro)
const oscuro = (hex, t) => "#" + [1, 3, 5].map((i) => Math.round(parseInt(hex.slice(i, i + 2), 16) * (1 - t)).toString(16).padStart(2, "0")).join("");
const coloresDe = (d) =>
  d && /^#[0-9a-f]{6}$/i.test(d.color || "")
    ? { liq: d.color, cap: (/^#[0-9a-f]{6}$/i.test(d.tapa || "") ? d.tapa : oscuro(d.color, 0.18)) }
    : d && d.g == "hombre"
      ? { liq: "#c9daf0", cap: "#7f9cc4" }
      : {};
const vialSVG = (ml, nombre, tapa = "var(--cap)", liq = "#fcdfeb") => {
  const [w, h] = VIAL[ml],
    capH = Math.round(h * 0.2),
    by = capH + 7,
    bh = h - by - 2,
    lw = Math.round(w * 0.46),
    lh = Math.round(bh * 0.66),
    lx = (w - lw) / 2,
    ly = by + Math.round(bh * 0.14),
    fs = ml == 5 ? 7 : ml == 10 ? 8.5 : 10,
    txt = nombre.toUpperCase(),
    maxT = lh - 10,
    nat = txt.length * fs * 0.66;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" aria-hidden="true">
    <rect x="${w * 0.2}" y="0" width="${w * 0.6}" height="${capH}" rx="5" fill="${tapa}"/>
    <rect x="${w * 0.26}" y="3" width="${w * 0.08}" height="${capH - 6}" rx="2" fill="#fff" opacity=".45"/>
    <rect x="${w * 0.3}" y="${capH}" width="${w * 0.4}" height="7" fill="#eadde4"/>
    <rect x="1.5" y="${by}" width="${w - 3}" height="${bh}" rx="8" fill="#fff" stroke="#eadde4" stroke-width="1.5"/>
    <rect x="4" y="${by + bh * 0.3}" width="${w - 8}" height="${bh * 0.7 - 2.5}" rx="6" fill="${liq}"/>
    <rect x="${w * 0.13}" y="${by + 6}" width="${w * 0.08}" height="${bh - 14}" rx="3" fill="#fff" opacity=".7"/>
    <rect x="${lx}" y="${ly}" width="${lw}" height="${lh}" rx="3" fill="#fff" stroke="#ecdfe5"/>
    <text transform="translate(${w / 2 + fs * 0.35} ${ly + lh / 2}) rotate(-90)" text-anchor="middle" font-family="Champ, sans-serif" font-weight="700" font-size="${fs}" fill="#2b2b2b" ${nat > maxT ? `textLength="${maxT}" lengthAdjust="spacingAndGlyphs"` : ""}>${txt.replace(/[&<>]/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;"})[c])}</text>
  </svg>`;
};
const vialURI = (ml, nombre, d) => {
  const c = coloresDe(d);
  return "data:image/svg+xml," + encodeURIComponent(vialSVG(ml, nombre, c.cap || "#f8c7dc", c.liq));
};
const DEC_ML = [5, 10, 15];
// Si un decant está repetido en decants.js (mismo id), se ignora el duplicado exacto o se renombra, para que no se mezclen en el carrito
const DEC = (() => {
  const vistos = {};
  return (window.DECANTS || []).flatMap((d) => {
    const antes = vistos[d.id];
    if (!antes) return (vistos[d.id] = d), [d];
    console.warn(`decants.js: el id "${d.id}" está repetido`);
    return antes.n == d.n && antes.b == d.b ? [] : [{ ...d, id: `${d.id}-${Object.keys(vistos).length}` }];
  });
})();
// Foto del decant (la misma de la tarjeta): foto propia (img), la del perfume indicado (foto) o la del perfume con el mismo nombre
const normD = (t) => String(t).toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, " ").trim();
const prodPorNombre = {};
window.PRODUCTS.forEach((p) => (prodPorNombre[normD(p.n) + "|" + p.g] = p));
const fotoDecant = (d) => {
  if (d.img) return d.img;
  const p = d.foto ? window.PRODUCTS.find((x) => x.i == d.foto) : prodPorNombre[normD(d.n) + "|" + d.g];
  return conectado ? "" : p ? p.img || "img/" + p.i + ".jpg" : "";
};
const decProds = DEC.flatMap((d) =>
  DEC_ML.filter((ml) => typeof d.precios[ml] == "number").map((ml) => ({
    i: `dec-${d.id}-${ml}`,
    g: "decant",
    n: `${d.n} · Decant ${ml} ml`,
    b: d.b,
    p: d.precios[ml],
    img: fotoDecant(d) || vialURI(ml, d.n, d),
    fit: d.fotoAjustada ?? (!!d.img || !fotoDecant(d)),
    variante_id: d.variants?.[ml], // fotos propias del decant y dibujos del frasco se ven completos (sin recortar) en el carrito
  })),
);
const completosDec=DEC.filter(d=>d.completo?.disponible).map(d=>({
  i:`dec-${d.id}-completo`,g:"decant",n:d.n+" · Completo",b:d.b,p:d.completo.p,
  img:fotoDecant(d)||"img/imagotipo.png",fit:true,variante_id:d.completo.variante_id
}));
const P = [...window.PRODUCTS, ...decProds,...completosDec],
  $ = (s, r = document) => r.querySelector(s),
  $$ = (s, r = document) => [...r.querySelectorAll(s)];
const money = (n) => "$" + n.toLocaleString("es-CO"),
  esc = (s) =>
    String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const byId = Object.fromEntries(P.map((p) => [p.i, p]));
let fav = {};
try {
  fav = JSON.parse(localStorage.getItem("sublivo_fav") || "{}");
} catch (e) {}
let cart = {};
try {
  cart = JSON.parse(localStorage.getItem("sublivo_cart") || "{}");
} catch (e) {}
// Si el carrito o los favoritos guardados tienen perfumes que ya no existen (por ejemplo, tarjetas que ahora se separaron), se quitan
if(!cart||typeof cart!=="object")cart={};
if(!fav||typeof fav!=="object")fav={};
Object.keys(cart).forEach((i) => {if(!byId[i]||byId[i].disponible===false||!Number.isSafeInteger(cart[i])||cart[i]<1||cart[i]>20)delete cart[i]});
Object.keys(fav).forEach((i) => byId[i] || delete fav[i]);
const save = () => {
  try {
    localStorage.setItem("sublivo_cart", JSON.stringify(cart));
  } catch (e) {}
};
const count = () => Object.values(cart).reduce((a, b) => a + b, 0);
const total = () => Object.entries(cart).reduce((a, [i, q]) => a + byId[i].p * q, 0);
const ctl = (i) =>
  byId[i]?.disponible===false ? '<button class="btn full" disabled>Agotado</button>' : cart[i]
    ? `<div class="step"><button data-a="dec" data-i="${esc(i)}" aria-label="Quitar uno">−</button><span>${cart[i]}<em> en el carrito</em></span><button data-a="inc" data-i="${esc(i)}" aria-label="Agregar uno">+</button></div>`
    : `<button class="btn full" data-a="inc" data-i="${esc(i)}">Agregar</button>`;
const card = (p, ix = 99) =>
  `<article class="p"><div class="ph"><img loading="${ix < 4 ? "eager" : "lazy"}"${ix == 0 ? ' fetchpriority="high"' : ""} decoding="async" src="${esc(p.img || (conectado ? "img/imagotipo.png" : "img/" + p.i + ".jpg"))}" alt="${esc(p.n)} ${esc(p.b)}"><button class="fv ${fav[p.i] ? "on" : ""}" data-a="fav" data-i="${esc(p.i)}" aria-label="Agregar a favoritos">♥</button></div><div class="b"><div class="br">${esc(p.b)}</div><h3>${esc(p.n)}</h3>${p.x ? `<div class="x">${esc(p.x)}</div>` : ""}<div class="pr">${p.o ? `<s>Original ${money(p.o)}</s>` : ""}${money(p.p)}</div><div class="ctl" data-c="${esc(p.i)}">${ctl(p.i)}</div></div></article>`;
// ---- Carrito (panel lateral) y datos de entrega ----
let view = "cart"; // "cart" = lista de perfumes · "form" = datos de entrega · "done" = pedido enviado
const FIELDS = [
  ["nombre", "Nombre", "given-name", "text", "Ej.: María"],
  ["apellidos", "Apellidos", "family-name", "text", "Ej.: Gómez Pérez"],
  ["celular", "Número de celular", "tel-national", "tel", "Ej.: 300 123 4567"],
  ["ciudad", "Ciudad", "address-level2", "text", "Ej.: Tunja"],
  ["direccion", "Dirección", "street-address", "text", "Calle, número, barrio y apartamento"],
];
const RULES = {
  nombre: [(v) => v.length >= 2, "Escribe tu nombre."],
  apellidos: [(v) => v.length >= 2, "Escribe tus apellidos."],
  celular: [
    (v) => /^3\d{9}$/.test(v.replace(/\D/g, "").replace(/^57(?=3\d{9}$)/, "")),
    "Escribe un celular de 10 dígitos, por ejemplo 300 123 4567.",
  ],
  ciudad: [(v) => v.length >= 2, "Escribe tu ciudad."],
  direccion: [(v) => v.length >= 5, "Escribe tu dirección completa."],
};
const FORM = `<form class="chk" id="chk" novalidate hidden><p class="chs"></p>${FIELDS.map(
  ([n, l, ac, t, ph]) =>
    `<label>${l}<input name="${n}" type="${t}" autocomplete="${ac}"${t == "tel" ? ' inputmode="tel"' : ""} placeholder="${ph}" required><small class="fe" aria-live="polite"></small></label>`,
).join("")}<label class="consentimiento"><input type="checkbox" name="autorizacion" required><span>Autorizo el tratamiento de mis datos para gestionar el pedido y he leído la <a href="privacidad.html" target="_blank" rel="noopener noreferrer">política de privacidad</a>.</span></label><p class="fe pedido-error" role="alert"></p></form>`;
const EMPTY = '<p class="empty">Tu carrito está vacío.<br>Agrega tus perfumes favoritos.</p>';
document.body.insertAdjacentHTML(
  "beforeend",
  `<div class="ov" data-a="close"></div><aside class="dr" aria-label="Carrito"><header><button class="back" data-a="back" aria-label="Volver al carrito" hidden>←</button><h3 id="dt">Tu carrito</h3><button data-a="close" aria-label="Cerrar">×</button></header><div class="items"></div>${FORM}<footer></footer></aside><div class="bar" id="bar"><div class="bi"><div class="bt"><span class="bc">0</span><span class="bl">perfumes</span><b class="bp"></b></div><div class="ba"><button class="btn lt" data-a="open">Ver carrito</button><button class="btn pk" data-a="checkout">Confirmar pedido</button></div></div></div>`,
);
const form = $("#chk");
try {localStorage.removeItem("sublivo_datos");} catch {}
let enviando=false, intento=null, waUrl="", pedidoCodigo="";
form.addEventListener("input", (e)=>{
  e.target.setAttribute("aria-invalid","false");
  if(e.target.nextElementSibling?.classList.contains("fe")) e.target.nextElementSibling.textContent="";
  if(!enviando)intento=null;
});
form.addEventListener("submit", e=>{e.preventDefault();enviar();});
// Revisa los campos y muestra el error debajo de cada uno
function validar() {
  let primero = null;
  FIELDS.forEach(([n]) => {
    const input = form.elements[n],
      [ok, msg] = RULES[n],
      mal = !ok(input.value.trim());
    input.setAttribute("aria-invalid", mal);
    input.nextElementSibling.textContent = mal ? msg : "";
    if (mal && !primero) primero = input;
  });
  if (primero) primero.focus();
  return !primero;
}
// Guardar primero. WhatsApp no verifica pago ni entrega.
async function enviar(){
  if(enviando||!validar()||!Object.keys(cart).length)return;
  const error=form.querySelector(".pedido-error");
  error.textContent="";
  if(!conectado){error.textContent="El registro de pedidos no está disponible en este momento.";return;}
  if(!form.elements.autorizacion.checked){error.textContent="Debes autorizar el tratamiento de datos para registrar el pedido.";return;}
  const d=Object.fromEntries(FIELDS.map(([n])=>[n,form.elements[n].value.trim()]));
  const items=Object.keys(cart).map(i=>({variante_id:byId[i].variante_id,cantidad:cart[i],precio:Number(byId[i].p)}));
  if(items.some(i=>!i.variante_id)){error.textContent="Actualiza el catálogo antes de continuar.";return;}
  const huella=JSON.stringify({d,items});
  if(!intento||intento.huella!==huella)intento={huella,id:crypto.randomUUID()};
  enviando=true;
  const btn=$('[data-a="send"]'); if(btn){btn.disabled=true;btn.textContent="Registrando pedido…";}
  // Se bloquean los controles durante el envío; no se pierde el carrito si falla.
  try{
    const r=await fetch("/.netlify/functions/crear-pedido",{method:"POST",headers:{"Content-Type":"application/json"},
      body:JSON.stringify({idempotencia:intento.id,cliente:{...d,autorizacion:true},items})});
    const res=await r.json();
    if(!r.ok||!res.codigo)throw Error(res.message||"No se pudo registrar el pedido.");
    pedidoCodigo=res.codigo;
    const msg="Hola, Sublivo. Quiero confirmar mi pedido "+res.codigo+":\n"+res.items.map(x=>
      `• ${x.cantidad} × ${x.nombre} · ${x.presentacion} — ${money(x.total)}`).join("\n")+
      `\nTotal productos: ${money(res.total)}${res.envio_confirmado?" (envío incluido)":" (envío por confirmar)"}\n\nMis datos:\nNombre: ${d.nombre} ${d.apellidos}\nCelular: ${d.celular}\nCiudad: ${d.ciudad}\nDirección: ${d.direccion}`;
    waUrl="https://wa.me/"+WA+"?text="+encodeURIComponent(msg);
    cart={};save();view="done";intento=null;
    form.reset();paint();
    // Usamos un enlace explícito después del registro para evitar bloqueos de ventanas emergentes.
  }catch(e){error.textContent=e.message||"No se pudo registrar el pedido. Intenta nuevamente.";}
  finally{enviando=false;const current=$('[data-a="send"]');if(current){current.disabled=false;current.textContent="Registrar y continuar a WhatsApp";}}
}
const item = (i) => {
  const p = byId[i];
  return `<div class="it"><img${p.fit ? ' class="fit"' : ""} src="${esc(p.img || (conectado ? "img/imagotipo.png" : "img/" + i + ".jpg"))}" alt=""><div><h4>${esc(p.n)}</h4><div class="br">${esc(p.b)} · ${money(p.p)}</div><div class="row"><div class="step"><button data-a="dec" data-i="${esc(i)}">−</button><span>${cart[i]}</span><button data-a="inc" data-i="${esc(i)}">+</button></div><b>${money(p.p * cart[i])}</b></div><button class="del" data-a="del" data-i="${esc(i)}">Quitar del carrito</button></div></div>`;
};
function paint() {
  $$("[data-c]").forEach((e) => (e.innerHTML = ctl(e.dataset.c)));
  $$(".cartn").forEach((e) => (e.textContent = count()));
  const ids = Object.keys(cart),
    tot = `<div class="tot"><span>Total</span><span>${money(total())}</span></div>`;
  if (!ids.length && view == "form") view = "cart";
  $("#dt").textContent = { cart: "Tu carrito", form: "Tus datos de entrega", done: "¡Gracias por tu pedido!" }[view];
  $(".back").hidden = view != "form";
  $(".items").hidden = view == "form";
  form.hidden = view != "form";
  $(".items").innerHTML = view == "done" ? `<div class="done"><div class="ok">✓</div><h4>Pedido registrado</h4><p>Tu número de pedido es <strong>${esc(pedidoCodigo)}</strong>. Continúa a WhatsApp para enviarlo y confirmar disponibilidad, pago y envío.</p><a class="btn full" href="${esc(waUrl)}" target="_blank" rel="noopener noreferrer">Continuar a WhatsApp</a></div>` : ids.length ? ids.map(item).join("") : EMPTY;
  $(".chs").textContent = `${count()} ${count() == 1 ? "perfume" : "perfumes"} · Total ${money(total())}`;
  $(".dr footer").innerHTML = view == "done" ? '<button class="btn full" data-a="close">Seguir comprando</button>' : !ids.length
    ? ""
    : view == "form"
      ? `${tot}<button class="btn full" data-a="send">Registrar y continuar a WhatsApp</button><small>Guardaremos el pedido con tus datos de entrega. Fuera de Tunja, el envío queda por confirmar.</small>`
      : view == "done"
        ? `<button class="btn full" data-a="close">Seguir comprando</button><button class="btn line full" data-a="clear">Vaciar carrito</button>`
        : `${tot}<button class="btn full" data-a="checkout">Confirmar pedido</button><button class="btn line full" data-a="clear">Vaciar carrito</button><small>Envío gratis en Tunja. Envíos a todo el país.</small>`;
  document.body.classList.toggle("has", ids.length > 0);
  $(".bc").textContent = count();
  $(".bl").textContent = count() == 1 ? " perfume" : " perfumes";
  $(".bp").textContent = money(total());
}
document.addEventListener("click", (e) => {
  const t = e.target.closest("[data-a]");
  if (!t || enviando) return;
  const a = t.dataset.a,
    i = t.dataset.i;
  if (a == "fav") {
    fav[i] ? delete fav[i] : (fav[i] = 1);
    try {
      localStorage.setItem("sublivo_fav", JSON.stringify(fav));
    } catch (err) {}
    t.classList.toggle("on", !!fav[i]);
    if (window.fk == "fav") window.redraw();
    return;
  }
  if (a == "dv") {
    const ph = t.closest(".ph"),
      on = ph.classList.toggle("show");
    t.textContent = on ? "Ver frasco" : "Ver decants";
    t.setAttribute("aria-expanded", on);
    return;
  }
  if (a == "inc" && byId[i] && byId[i].disponible!==false && (cart[i]||0)<20) cart[i] = (cart[i] || 0) + 1;
  if (a == "dec") {
    cart[i] = (cart[i] || 0) - 1;
    if (cart[i] <= 0) delete cart[i];
  }
  if (a == "del") delete cart[i];
  if (a == "clear") {
    cart = {};
    view = "cart";
  }
  if (a == "open") {
    view = "cart";
    document.body.classList.add("open");
  }
  if (a == "checkout") {
    view = "form";
    document.body.classList.add("open");
    setTimeout(() => (FIELDS.map(([n]) => form.elements[n]).find((x) => !x.value.trim()) || form.elements.nombre).focus(), 300);
  }
  if (a == "back") view = "cart";
  if (a == "send") { enviar(); return; }
  if (a == "close") {
    document.body.classList.remove("open");
    if (view == "done") view = "cart";
  }
  save();
  paint();
  if (a == "inc") {
    const s = $$('[data-c]').find(el=>el.dataset.c===i)?.querySelector('.step');
    s && s.classList.add("pop");
    const b = $("#bar");
    b.classList.remove("bump");
    void b.offsetWidth;
    b.classList.add("bump");
  }
});
document.addEventListener("keydown", (e) => {
  if (e.key == "Escape" && !enviando) document.body.classList.remove("open");
});
addEventListener("storage", (e) => {
  if (e.key == "sublivo_cart") {
    try {cart = JSON.parse(e.newValue || "{}") || {};} catch {cart={};}
    if(typeof cart!=="object")cart={};
    Object.keys(cart).forEach(i=>{if(!byId[i]||byId[i].disponible===false||!Number.isSafeInteger(cart[i])||cart[i]<1||cart[i]>20)delete cart[i]});
    paint();
  }
});
// ---- Páginas de catálogo: Hombre y Mujer ----
const pg = document.body.dataset.page,
  grid = $("#grid"),
  dgrid = $("#decants");
if (grid) {
  let f = "",
    q = "",
    sort = "";
  const flt = (p) =>
    !f ||
    (f == "fav"
      ? fav[p.i]
      : f == "a"
        ? p.p <= 90000
        : f == "b"
          ? p.p > 90000 && p.p <= 110000
          : p.p > 110000);
  const draw = () => {
    let l = P.filter((p) => (p.g == pg || p.g == "unisex") && (!q || (p.n + " " + p.b).toLowerCase().includes(q)) && flt(p));
    if (sort == "asc") l = [...l].sort((a, b) => a.p - b.p);
    if (sort == "desc") l = [...l].sort((a, b) => b.p - a.p);
    $("#n").textContent = l.length + (l.length == 1 ? " perfume" : " perfumes");
    grid.className = "grid";
    grid.innerHTML =
      l.map(card).join("") ||
      '<p class="empty">No encontramos ese perfume. Escríbenos y te ayudamos.</p>';
    paint();
  };
  $(".tools").insertAdjacentHTML("afterend", '<div class="pills" id="fp"></div>');
  const fp = $("#fp"),
    FL = [
      ["", "Todos"],
      ["a", "Hasta $90.000"],
      ["b", "$90.000 a $110.000"],
      ["c", "Más de $110.000"],
      ["fav", "♥ Favoritos"],
    ];
  const dfp = () =>
    (fp.innerHTML = FL.map(
      ([k, t]) => `<button class="pill ${f == k ? "on" : ""}" data-k="${k}">${t}</button>`,
    ).join(""));
  fp.onclick = (e) => {
    const b = e.target.closest(".pill");
    if (!b) return;
    f = b.dataset.k;
    window.fk = f;
    dfp();
    draw();
  };
  dfp();
  window.redraw = draw;
  $("#q").oninput = (e) => {
    q = e.target.value.trim().toLowerCase();
    draw();
  };
  $("#s").onchange = (e) => {
    sort = e.target.value;
    draw();
  };
  draw();
} else if (dgrid) {
  // ---- Decants: elige el tamaño (5, 10 o 15 ml) y agrégalo al carrito ----
  let gen = ""; // filtro Hombre / Mujer ("" = todos)
  const elegido = {}; // tamaño elegido por cada perfume
  const mls = (d) => DEC_ML.filter((ml) => d.precios[ml]);
  const idDec = (d) => `dec-${d.id}-${elegido[d.id] || mls(d)[0]}`;
  // Foto del frasco: por el campo "foto" o por el perfume con el mismo nombre y género en el catálogo
  const norm = (t) => String(t).toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, " ").trim();
  const porNombre = {};
  window.PRODUCTS.forEach((p) => (porNombre[norm(p.n) + "|" + p.g] = p));
  const fotoDe = (d) => {
    if (d.img) return d.img;
    const p = d.foto ? window.PRODUCTS.find((x) => x.i == d.foto) : porNombre[norm(d.n) + "|" + d.g];
    return conectado ? "" : p ? p.img || "img/" + p.i + ".jpg" : "";
  };
  const hay = (d, ml) => typeof d.precios[ml] == "number";
  const resumen = (d) => {
    const ml = elegido[d.id];
    return hay(d, ml) ? `Decant ${ml} ml · ${money(d.precios[ml])}` : "Agotado";
  };
  const vialBtn = (d, ml, ml0, cls) =>
    `<button class="${cls} ${ml == ml0 ? "on" : ""}" type="button" role="radio" aria-checked="${ml == ml0}" data-d="${esc(d.id)}" data-ml="${ml}" ${hay(d, ml) ? "" : 'disabled title="Agotado"'}><span class="art">${vialSVG(ml, d.n, coloresDe(d).cap, coloresDe(d).liq)}</span><span class="ml">${ml} ml</span><span class="pr">${hay(d, ml) ? money(d.precios[ml]) : "Agotado"}</span></button>`;
  const pastillas = (d, ml0) =>
    `<div class="dsz" role="radiogroup" aria-label="Tamaño del decant de ${esc(d.n)}">${mls(d)
      .map((ml) => `<button class="pill dsz-b ${ml == ml0 ? "on" : ""}" type="button" role="radio" aria-checked="${ml == ml0}" data-d="${esc(d.id)}" data-ml="${ml}" ${hay(d, ml) ? "" : 'disabled title="Agotado"'}>${ml} ml</button>`)
      .join("")}</div>`;
  const fullCtl=d=>d.completo ? `<div class="dec-full"><strong>Completo · ${money(d.completo.p)}</strong>${d.completo.disponible ? `<div class="ctl" data-c="${esc("dec-"+d.id+"-completo")}">${ctl("dec-"+d.id+"-completo")}</div>` : '<button class="btn full" disabled>Agotado</button>'}</div>` : "";
  const dctl = (d) =>
    mls(d).some((ml) => hay(d, ml)) && hay(d, elegido[d.id])
      ? `<div class="ctl" data-c="${esc(idDec(d))}">${ctl(idDec(d))}</div>`
      : `<div class="ctl"><button class="btn full" type="button" disabled>Agotado</button></div>`;
  const dcard = (d, ix = 99) => {
    if(!mls(d).length)return `<article class="dc">${d.img ? `<div class="ph"><img src="${esc(d.img)}" alt="${esc(d.n)}"></div>`:""}<div class="dc-info"><p class="br">${esc(d.b)}</p><h3>${esc(d.n)}</h3></div>${fullCtl(d)}</article>`;
    const ml0 = elegido[d.id] || (elegido[d.id] = mls(d).find((ml) => hay(d, ml)) || mls(d)[0]),
      foto = fotoDe(d),
      info = `<div class="dc-info"><p class="br">${esc(d.b)}</p><h3>${esc(d.n)}</h3>${foto ? `<p class="dc-sel">${resumen(d)}</p>` : ""}</div>`;
    if (foto)
      // Con foto: se ve el frasco de la loción; al pasar el mouse (o con el botón en celular) aparecen los decants
      return `<article class="dc has-photo" data-d="${esc(d.id)}">
      <div class="ph has-dec${(d.fotoAjustada ?? !!d.img) ? " ph-fit" : ""}"><img loading="${ix < 4 ? "eager" : "lazy"}"${ix == 0 ? ' fetchpriority="high"' : ""} decoding="async" src="${esc(foto)}" alt="${esc(d.n)} ${esc(d.b)}">
        <div class="dv"><p class="dv-top">Decants · elige tu tamaño</p><div class="dv-row" role="radiogroup" aria-label="Tamaño del decant de ${esc(d.n)}">${mls(d)
          .map((ml) => vialBtn(d, ml, ml0, "dv-v"))
          .join("")}</div></div>
        <button class="dvt" type="button" data-a="dv" aria-expanded="false">Ver decants</button>
      </div>
      ${info}
      ${pastillas(d, ml0)}
      ${dctl(d)}
      ${fullCtl(d)}
    </article>`;
    // Sin foto del frasco: se muestran los decants directo
    return `<article class="dc" data-d="${esc(d.id)}">
      <p class="dc-top">Decants · elige tu tamaño</p>
      <div class="vials" role="radiogroup" aria-label="Tamaño del decant de ${esc(d.n)}">${mls(d)
        .map((ml) => vialBtn(d, ml, ml0, "vial"))
        .join("")}</div>
      ${info}
      ${pastillas(d, ml0)}
      ${dctl(d)}
      ${fullCtl(d)}
    </article>`;
  };
  const drawD = () => {
    const l = DEC.filter((d) => !gen || d.g == gen || d.g=="unisex");
    $("#n").textContent = l.length + (l.length == 1 ? " perfume en decants" : " perfumes en decants");
    dgrid.innerHTML =
      l.map(dcard).join("") +
      `<div class="dc soon"><p class="dc-top">Muy pronto</p><h3>${gen ? "Más decants de " + gen : "Más perfumes en decants"}</h3><p>¿Buscas uno en especial? Escríbenos y te contamos si lo tenemos.</p></div>`;
    paint();
  };
  dgrid.onclick = (e) => {
    const v = e.target.closest(".vial, .dv-v, .dsz-b");
    if (!v || v.disabled) return;
    const d = DEC.find((x) => x.id == v.dataset.d),
      card = v.closest(".dc");
    elegido[d.id] = +v.dataset.ml;
    $$(".vial, .dv-v, .dsz-b", card).forEach((x) => {
      const on = x.dataset.ml == v.dataset.ml;
      x.classList.toggle("on", on);
      x.setAttribute("aria-checked", on);
    });
    const c = $(".ctl", card);
    c.outerHTML = dctl(d);
    const sel = $(".dc-sel", card);
    if (sel) sel.textContent = resumen(d);
    card.querySelector(".ph")?.classList.remove("show");
    const t = $(".dvt", card);
    if (t) {
      t.textContent = "Ver decants";
      t.setAttribute("aria-expanded", "false");
    }
  };
  // Filtro Hombre / Mujer: Hombre vuelve la sección azul, Mujer rosada. Tocar otra vez el botón activo quita el filtro.
  const gb = $("#gen");
  gb.onclick = (e) => {
    const b = e.target.closest("button");
    if (!b) return;
    gen = gen == b.dataset.g ? "" : b.dataset.g;
    $$("button", gb).forEach((x) => {
      const on = x.dataset.g == gen;
      x.classList.toggle("on", on);
      x.setAttribute("aria-pressed", on);
    });
    document.body.classList.toggle("azul", gen == "hombre");
    drawD();
  };
  drawD();
} else paint();

// Cinta animada: repite el texto para que el desplazamiento no tenga cortes
const mq = $("#marq");
if (mq) mq.textContent = mq.textContent.repeat(12) + mq.textContent.repeat(12);

// Menú superior de Inicio: una ola de color (blanco, rosado, azul) recorre las letras de Sublivo.
// Se dibuja en un canvas: las letras se pintan con un degradado que se desplaza de izquierda a derecha.
const waveLogo = $(".nav-wave");
if (waveLogo && !matchMedia("(prefers-reduced-motion: reduce)").matches) {
  const cv = $("#wave"),
    ctx = cv.getContext("2d"),
    im = {};
  const W = cv.width,
    H = cv.height;
  const mk = () => Object.assign(document.createElement("canvas"), { width: W, height: H });
  const A = mk(), // contorno rosado (solo se ve donde las letras son blancas)
    B = mk(); // letras con la ola de color
  const COLORS = ["255,252,233", "248,199,220", "16,25,54"]; // blanco, rosado, azul
  const L = W * 1.1; // largo de un ciclo completo de colores
  const SEG = 7; // segundos que tarda la ola en dar una vuelta
  const grad = (c, x0, soloBlanco) => {
    const K = 3,
      g = c.createLinearGradient(x0 - L, 0, x0 - L + K * L, 0);
    for (let j = 0; j <= 3 * K; j++) {
      const col = soloBlanco ? `248,199,220,${j % 3 == 0 ? 1 : 0}` : COLORS[j % 3],
        mid = j / (3 * K),
        half = 0.13 / K;
      g.addColorStop(Math.max(0, mid - half), `rgba(${soloBlanco ? col : col + ",1"})`);
      g.addColorStop(Math.min(1, mid + half), `rgba(${soloBlanco ? col : col + ",1"})`);
    }
    return g;
  };
  const paint2 = (ms) => {
    const x0 = (((ms / 1000) * L) / SEG) % L;
    for (const [cnv, src, soloBlanco] of [[A, "logo-contorno", true], [B, "logo-letras", false]]) {
      const c = cnv.getContext("2d");
      c.globalCompositeOperation = "source-over";
      c.clearRect(0, 0, W, H);
      c.drawImage(im[src], 0, 0);
      c.globalCompositeOperation = "source-in";
      c.fillStyle = grad(c, x0, soloBlanco);
      c.fillRect(0, 0, W, H);
    }
    ctx.clearRect(0, 0, W, H);
    ctx.drawImage(A, 0, 0);
    ctx.drawImage(B, 0, 0);
  };
  let loaded = 0,
    visible = true,
    t0 = 0;
  window.waveAt = paint2; // para pruebas
  const loop = (ms) => {
    if (visible) paint2(ms - t0);
    requestAnimationFrame(loop);
  };
  ["logo-letras", "logo-contorno"].forEach((n) => {
    const i = new Image();
    i.onload = () => {
      im[n] = i;
      if (++loaded == 2) {
        t0 = performance.now();
        paint2(0);
        waveLogo.classList.add("on");
        requestAnimationFrame(loop);
      }
    };
    i.src = `img/${n}.webp`;
  });
  // No repintar el logo cuando queda fuera de la pantalla
  new IntersectionObserver((e) => (visible = e[0].isIntersecting)).observe(waveLogo);
}

})().catch(e=>{ console.error("Error al iniciar el catálogo",e); });
