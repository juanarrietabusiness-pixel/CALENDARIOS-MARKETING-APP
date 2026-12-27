# Que una empresa cree contenido fiel por su cuenta (2026-12-27)

Apuntes de Juan cruzados con el código. Decisiones suyas:

- **Vale para los dos lados.** Lo que Juan hace por un cliente (Baby Caleb) lo hace un negocio por sí mismo, con la
  misma pantalla; nada de esto es «sólo del cliente».
- **Lo esencial** existe para que al crear nada falte ni se invente.
- **Productos** como los lleva la agencia: fotos correctas, precio e información, fáciles de agregar; cada dato, público
  o privado. **Stock opcional**, escrito en el calendario (sin Odoo): no planear contenido de lo que se acabó y priorizar
  lo que está por acabarse.
- **Planear sin repetir preguntas.**
- **Tendencias del rubro** de cada empresa, también para Juan, para recrearlas con la marca y el estilo de la empresa.
- **Pauta:** contenido centrado en ventas que sirva de anuncio y se monte desde el calendario. Propuesta: un solo
  mecanismo (la etiqueta «para pauta» de la publicación) con dos entradas: marcar piezas al planear el mes y «Campaña
  de un producto». Juan aún no lo ha decidido.

## Qué había y qué no

| Tema | Antes |
|---|---|
| Formulario de inicio | Uno de 60 preguntas para clientes de agencia, que sólo lee Claude (`ver_formulario`); no entra en lo que se crea |
| Productos | Un catálogo completo (fotos, precio, oferta, disponibilidad) pero escondido en el estudio de mercado; sin público/privado ni detalle |
| Tú o usted, objetivo, si se graba, qué no decir | Preguntas del formulario largo; ningún motor las leía |
| Estilos, voz, Drive, fechas especiales | Ya estaban, también para el negocio |
| Planear | Dice cuánto, pregunta lo especial, enseña el plan y una muestra (en el mes). Repite preguntas; no propone formatos por resultados; no pregunta estilo ni material extra |
| Lo mejor / competencia | De la agencia; el negocio sólo por su Claude. Sin tendencias por rubro |
| UGC: sacar el guion y recrear | De la agencia |
| Plan de anuncios | De la agencia; para empresas espera a Meta |

## Entregas

1. **Lo esencial de la marca** — HECHA. `clients.esencial` (0102), ocho pasos cortos (`src/lib/esencialMarca.js`,
   `EsencialMarca.jsx`): contacto y redes, qué vende, objetivo, tú o usted y lo que no se dice, si se graba, imagen
   propia o nueva, cuentas que mira. Al guardar sale una PAUTA del cerebro (`worker/lib/esencial.js`), que el manual de
   pieza y la IA ya cumplen siempre. Al terminar ofrece el estudio de mercado (no lo lanza solo: gasta créditos).
   Sin hacer aquí: que Claude la llene por herramienta (va con la entrega 3) y que las cuentas pasen solas a
   «competencia» (va con la 4).
2. **Productos** — HECHA. OJO: el catálogo YA existía (dentro de Cerebro → Estudio de mercado), con fotos, precio,
   oferta y disponibilidad en cuatro niveles (mucho, normal, poco, agotado: lo agotado no sale en el plan y lo que hay
   poco va en la primera mitad del mes). Lo nuevo: una pantalla propia y por tarjetas (`Productos.jsx`: Marca →
   Negocio → Productos; en un negocio, «Mis productos y servicios»), el **detalle** de cada producto, el **precio que
   no se publica** (la IA lo sabe y no lo escribe; la revisión del mes señala la pieza que lo escriba) y la **nota
   privada** (nunca llega a la IA). «¿Cuánto hay?» está siempre a la vista y enciende el inventario solo. Sigue el tope
   de 30 productos: la lista entera la lee la IA cada vez que escribe.
