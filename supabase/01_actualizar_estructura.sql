-- Ejecutar después de las seis tablas creadas anteriormente.
BEGIN;
ALTER TABLE public.productos
 ADD COLUMN IF NOT EXISTS clave_catalogo text,
 ADD COLUMN IF NOT EXISTS precio_original bigint CHECK (precio_original >= 0),
 ADD COLUMN IF NOT EXISTS color_liquido text,
 ADD COLUMN IF NOT EXISTS color_tapa text,
 ADD COLUMN IF NOT EXISTS foto_ajustada boolean NOT NULL DEFAULT false,
 ADD COLUMN IF NOT EXISTS orden integer NOT NULL DEFAULT 10000;
CREATE UNIQUE INDEX IF NOT EXISTS productos_clave_catalogo_unique
 ON public.productos(categoria, clave_catalogo) WHERE clave_catalogo IS NOT NULL;
ALTER TABLE public.pedidos
 ADD COLUMN IF NOT EXISTS idempotencia uuid UNIQUE,
 ADD COLUMN IF NOT EXISTS autorizacion_datos_en timestamptz,
 ADD COLUMN IF NOT EXISTS politica_version text,
 ADD COLUMN IF NOT EXISTS envio_confirmado boolean NOT NULL DEFAULT false;
-- El administrador puede leer datos e inventario pero nunca borrar registros de ventas.
-- Mantener las políticas RLS existentes. Fotos públicas; carga únicamente por admin.
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('productos', 'productos', true, 2097152, ARRAY['image/jpeg','image/png','image/webp'])
ON CONFLICT (id) DO UPDATE SET public=true, file_size_limit=2097152,
 allowed_mime_types=EXCLUDED.allowed_mime_types;
DROP POLICY IF EXISTS sublivo_subir_fotos ON storage.objects;
CREATE POLICY sublivo_subir_fotos ON storage.objects FOR INSERT TO authenticated
 WITH CHECK (bucket_id='productos' AND (SELECT privado.es_admin()));
-- Las fotos antiguas no se sobreescriben; conservar archivos vinculados a ventas.

-- Limitar pedidos registrados por origen seudonimizado (sin guardar IP en claro).
CREATE TABLE IF NOT EXISTS privado.limite_pedidos (
 origen text NOT NULL, ventana timestamptz NOT NULL, cantidad int NOT NULL,
 PRIMARY KEY(origen,ventana)
);
REVOKE ALL ON privado.limite_pedidos FROM PUBLIC, anon, authenticated;

-- Registrar pedido y detalle en UNA transacción. Solo el servidor puede llamar.
CREATE OR REPLACE FUNCTION public.registrar_pedido_sublivo(
 p_idempotencia uuid, p_cliente jsonb, p_items jsonb, p_origen text
) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
 ped public.pedidos%ROWTYPE;
 it jsonb;
 fila record;
 lineas jsonb := '[]'::jsonb;
 cantidad int;
 subtotal_calculado bigint := 0;
 telefono text;
 contador int;
 consume record;
BEGIN
 IF p_idempotencia IS NULL OR p_origen IS NULL OR length(p_origen) <> 64
 THEN RAISE EXCEPTION 'Solicitud inválida.' USING ERRCODE='22023'; END IF;
 -- Impedir solicitudes simultáneas duplicadas.
 PERFORM pg_advisory_xact_lock(hashtextextended(p_idempotencia::text, 0));
 SELECT * INTO ped FROM public.pedidos WHERE idempotencia=p_idempotencia;
 IF FOUND THEN
   RETURN jsonb_build_object('codigo',ped.codigo,'total',ped.total,
    'envio_confirmado',ped.envio_confirmado,'duplicado',true,
    'items',(SELECT coalesce(jsonb_agg(jsonb_build_object(
      'nombre',d.nombre_producto,'presentacion',d.presentacion,'cantidad',d.cantidad,
      'total',d.total) ORDER BY d.id),'[]'::jsonb)
      FROM public.detalle_pedido d WHERE d.pedido_id=ped.id));
 END IF;
 IF jsonb_typeof(p_cliente) IS DISTINCT FROM 'object'
 OR coalesce(p_cliente->>'autorizacion','false') <> 'true'
 OR length(trim(coalesce(p_cliente->>'nombre',''))) NOT BETWEEN 2 AND 100
 OR length(trim(coalesce(p_cliente->>'apellidos',''))) NOT BETWEEN 2 AND 100
 OR length(trim(coalesce(p_cliente->>'ciudad',''))) NOT BETWEEN 2 AND 100
 OR length(trim(coalesce(p_cliente->>'direccion',''))) NOT BETWEEN 5 AND 300
 THEN RAISE EXCEPTION 'Completa los datos y autoriza su tratamiento.' USING ERRCODE='22023'; END IF;
 telefono := regexp_replace(coalesce(p_cliente->>'celular',''),'[^0-9]','','g');
 IF telefono ~ '^573[0-9]{9}$' THEN telefono:=substring(telefono from 3); END IF;
 IF telefono !~ '^3[0-9]{9}$' THEN
   RAISE EXCEPTION 'Celular inválido.' USING ERRCODE='22023';
 END IF;
 IF jsonb_typeof(p_items) IS DISTINCT FROM 'array' THEN
   RAISE EXCEPTION 'Carrito inválido.' USING ERRCODE='22023';
 END IF;
 IF jsonb_array_length(p_items) NOT BETWEEN 1 AND 40 THEN
   RAISE EXCEPTION 'Carrito inválido.' USING ERRCODE='22023';
 END IF;
 IF (SELECT count(DISTINCT x->>'variante_id') FROM jsonb_array_elements(p_items) x)
    <> jsonb_array_length(p_items) THEN
   RAISE EXCEPTION 'Presentaciones repetidas.' USING ERRCODE='22023';
 END IF;
 -- Ventanas horarias; se contabilizan pedidos registrados, no intentos fallidos.
 INSERT INTO privado.limite_pedidos AS lp(origen,ventana,cantidad)
 VALUES(p_origen,date_trunc('hour',now()),1)
 ON CONFLICT(origen,ventana) DO UPDATE SET cantidad=lp.cantidad+1
 RETURNING lp.cantidad INTO contador;
 IF contador>15 THEN RAISE EXCEPTION 'Demasiados pedidos. Intenta más tarde.' USING ERRCODE='22023'; END IF;
 DELETE FROM privado.limite_pedidos WHERE ventana<now()-interval '2 days';
 IF (SELECT count(*) FROM public.pedidos WHERE celular=telefono AND creado_en>now()-interval '1 hour')>=8
 THEN RAISE EXCEPTION 'Demasiados pedidos. Intenta más tarde.' USING ERRCODE='22023'; END IF;
 FOR it IN SELECT value FROM jsonb_array_elements(p_items) LOOP
   IF coalesce(it->>'cantidad','') !~ '^[0-9]{1,2}$' OR
      coalesce(it->>'precio','') !~ '^[0-9]{1,12}$' THEN
      RAISE EXCEPTION 'Cantidad o precio inválido.' USING ERRCODE='22023';
   END IF;
   cantidad := (it->>'cantidad')::integer;
   IF cantidad NOT BETWEEN 1 AND 20 THEN RAISE EXCEPTION 'Cantidad inválida.' USING ERRCODE='22023'; END IF;
   SELECT v.id AS variante_id,v.producto_id,v.presentacion,v.precio,v.mililitros,
     p.nombre,p.categoria,p.stock_ml,p.stock_completo
   INTO fila FROM public.variantes v JOIN public.productos p ON p.id=v.producto_id
   WHERE v.id=(it->>'variante_id')::uuid AND v.disponible AND p.visible
     AND NOT p.eliminado AND v.precio>0;
   IF NOT FOUND OR fila.precio<>(it->>'precio')::bigint THEN
     RAISE EXCEPTION 'Un producto cambió de precio o ya no está disponible. Actualiza el catálogo.' USING ERRCODE='22023';
   END IF;
   subtotal_calculado:=subtotal_calculado+fila.precio*cantidad;
   lineas:=lineas||jsonb_build_array(jsonb_build_object(
    'variante_id',fila.variante_id,'producto_id',fila.producto_id,'nombre',fila.nombre,
    'presentacion',fila.presentacion,'cantidad',cantidad,'precio',fila.precio,
    'ml',fila.mililitros,'stock_ml',fila.stock_ml,'stock_completo',fila.stock_completo,
    'total',fila.precio*cantidad));
 END LOOP;
 -- Comprobar consumo conjunto de ml y unidades; no reservar ni descontar aquí.
 FOR consume IN SELECT x->>'producto_id' as producto,
   sum(CASE WHEN x->>'ml' IS NOT NULL THEN (x->>'ml')::int*(x->>'cantidad')::int ELSE 0 END) AS ml,
   sum(CASE WHEN x->>'ml' IS NULL THEN (x->>'cantidad')::int ELSE 0 END) AS unidades,
   min((x->>'stock_ml')::int) AS stock_ml, min((x->>'stock_completo')::int) AS stock_completo
   FROM jsonb_array_elements(lineas) x GROUP BY x->>'producto_id'
 LOOP
   IF (consume.stock_ml IS NOT NULL AND consume.ml>consume.stock_ml)
      OR (consume.stock_completo IS NOT NULL AND consume.unidades>consume.stock_completo)
   THEN RAISE EXCEPTION 'No hay stock suficiente. Actualiza el catálogo.' USING ERRCODE='22023'; END IF;
 END LOOP;
 INSERT INTO public.pedidos(idempotencia,nombre,apellidos,celular,ciudad,direccion,tipo_entrega,
  subtotal,envio_confirmado,autorizacion_datos_en,politica_version)
 VALUES(p_idempotencia,trim(p_cliente->>'nombre'),trim(p_cliente->>'apellidos'),telefono,
  trim(p_cliente->>'ciudad'),trim(p_cliente->>'direccion'),'domicilio',subtotal_calculado,
  lower(trim(p_cliente->>'ciudad'))='tunja',now(),'2026-12-23-v1')
 RETURNING * INTO ped;
 INSERT INTO public.detalle_pedido(pedido_id,variante_id,nombre_producto,presentacion,cantidad,precio_unitario)
 SELECT ped.id,(x->>'variante_id')::uuid,x->>'nombre',x->>'presentacion',
 (x->>'cantidad')::int,(x->>'precio')::bigint FROM jsonb_array_elements(lineas) x;
 RETURN jsonb_build_object('codigo',ped.codigo,'total',ped.total,'envio_confirmado',ped.envio_confirmado,
 'duplicado',false,'items',(SELECT jsonb_agg(jsonb_build_object('nombre',x->>'nombre',
 'presentacion',x->>'presentacion','cantidad',(x->>'cantidad')::int,'total',(x->>'total')::bigint))
 FROM jsonb_array_elements(lineas) x));