3. **Planear sin repetir preguntas** — HECHA. `plan_semanal` (por donde empieza todo plan, en la agencia y en un
   negocio) contesta además «YA SE SABE» y «PREGUNTA SÓLO ESTO» (`src/lib/preguntasPlan.js`): junta lo esencial, el
   plan semanal, los estilos escogidos por pieza, los productos (agotados y los que se acaban) y Drive; pregunta sólo
   lo que falta y lo que cambia cada vez (algo especial, material nuevo). Lo que la persona contesta se guarda con
   `respuestas` en la misma herramienta (va a «Lo esencial» y a su pauta). Paso nuevo en lo esencial: «Cómo planeamos»
   (una semana a la vez o el mes completo). Quien dijo «no me grabo» empieza con reels animados
   (`semanaSegunEsencial`). Las guías del negocio (`recetasNegocio.js`) ya no traen las preguntas fijas de antes.
   Sin probar con un Claude real: lo comprobado es lo que la herramienta contesta y guarda.
4. **Tendencias del rubro y recrear** — HECHA. Casi todo existía para la agencia (las cuentas que mira cada cliente,
   las palabras de tendencia de TikTok, «Lo mejor» por formato y «Recrear» con guion para grabar): faltaba que el
   negocio lo tuviera. Ahora: pestaña y menú **«Ideas»** en modo negocio («Lo que funciona en tu rubro»: sus cuentas,
   sus temas, filtro por formato, recrear); el **rubro** y lo que más vende salen como temas sugeridos a un toque (también
   en la agencia); las cuentas que escribió en «Lo esencial» pasan solas a sus cuentas de referencia (sólo se añaden); la
   guía «Recrear lo que funciona en mi rubro» para su Claude. Los créditos de Scrape Creators son de la plataforma: en
   una empresa «Actualizar» también respeta su tope semanal (10 por defecto) y hay una función nueva en /plataforma →
   Funciones, **«Tendencias de su rubro»**, que al apagarse esconde los temas, niega guardarlos y los saca de la cola.
   Nace ENCENDIDA (como toda función nueva). Sin probar contra Scrape Creators ni Instagram reales.
5. **Contenido para pauta.** *Hecha.* Decisión de Juan (2026-12-27): **las dos entradas, un solo mecanismo**
   (`post.pauta`, que ya existía: el caption se escribe como anuncio y lleva sus textos de anuncio aparte).
   - **Al planear** la semana o el mes, lo de venta sale marcado solo (`pautaDelPlan`, de antes). Lo nuevo: una
     empresa ya no necesita cuenta publicitaria conectada para que salga. Manda lo que dijo en «Lo esencial» → «Qué
     buscas» → **«¿Pagas anuncios en Facebook o Instagram?»** (`esencial.pauta`: sí / no); sin respuesta, lo de antes
     (sólo con cuenta). Con los anuncios apagados en /plataforma, nunca. Claude lo pregunta una vez
     (`respuestas.pauta`).
   - **Campaña de un producto** (`CampanaProducto.jsx`, en el menú del mes —agencia y negocio— y en el inicio del
     negocio; `src/lib/campanaProducto.js`, `ponerCampana` en `worker/lib/planear.js`, `POST /api/planear/<c>` con
     `campana`): se escoge el producto (del catálogo o escrito), cómo se hace el video y la oferta, y quedan TRES
     publicaciones «Va a pauta», una por etapa (gente nueva: reel · quien compara: carrusel · quien decide: post), en
     los próximos días libres, vacías y con su producto. Por Claude: `campana_de_producto` (en el conector corto,
     `plan` con `campana`), que sin `poner` sólo enseña.
   - **La guía de montaje** (`src/lib/guiaMontaje.js`): los pasos para montarla en el Administrador de anuncios, en
     simple y con palabras propias, según el destino (WhatsApp o web). Sale al terminar la campaña, la devuelve la
     herramienta y está en cada publicación que va a pauta («Se va a pautar» → «Cómo montarlo en Meta»).
   - **Lo que NO hace:** montar nada en Meta. Que un negocio lo monte desde el calendario depende de la aprobación de
     la app en Meta (Fase 4 de `propuesta-calendario-para-empresas.md`); la agencia sigue con Anuncios → Crear. No
     dice cuánto gastar: eso sale de los números del negocio. Sin probar con un Claude real ni contra Meta.