END;
$$;
REVOKE ALL ON FUNCTION public.registrar_pedido_sublivo(uuid,jsonb,jsonb,text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.registrar_pedido_sublivo(uuid,jsonb,jsonb,text) TO service_role;

-- Ajustar envío/descuento antes de confirmar pago. No permite modificar subtotales ni detalles.
CREATE OR REPLACE FUNCTION public.ajustar_pedido_sublivo(p_id uuid,p_envio bigint,p_descuento bigint)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=''
AS $$
BEGIN
 IF NOT privado.es_admin() THEN RAISE EXCEPTION 'Acceso denegado' USING ERRCODE='42501'; END IF;
 IF p_envio IS NULL OR p_descuento IS NULL OR p_envio<0 OR p_descuento<0 THEN
   RAISE EXCEPTION 'Valores inválidos' USING ERRCODE='22023'; END IF;
 UPDATE public.pedidos SET envio=p_envio,descuento=p_descuento,envio_confirmado=true
 WHERE id=p_id AND estado_pago='pendiente' AND NOT cancelado AND p_descuento<=subtotal+p_envio;
 IF NOT FOUND THEN RAISE EXCEPTION 'No se puede modificar el pedido'; END IF;
END;
$$;
REVOKE ALL ON FUNCTION public.ajustar_pedido_sublivo(uuid,bigint,bigint) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.ajustar_pedido_sublivo(uuid,bigint,bigint) TO authenticated;

-- No confirmar pagos sin haber definido el envío.
CREATE OR REPLACE FUNCTION privado.validar_pago_sublivo() RETURNS trigger
LANGUAGE plpgsql SET search_path='' AS $$
BEGIN
 IF NEW.estado_pago='pagado' AND NOT NEW.envio_confirmado THEN
  RAISE EXCEPTION 'Primero confirma el costo del envío.';
 END IF;
 IF OLD.cancelado AND (NEW.estado_pago IS DISTINCT FROM OLD.estado_pago
  OR NEW.estado_entrega IS DISTINCT FROM OLD.estado_entrega) THEN
  RAISE EXCEPTION 'El pedido está cancelado.';
 END IF;
 IF NEW.cancelado AND NOT OLD.cancelado AND
  (OLD.estado_pago='pagado' OR OLD.estado_entrega='entregado') THEN
  RAISE EXCEPTION 'No se cancela un pedido pagado o entregado sin resolverlo primero.';
 END IF;
 RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS validar_pago_sublivo ON public.pedidos;
CREATE TRIGGER validar_pago_sublivo BEFORE UPDATE ON public.pedidos
FOR EACH ROW EXECUTE FUNCTION privado.validar_pago_sublivo();
REVOKE ALL ON FUNCTION privado.validar_pago_sublivo() FROM PUBLIC,anon,authenticated;

-- Guardado atómico de productos y sus variantes con RLS del administrador.
CREATE OR REPLACE FUNCTION public.guardar_producto_sublivo(p_id uuid,p_producto jsonb,p_variantes jsonb)
RETURNS uuid LANGUAGE plpgsql SECURITY INVOKER SET search_path=''
AS $$
DECLARE pid uuid; v jsonb;
BEGIN
 IF NOT privado.es_admin() THEN RAISE EXCEPTION 'Acceso denegado' USING ERRCODE='42501'; END IF;
 IF jsonb_typeof(p_variantes) IS DISTINCT FROM 'array' THEN RAISE EXCEPTION 'Presentaciones inválidas'; END IF;
 IF jsonb_array_length(p_variantes) NOT BETWEEN 1 AND 4 THEN RAISE EXCEPTION 'Presentaciones inválidas'; END IF;
 IF length(trim(coalesce(p_producto->>'nombre',''))) NOT BETWEEN 1 AND 150
 OR length(trim(coalesce(p_producto->>'marca',''))) NOT BETWEEN 1 AND 150
 THEN RAISE EXCEPTION 'Nombre o marca inválidos'; END IF;
 IF p_id IS NULL THEN
  INSERT INTO public.productos(codigo,nombre,marca,genero,categoria,descripcion,linea,concentracion,familia_olfativa,
   imagen_url,stock_ml,stock_completo,visible,favorito,precio_original,color_liquido,color_tapa,foto_ajustada)
  VALUES(nullif(p_producto->>'codigo',''),trim(p_producto->>'nombre'),trim(p_producto->>'marca'),
   p_producto->>'genero',p_producto->>'categoria',p_producto->>'descripcion',p_producto->>'linea',
   p_producto->>'concentracion',p_producto->>'familia_olfativa',nullif(p_producto->>'imagen_url',''),
   (p_producto->>'stock_ml')::int,(p_producto->>'stock_completo')::int,
   (p_producto->>'visible')::boolean,(p_producto->>'favorito')::boolean,(p_producto->>'precio_original')::bigint,
   p_producto->>'color_liquido',p_producto->>'color_tapa',coalesce((p_producto->>'foto_ajustada')::boolean,false))
  RETURNING id INTO pid;
 ELSE
  UPDATE public.productos SET codigo=nullif(p_producto->>'codigo',''),nombre=trim(p_producto->>'nombre'),
   marca=trim(p_producto->>'marca'),genero=p_producto->>'genero',descripcion=p_producto->>'descripcion',
   linea=p_producto->>'linea',concentracion=p_producto->>'concentracion',familia_olfativa=p_producto->>'familia_olfativa',
   imagen_url=nullif(p_producto->>'imagen_url',''),stock_ml=(p_producto->>'stock_ml')::int,
   stock_completo=(p_producto->>'stock_completo')::int,visible=(p_producto->>'visible')::boolean,
   favorito=(p_producto->>'favorito')::boolean,precio_original=(p_producto->>'precio_original')::bigint,
   color_liquido=p_producto->>'color_liquido',color_tapa=p_producto->>'color_tapa',
   foto_ajustada=coalesce((p_producto->>'foto_ajustada')::boolean,false)
   WHERE id=p_id AND NOT eliminado AND categoria=p_producto->>'categoria' RETURNING id INTO pid;
  IF NOT FOUND THEN RAISE EXCEPTION 'Producto inexistente o categoría modificada'; END IF;
 END IF;
 UPDATE public.variantes SET disponible=false WHERE producto_id=pid;
 FOR v IN SELECT value FROM jsonb_array_elements(p_variantes) LOOP
  IF (p_producto->>'categoria'='replica' AND v->>'presentacion'<>'Completo')
   OR (p_producto->>'categoria'='decant' AND v->>'presentacion' NOT IN ('5 ml','10 ml','15 ml','Completo'))
   OR ((v->>'disponible')::boolean AND (v->>'precio')::bigint<=0)
  THEN RAISE EXCEPTION 'Presentación o precio inválido'; END IF;
  INSERT INTO public.variantes(producto_id,presentacion,mililitros,precio,disponible)
  VALUES(pid,v->>'presentacion',CASE v->>'presentacion' WHEN '5 ml' THEN 5 WHEN '10 ml' THEN 10 WHEN '15 ml' THEN 15 ELSE NULL END,
   (v->>'precio')::bigint,(v->>'disponible')::boolean)
  ON CONFLICT(producto_id,presentacion) DO UPDATE SET precio=EXCLUDED.precio,
    mililitros=EXCLUDED.mililitros,disponible=EXCLUDED.disponible;
 END LOOP;
 RETURN pid;
END;
$$;
REVOKE ALL ON FUNCTION public.guardar_producto_sublivo(uuid,jsonb,jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.guardar_producto_sublivo(uuid,jsonb,jsonb) TO authenticated;
COMMIT;
