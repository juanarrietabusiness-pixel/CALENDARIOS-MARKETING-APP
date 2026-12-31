# Trampas conocidas · Anuncios, campañas y el negocio

**Qué cubre:** El curso de campañas, el plan de campañas, la revisión 3Q, lo que va a pauta, el número mágico, los números del negocio, las ventas, WhatsApp, el estudio de mercado y el catálogo.

**Cuándo leerlo:** Antes de tocar `src/lib/planCiclo.js`, `tresQ.js`, `numerosNegocio.js`, `estudioMercado.js` o Anuncios.

Cada entrada es algo que ya pasó o que no se ve leyendo el código. Van en el orden en que se escribieron: si dos se
contradicen, manda la de más abajo (la más nueva). Una trampa nueva de esta área va AL FINAL de este archivo.

- **El estudio de mercado: catálogo, estudio y competencia, por cliente** (`mercado_clientes`, 0034; lo puro
  en `src/lib/estudioMercado.js`, lo que toca base/IA/Drive en `worker/lib/mercado.js`). Va en su TABLA y no
  en `clients`: pesa decenas de miles de caracteres y `clients` viaja entero en cada carga y cada aviso.
  · **Un precio sale del CATÁLOGO.** Se guarda además como nota de CIFRAS del cerebro («Productos y
  servicios», `origen: "mercado"`), que la IA lee SIEMPRE que escribe. Con `origen: "ia"` la renovación de
  la ficha técnica la borraría: `prepararFicha` reemplaza las cifras que son suyas.
  · **El estudio va POR PASOS** —lo general y luego un producto por llamada— y cada paso se guarda en el
  BORRADOR: con búsqueda web y razonamiento una llamada tarda minutos, y diez servicios no caben en una.
  Cerrar la pestaña a mitad no pierde nada; «Continuar» sigue. Nada pasa a vigente sin «Aprobar».
  · **La búsqueda web va por `llamarIA(…, { herramientas })`** (worker/lib/cerebro/ia.js): reanuda los
  `pause_turn`, junta el texto de todos los turnos, suma las búsquedas al consumo y, si la cuenta no la tiene
  activada, sigue sin ella con aviso. Cualquier llamada nueva con búsqueda debe ir por ahí.
  · **La competencia es INTERNA** en el cerebro (la nota «competencia» del estudio y cada referencia): la ven
  el equipo y el asistente; un caption que nombre a la competencia sería un error.
  · **Aprobar escribe primero el cerebro y la fila; Drive, después y sin poder tumbar nada** (sin carpeta o sin
  Drive conectado, se aprueba igual y se avisa). El documento es un HTML que Drive convierte en Google Docs.
  · **Las referencias se suben a la galería del Estudio** (carpeta «Competencia») y la IA MIRA la captura. La
  API de Meta no da los anuncios comerciales de Panamá: la pantalla abre la Biblioteca web con la búsqueda.
  · **Una referencia puede ser un VIDEO** (anuncio u orgánico de TikTok o Reels, `medio`/`origen`): la galería
  acepta videos MP4/MOV/WebM hasta 50 MB, y lo ve GEMINI (Claude no recibe video) por `worker/lib/geminiVideo.js`,
  la misma subida a su Files API que usa el análisis del asistente (`worker/rutas/video.js`). Devuelve además la
  ESTRUCTURA tramo a tramo (`limpiarEstructura`, `estructuraATexto`). Descargar de TikTok lo hace la persona: no
  hay API para eso y rastrearlo va contra sus reglas.
  · **De una referencia a algo nuestro:** «Adaptar a la marca» (`POST …/referencias/<id>/adaptar`, no guarda)
  escribe un guion con la misma forma para un producto del catálogo; «Recrear con mi marca» (captura) y «Seguir
  este video con mi marca» abren el Estudio con la referencia puesta y un pedido armado SIN IA
  (`ideaParaRecrear`, `ideaParaSeguirVideo`). En «Planificar mes», un reel o carrusel puede llevar «Estructura del
  guion: como el video de…» (`post.estructuraRef`, el texto; el motor lo lee en los modos «plan» y «campos»).
  · **El Estudio ofrece los ganchos del estudio** con el preset de anuncio (`angulos` en GET /api/estudio):
  la idea pide el gancho y el precio EXACTOS del catálogo. El kit de marca lee el estudio aprobado.
  · **Los siete elementos** son genéricos (`ELEMENTOS_MERCADO`); si la agencia usa otros nombres, se cambian
  ahí. Los marcos (niveles de Schwartz, deseos de Reiss) son públicos.
- **El inventario del catálogo es un interruptor POR CLIENTE, apagado** (`mercado_clientes.inventario`, 0036; los
  campos `stock`, `stockNota`, `ofertaHasta` y `diferenciador` van dentro del JSON del catálogo). Apagado no existe
  para nadie: `productosParaPlan(catalogo, false)` los borra y `catalogoATexto` no los nombra. Encendido: lo agotado
  no entra al plan y la nota de cifras lo nombra APARTE con «no se anuncia» (otra nota del cerebro puede hablar de
  él); la oferta lleva «válida hasta…»; a la IA sólo le llega la escasez («poca», sin cifras) — `stockNota` es de la
  agencia. La rotación de la matriz es `ordenDeProductos()` (pilares.js): reparto ponderado (mucho 3, normal y poco
  2) y lo que tiene POCO sólo en la primera mitad del mes. Con todo sin indicar es la rotación de siempre, en el
  orden del catálogo. El PUT sin `inventario` booleano deja el interruptor como estaba.
- **El informe lleva los anuncios del mes, TODOS** (`anunciosDelMes` en
  `worker/lib/informes.js`): si el cliente tiene cuenta publicitaria
  asignada, lee el total y las campañas de esa cuenta en el mes —también
  las creadas en el Administrador de anuncios, que la app no conoce—, tres
  llamadas a Meta, sólo lectura. Las cifras salen de Meta
  (`resumenAnunciosDelMes()`, pura) y se congelan como las demás; la IA
  escribe `analisis.anuncios` (resumen y recomendaciones de pauta) y se le
  pide comparar costo por resultado DENTRO del mismo objetivo. Nunca tumba el
  informe: sin cuenta no hay sección; sin `ads_read` o con un error de Meta
  queda `contenido.avisos`, que ve la agencia en la vista previa y NO el
  cliente (`informePorTestigo` sólo devuelve cifras y análisis). El mes en
  curso también se puede generar a mano, para ver cómo van los anuncios.
- **Anuncios de Meta: nada nace activo, y activar es del SERVIDOR.** Los
  cuerpos de campaña, conjunto y anuncio salen de `src/lib/anuncios.js` y
  fijan `status: PAUSED` sin aceptar otro valor (`ESTADO_AL_CREAR`); activar
  exige papel de administrador (403, comprobado ANTES de leer nada) y
  `confirmado: true` —el booleano— (409 con el presupuesto y las fechas, que
  es lo que enseña el diálogo). Un asistente o una petición a mano no se lo
  saltan. Activar enciende anuncio y conjunto creados desde la app y la
  campaña la ÚLTIMA (es el interruptor); pausar sólo toca la campaña. Cosas
  que no se ven en la pantalla:
  · **Los permisos de anuncios (`ads_read`, `ads_management`) tienen App
  Review y NO van en `PERMISOS_META`:** romperían «Conectar Meta» si Meta no
  los aprueba. Se piden con `?para=anuncios` en el mismo OAuth
  (`PERMISOS_EXTRA_META` (meta.js)), que vuelve a /campanas; con el inicio de sesión para
  empresas hace falta su propia configuración, `META_CONFIG_ID_ANUNCIOS`.
  · **El presupuesto va en unidades MENORES de la moneda de la cuenta**, y
  las monedas sin decimales (COP, CLP, JPY…) no se multiplican por cien:
  `aMenores()`. El gasto de /insights, en cambio, ya llega en unidades mayores.
  · **Obligatorios de la API actual:** `special_ad_categories` (vacío si no
  se declara), `is_adset_budget_sharing_enabled: false` (el presupuesto va en
  el conjunto; sin el campo, 100/4834011), `bid_strategy` en el conjunto y
  `targeting_automation.advantage_audience: 0` (desde la v23; con 0 el público
  es exactamente el escogido). El creativo usa `instagram_user_id`, no
  `instagram_actor_id`. Con categoría especial, Meta exige todas las edades,
  los dos sexos y radios de 25 km o más: lo valida `validarBorrador()`, la
  MISMA función en el asistente y antes de crear.
  · **El medio se sube al ESCOGERLO, no al crear:** imagen a /adimages por
  partes desde R2 (hash); video a /advideos con `file_url`, la dirección
  firmada de siempre, así Meta lo descarga y el Worker no lo carga ni lo
  trocea. Meta lo procesa después: el asistente pregunta cada 4 s y no deja
  crear hasta que esté listo, y el servidor lo comprueba otra vez (409).
  · **Si la creación falla a medias se borra la campaña** (con sus hijos):
  en pausa no gasta, pero una campaña huérfana en la cuenta del cliente
  confunde. Si el Worker muere entre medias, queda en pausa —lo seguro—.
  · **Una campaña sólo se lee o se toca si es de la cuenta del cliente**
  (`account_id`): el id lo manda el navegador.
  · **Las cifras del total no son la suma de los días:** el alcance no se
  suma, así que /insights se pide dos veces (total y `time_increment=1`).
  · **Una campaña son hasta 3 CONJUNTOS (públicos) y hasta 6 ANUNCIOS, que van en todos** (`normalizarBorrador`,
  `MAX_CONJUNTOS`, `MAX_ANUNCIOS`): la receta de la agencia para ventas es intereses + Advantage+ + similares, con
  4 a 6 piezas. Cada conjunto lleva su presupuesto; las fechas son de la campaña. Se crea UN creativo por anuncio y se
  REUSA en cada conjunto (conjuntos × anuncios = anuncios de Meta, hasta 18; 28 llamadas en el peor caso, dentro de
  las 50). Todos los ids van en `campanas_anuncios.ids` (0038): activar enciende todos los anuncios, todos los
  conjuntos y la campaña la ÚLTIMA. Un borrador con la forma de antes (`presupuesto`, `publico`, `anuncio`) se lee
  como un conjunto y un anuncio: lo guardado y los tests de antes siguen valiendo.
  · **A WhatsApp** (`destino: "whatsapp"`, sólo con Ventas, Interacción o Tráfico): el conjunto va con
  `destination_type: WHATSAPP` y `optimization_goal: CONVERSATIONS` (tráfico: `LINK_CLICKS`) y `promoted_object:
  { page_id }` —el número es el que la página tiene conectado, eso se hace UNA vez en el Administrador—; el creativo,
  con el botón `WHATSAPP_MESSAGE` y `ENLACE_WHATSAPP`. Sin píxel. El resultado en /insights es
  `ACCION_MENSAJE` (conversación empezada), que cuenta en Interacción y en Ventas (detrás de las compras).
  · **Los públicos:** intereses → `flexible_spec` (buscados en `/search?type=adinterest`); Advantage+ →
  `advantage_audience: 1`, edad mínima ≤ 25 y máxima 65, los intereses como sugerencia; similares →
  `custom_audiences` (de `/act/customaudiences`; «Crear similar» hace un LOOKALIKE del 1 % de un público de la cuenta,
  que no gasta nada). Con categoría especial, nada de similares.
  · **El carrusel** es `link_data.child_attachments`: de 2 a 10 tarjetas, SÓLO imágenes, cada una con su título y
  descripción (y su enlace en la web; si no, el del anuncio).
  · **Nada de esto se ha probado contra la Marketing API real** (sin cuenta
  publicitaria de pruebas): los tests hablan con un `fetch` de mentira que
  contesta como la documentación. Lo primero con una cuenta real es una
  campaña de Tráfico de 1 $ al día, mirada en el Administrador de anuncios
  antes de activarla; luego una de Ventas a WhatsApp con dos públicos.
- **El estratega de campañas** (`src/lib/estratega.js`, `worker/lib/estratega.js`, `/api/anuncios/estratega`,
  `anuncios/Estratega.jsx`). Lo que hacía el bot de Felipe, con lo que la aplicación ya sabe: el cerebro del cliente
  CON lo interno (`para: "chat"`: los márgenes sirven para las cuentas y esto sólo lo ve la agencia), el catálogo, el
  estudio de mercado (los 7 elementos del producto, si están) y las campañas ya creadas. Para un producto que no está
  en el catálogo o alguien que no es cliente, con lo que se escriba, y saca las 7 maletas (los 7 elementos del estudio).
  · **Las CUENTAS las hace el código, no la IA** (`economia`, `escenarios`): con precio, margen y cuántos de cada 100
  compran sale el costo máximo por resultado (punto de equilibrio) y el que deja ganar (la mitad); la IA sólo estima
  cuánto cuesta un resultado en ese rubro (conservador, esperado, optimista). Un número del plan no contradice a otro.
  · **El manual de la agencia va DELANTE de todo** en el pedido (`ajustes_espacio.manual_campanas`, 0039): reglas,
  nomenclatura (`{cliente} · {objetivo} · …`, la rellena `nombreConPlantilla` y quita lo vacío con su separador) y
  la tasa de cierre por defecto. Lo cambian admin y editores sin clientes asignados; un colaborador no arma planes de
  fuera.
  · **Del plan a «Nueva campaña»:** `planABorrador` da la forma de varios conjuntos y anuncios SIN medios; los
  intereses llegan como palabras (`sugeridos`) y se buscan en Meta desde el asistente («Buscar todos en Meta»: el
  primero que encuentre de cada uno; los que no existen, se dicen). La pieza sugerida se ve en cada anuncio.
  · **«Pegar el plan de otro bot»** lo pasa a esta forma conservando sus decisiones. Los planes se guardan en
  `planes_campana` (0039; `client_id` vacío para alguien de fuera, como las auditorías).
  · No toca Meta: no hace falta cuenta publicitaria para planear. Lo de fuera se puede «Guardar como cliente» (con su
  producto en el catálogo) o copiar como texto.
- **El diagnóstico de las campañas activas son REGLAS, no la IA** (`src/lib/diagnostico.js`, `POST
  /api/anuncios/clientes/<c>/diagnostico`). Últimos 7 días frente a 30 y al costo aceptable por resultado (el del
  estratega; vacío, el promedio del mes de cada campaña): apagar (el doble de lo aceptable gastado sin resultados, o
  cada resultado a más de 1,5 veces), revisar (activo sin gastar), renovar (un anuncio con frecuencia ≥ 3 o el CTR
  un 30 % abajo), vigilar (el costo sube un 30 %), escalar (≤ 70 % de lo aceptable: +20 %, más reinicia el
  aprendizaje) y duplicar (funciona pero la frecuencia pasa de 2,5: otro público). La IA sólo lo explica si se marca
  (función «diagnóstico de campañas»), con la orden de no inventar cifras; si falla, las reglas siguen.
  · **Leer cuesta 2 + 4 llamadas por campaña activa** (hasta seis): Meta no da dos rangos en un mismo campo, así que
  conjuntos y anuncios se piden con 30 días y otra vez sólo con el id y 7 días. Pide `frequency` (`CAMPOS_DIAGNOSTICO`).
  · **Nada cambia solo:** «Apagar» pausa ESE conjunto o anuncio (cualquiera que escriba); «Subir a…» cambia el
  `daily_budget` de un conjunto y es como activar: administrador (403 antes de leer nada) y `confirmado: true` (409
  con «De X a Y al día»). Un conjunto sin presupuesto propio (lo lleva la campaña) no se toca desde aquí. Todo id se
  comprueba de la cuenta del cliente (`objetoDeLaCuenta`). Se apunta en el historial: 0040 reconstruye
  `historial_anuncios` para admitir «presupuesto» y «publico» (el CHECK no se cambia en SQLite).
- **El informe de anuncios va APARTE del de redes** (`src/lib/informeAnuncios.js`, `worker/lib/informeAnuncios.js`,
  `informes_anuncios` y `anuncios_clientes`, 0041). El de redes conserva su resumen de la pauta; éste es el que se le
  manda al cliente de su publicidad: cuatro cifras grandes con el mes anterior, «Lo que logramos», el día a día, los
  tres mejores anuncios con su imagen, cada campaña —también las del Administrador de anuncios— y lo del mes que viene.
  · **Las cifras las calcula el código y se congelan;** la IA (función «informe de anuncios») sólo escribe con ellas
  delante. Si falla, el informe sale igual con `avisos` (los ve la agencia, nunca el cliente).
  · **Los resultados grandes son los del objetivo que más invirtió** (`otrosObjetivos` lo dice): sumar conversaciones
  de WhatsApp con clics bajo una sola etiqueta sería mentir. Un test lo cazó: la primera versión sumaba todo.
  · **«Enseñar el costo por resultado»:** por cliente (el valor de partida) y por informe (el que vale). Apagado,
  `informeAnunciosPorTestigo` lo QUITA con `sinCosto()`: esconderlo en la pantalla dejaría la cifra en el JSON del
  enlace. A la IA se le pide no nombrarlo; si se apaga DESPUÉS de generar, el diálogo avisa de que el texto pudo
  nombrarlo (`costoEnAnalisis`) y conviene regenerar.
  · **Las imágenes de los mejores se incrustan** (data:, ≤ 250 kB cada una, sólo de `fbcdn.net`/`cdninstagram.com`):
  el enlace del cliente no tiene sesión para el proxy de miniaturas y lo del CDN de Meta caduca.
  · **Nueve llamadas a Meta como mucho**, sólo lectura: cabe en una vuelta del cron.
  · **El automático** (interruptor por cliente, apagado) sale del día 1 al 5 desde las 9:00, uno por vuelta, detrás del
  informe de redes, y como BORRADOR: no se comparte solo. La fila se escribe ANTES de nada que pueda fallar: un fallo
  sin fila (Meta desconectado) lo reintentaría cada minuto cinco días seguidos.
  · **Imprimir desde un diálogo:** el `backdrop-filter` del `.overlay` lo convierte en el bloque contenedor del
  informe absoluto, y el PDF empezaba debajo de toda la página. `InformeVista.css` lo quita al imprimir (también
  arregla el informe de redes, que tenía lo mismo).
  · **Nada de esto se ha probado contra Meta:** los tests hablan con un `fetch` de mentira.
- **El curso de campañas cambió tres vocabularios, y ninguna fila se reescribió** (`src/lib/cicloVentas.js`, `embudo.js`,
  `estudioMercado.js`, `estratega.js`). Lo guardado sigue con los ids de antes y se ENTIENDE al leerlo:
  · **Las etapas.** `opciones.estrategia.etapas` de los calendarios (atraer, considerar, convertir, fidelizar) y el `embudo`
  de `planes_campana` (frío, tibio, caliente) pasan por `idEtapaCiclo`, en `limpiarEstrategia`, `semanasConEtapa`,
  `EtapaSemana` y `leerPlan`. El estratega abre un plan guardado pasándolo por `leerPlan`. Si alguien vuelve a indexar con
  `ETAPAS[x].nombre` sin el alias, un borrador viejo del navegador revienta «Planificar mes».
  · **Las maletas.** Un estudio aprobado con cliente, dolor, deseo, alternativas, diferenciador y confianza se lee con
  `elementosConAlias`: «confianza» se parte por frases entre testimonios y garantía, y si no nombra garantía, la garantía queda
  vacía y el semáforo la pone en rojo, a propósito. «Deseo» y «alternativas» no son maletas: quedan en `extra` del producto,
  se ven y van en su nota del cerebro.
  · **Las tácticas.** Las tres nuevas (reciprocidad, empatía, micro-compromiso) van AL FINAL de `TACTICAS`, para que lo
  guardado en `post.tactica` siga valiendo.
  · **La tabla del ciclo por negocio no se importa de `cicloVentas.js`, sino de `cicloNegocio.js`.** `cicloVentas.js` va en la
  carga inicial y rollup reparte por MÓDULO: reexportada, la primera pantalla diferida que la usara metía unos 3 kB
  comprimidos en el arranque, sin que saltara ningún tope. Lo vigila `rendimiento.bundle.test.js`. Por eso lo deducido es DATO
  y se arma al pedirlo (`baseDe`).
  · **Los tipos de arte (`kit.tiposArte`) NO van en `bloqueDeMarca`.** Ése llega en cada pieza al motor de imagen; esto es para
  quien diseña: va como parámetro aparte del director (`pedidoDeFichas`, `pedidoDeCarrusel`) y del motor de ideas.
  · **«Pedírselo al cliente» usa `aria-disabled`, no `disabled`.** Un botón que se desactiva con el foco encima lo suelta al
  `<body>`, y en el diálogo del estudio Escape dejaba de cerrar. Lo cazó Chromium, no los tests.
- **Los números del negocio usan las cuentas de la agencia, no unas propias, y los tests lo exigen celda a celda**
  (`src/lib/numerosNegocio.js`; Marca → «Números del negocio»; `anuncios_clientes.negocio`, 0069). Los ejemplos de los Excel
  del curso y los valores de deeplook tienen que dar lo mismo. Dos diferencias, a propósito: el % a invertir siempre es
  porcentaje y los clientes potenciales en la web se cuentan sobre las visitas. Cosas que no se ven en la pantalla:
  · **Cada dato guarda su origen** (cliente, agencia, estimado, meta, medida). La IA (`POST …/negocio/proponer`) propone
  ticket, costos, devoluciones y % a invertir siempre como «estimado» y no guarda nada; con todo confirmado ni se la llama.
  · **La fila es la misma que la del informe de anuncios:** el número se escribe con `actualizar` y no con `guardar`, que
  pisaría las otras columnas. Un PUT con `antes` contesta 409 si otra persona guardó entremedias.
  · **Con los fijos dentro, el equilibrio depende del presupuesto:** sin presupuesto escrito se usa lo gastado en Meta en 30
  días (origen «meta») y, si no, la inversión que pide la meta. «Sólo la pauta» con fijos y sin ventas de otros canales
  AVISA (`cargaTodosLosFijos`) y no cambia la cifra.
  · **El simulador se prellena con el CTR único sobre las impresiones** (clics únicos ÷ impresiones), no con el de Meta, que
  va sobre el alcance: si no, el «esperado» duplicaría los clics de verdad.
  · **El diagnóstico usa el número mágico guardado** si nadie teclea otro (`origenCosto`), y el estratega toma de ahí el
  margen efectivo y la tasa de cierre (`deNumeros`).
  · **Lo de Meta es UNA llamada de sólo lectura** (dos si Meta rechaza un campo con #100), y sin cuenta, sin permisos o con
  un error la ficha se abre igual con `avisoMeta`. Nada de esto se ha probado contra Meta ni contra la IA reales.
- **Meta no ve las ventas que se cierran por WhatsApp: las apunta el cliente por su enlace** (`/ventas?t=…`;
  `src/lib/ventasSemana.js`, `worker/lib/ventas.js`, 0070). Cosas que no se ven:
  · **El testigo vive en `anuncios_clientes.testigo_ventas` y se crea UNA vez** (`crearEnlaceDeVentas`, que sólo escribe
  si seguía vacío): regenerarlo mataría el enlace que el cliente guardó en su WhatsApp. La única lectura sin dueño es
  `clienteDeVentasPorTestigo` (publico.js); todo lo demás va por `crearAcceso` del espacio de ese cliente.
  · **Una semana es su LUNES en Panamá** y su fila tiene id fijo (`vs:<cliente>:<lunes>`): guardar dos veces es la misma
  fila. El cliente sólo escribe la semana actual y las dos anteriores; la agencia, ocho. De lunes a miércoles se le
  pregunta por la que acaba de terminar.
  · **La tasa de cierre cruza cada semana de ventas con las conversaciones de la ANTERIOR** (quien escribe el jueves
  compra el lunes), sobre las últimas 4 semanas apuntadas. Por eso la agencia lee de Meta NUEVE semanas para enseñar
  ocho. Con el dato del cliente, cuentan las ventas «de los anuncios»; con más de la mitad cerradas, avisa. Sólo sustituye
  al 5 % con 2 semanas y 20 conversaciones (`tasaParaUsar`).
  · **Una semana sin apuntar NO es cero ventas** (no entra en la tasa), y lo opcional vacío es null («no lo sé»), no 0.
  Las semanas sin pauta sí salen en 0 (`agruparPorSemana` las rellena).
  · **El cliente nunca ve un costo**: su respuesta no lleva gasto, espacio ni quién del equipo escribió (un test busca
  esas palabras). La pauta es la de toda la cuenta publicitaria.
  · **Meta falla callado aquí**: sin cuenta, sin permisos o con un error, las ventas salen igual y `meta.estado` dice por
  qué. **Nada se ha probado contra Meta real.**
- **`TASA_CIERRE_POR_DEFECTO` pasó de 20 a 5** (decisión del curso), pero el Manual de campañas guardaba SIEMPRE la tasa de
  entonces (`limpiarManual` la escribía aunque nadie la escogiera). Un 20 sin la marca `tasaCierreV: 2` se lee como el de
  ahora; lo que se guarda desde entonces lleva la marca, así que un 20 escogido después se respeta.
- **Lo que va a pauta nace escrito como anuncio, porque en el Ads Manager su texto ya no se cambia** (`src/lib/pauta.js`;
  decisiones 8, 9 y 10 de docs/propuesta-curso-campanas.md). El texto principal de un anuncio montado con la publicación
  ES su caption. Cosas que no se ven en la pantalla:
  · **`post.pauta` = { etapa, nivel?, como, auto?, motivo? }** con la etapa del ciclo (`idEtapaCiclo`: «atraer» o «tibio»
  se leen); `como` "" = de las dos formas. **Quitarla deja `pauta: false`**, no la borra: así el asistente del mes no la
  vuelve a proponer. El chip del mes mira `enPauta` (lib/estadoChip.js), la MISMA regla en una línea (un test las compara):
  pauta.js arrastra el estudio de mercado y no puede ir a la carga inicial.
  · **Toda la que va a pauta lleva además `post.anuncio`** (3–5 textos de hasta 600, títulos de 40 cortados en palabra,
  descripción de 30, botón por su id de Meta) para montarla subiendo la pieza. Es un campo más del motor de textos,
  «anuncio», que sólo se pide si va a pauta (`pideCampo` en camposTexto.js: nunca un directo; una historia sí, sin caption).
  «Completar» y el botón del caption lo piden si falta (`camposQueFaltan` de escribirTextos.js, no el de reglasFormato.js).
  · **El motor la escribe con `REGLA_ANUNCIO`** en los modos «campos», «plan» y «publicacion» (worker/lib/estudio/lote.js):
  la etapa en la línea de cada pieza (`lineaPauta` en `lineaDePieza`) y el tipo de negocio y el DESTINO del cliente leídos
  en el servidor de `anuncios_clientes.negocio` (`leerNegocio`, una lectura y sólo si alguna va a pauta; sin números,
  WhatsApp). Los hashtags se recortan a 3 en el servidor aunque la IA traiga más. En «plan», el «anuncio» viene dentro de
  cada idea y se lee aparte (`anunciosDeRespuesta`): `leerProduccion` no lo conoce.
  · **Qué se marca solo** (`sugerirPauta`): las del tipo «Anuncio» y las de la oferta del mes (`offers`/`promoCode`: el tipo
  «Beneficios», el código, una cifra o dos palabras de la oferta). Al poner el plan del asistente del mes salen marcadas con
  `auto` y se dice cuántas; lo que YA estaba en el calendario sólo se propone (con su casilla), nunca se marca sin verse.
  La etapa sugerida va por el nivel: el `decision` de la app es «listo para comprar» (conversión; ver la entrada del número
  mágico).
  · **La revisión de anuncio son REGLAS** (lo que caduca, la primera línea, el llamado a WhatsApp o a la web, más de 3
  hashtags, lo que dice de quien lee, «casi igual a otra de su etapa» por la primera línea o el 60 % de las palabras). Los
  bordes de palabra van con `\p{L}` y no con `\b`: `\b` sólo entiende ASCII y «acné» o «últimas» no casaban. Lo que no se
  arregla solo lo reescribe el motor (`reescribirComoAnuncio`) y se pone sobre la publicación de AHORA.
  · **Nada de esto se ha probado contra la IA real**: los tests usan un `fetch` de mentira.
- **La revisión 3Q LEE el Ads Manager, y por NIVEL, no campaña a campaña** (`src/lib/tresQ.js`, `worker/lib/revision3q.js`,
  0071; Resultados → Anuncios). El diagnóstico de antes eran 2 + 4 llamadas por campaña activa; con tres ventanas pasaba de
  40. Ahora son tres listas de lo encendido y `/act_…/insights` con `level` (campaña, conjunto, anuncio) × `last_30d`/
  `last_14d`/`last_7d`: 12 llamadas, las tenga la cuenta que tenga. El `POST /diagnostico` de antes ES esta revisión con la
  forma de entonces (`comoDiagnostico`), y el botón de Anuncios → Campañas abre la misma pantalla en un diálogo. Cosas que
  no se ven:
  · **Los campos nuevos** (clics únicos y su CTR y costo, tiempo de reproducción, ThruPlays, los rankings,
  `learning_stage_info`) se piden. Si Meta rechaza alguno (#100), se baja de escalón una vez por nivel y se dice
  (`leidoCon`). Las reproducciones de 3 s van en `actions` (`video_view`). Lo que no llegó es `null` («no se sabe»), nunca 0.
  · **El efecto desglose:** con el conjunto (o la campaña con presupuesto de campaña) dentro del número mágico, sus hijos
  salen «Sano: no se toca», aunque uno se vea peor. Presupuesto de campaña quiere decir que la campaña lo tiene y sus
  conjuntos no tienen el suyo.
  · **La fase de aprendizaje:** espera lo que está en `LEARNING`, lo creado o cambiado hace menos de `diasCambio` días (por
  el `updated_time` de Meta o por `historial_anuncios`) y el conjunto al que se le sumó un anuncio.
  · **Lo que aguanta cada etapa** (`EXIGENCIA_ETAPA`): presentación 1,3 veces el número mágico, sin pasar del equilibrio;
  conversión y ascensión 0,8. La etapa sale del nombre (palabras enteras: «Conversiones» no cuenta, y los nombres del curso
  ganan a los alias) o de `anuncios_clientes.etapas`.
  · **Pausar** (decisión 7) exige `gastoParaApagar` veces el número mágico gastado, y que cueste más de `apagar` veces lo
  que aguanta su etapa o que pase del equilibrio. Las reglas de antes (`evaluar`) son la base, ahora con los umbrales del
  Manual (`manual_campanas.umbrales3q`).
  · **Abrirla marca `revisada_at`**, salvo a quien sólo mira, y eso quita «Revisar las campañas de…» de Mi día durante 6
  días. La pantalla no relee con cada aviso del espacio: cada lectura son 12 llamadas.
  · **El cron** va el último y sólo si la vuelta no hizo nada más: un cliente al día, desde las 7:00, con 3 llamadas. A la
  campana sólo lo grave (no gastó ayer, un anuncio rechazado, el doble del número mágico sin una conversación) y sólo lo
  que no se avisó la vez anterior (`alertas.claves`). Si falla, se apunta igual: si no, lo miraría cada minuto.
  · **El informe de anuncios** guarda `contenido.agencia` (% de mensajes, CTR único, número mágico frente al real) APARTE de
  `cifras`. El enlace del cliente no lo lleva (`informeAnunciosPorTestigo` sólo da cifras y análisis).
  · **«Mejorar los ganchos» y «Anuncios nuevos»** abren el lote del Estudio por la dirección (`?lote=anuncios&niveles=…&pide=…`).
  · **Nada de esto se ha probado contra Meta real.** Lo primero: abrir la revisión de un cliente con campañas activas y
  comparar cada cifra con el Ads Manager.
- **El kit de WhatsApp y la voz del cliente: la IA propone, el código pone los precios y una persona guarda**
  (`src/lib/kitWhatsApp.js`, `vozCliente.js`, `vozAlEstudio.js`, `worker/lib/whatsapp.js`, 0072). Cosas que no se ven:
  · **La IA no escribe ni una cifra de precio**: escribe `{precio}` (cierre del guion), `{precios}` (la respuesta rápida) y
  `{oferta}`, y `ponerPrecios` pone los del catálogo, exactos; sin precio en el catálogo queda «[completar: el precio de …]».
  Si aun así aparece dinero que no está en el catálogo, o una garantía que el estudio aprobado no tiene, `avisosDelKit` lo
  dice. Un «100 % algodón» no cuenta como dinero; un «20 % de descuento», sí.
  · **Proponer no guarda; «Guardar» sí, con `antes`** (409 si otra persona guardó). Cada bloque tocado a mano lleva
  `editado: true`, y «Volver a proponer» pregunta si conservarlo (`fundirKitWhatsApp`). Lo propuesto sin guardar se recuerda
  en el navegador (`kit-whatsapp-borrador:<cliente>`, 7 días): es una comodidad, lo que vale es lo guardado.
  · **`anuncios_clientes` tiene muchos dueños** (el informe, los números, las ventas, la revisión 3Q, el kit, la voz y lo que
  está en pauta): se escribe con `actualizar` y su columna, nunca con `guardar`. Un test lo comprueba.
  · **La encuesta va SIN sesión por `testigo_voz`**, creado una vez (`crearEnlaceDeVoz`, sólo escribe si seguía vacío); la
  única lectura sin dueño es `clienteDeVozPorTestigo` (publico.js). Tope de 500 respuestas por cliente y un campo trampa
  (`sitio`): un robot recibe «ok» y no se guarda nada. La página pública no carga el estudio de mercado: por eso «Llevar al
  estudio» vive en `vozAlEstudio.js`.
  · **«Llevar al estudio» propone; «Aceptar» va al BORRADOR** (se crea desde el aprobado, sin `aprobadoAt`), que se aprueba
  como siempre. La propuesta la manda el navegador, así que se vuelve a comprobar: un testimonio sólo entra si su respuesta
  dio permiso con nombre, con el nombre de la fila y una cita que sean sus palabras. Las leídas quedan `llevada_at` y la
  siguiente vez sólo se leen las nuevas.
  · **El semáforo de Marca pide revisar el estudio cada mes** (`puntoDelEstudio`, `DIAS_REVISAR_ESTUDIO`): GET /api/estudio
  trae `estudioMercado`; sin esa clave el punto no sale. Es ámbar, así que el aviso corto de Crear no lo enseña.
  · **El análisis de una referencia trae las preguntas del curso** (problema, `tipoArte`, `sesgo`, oferta, llamado) sólo si
  vienen y con ids que existen; uno de antes se lee igual. **Nada de esto se ha probado contra la IA real.**
- **El plan de campañas no crea nada: se monta en el Ads Manager** (entrega 6; `src/lib/planCiclo.js`, `worker/lib/planCampanas.js`,
  Anuncios → Plan de campañas). Lo arma el Worker con las MISMAS cuentas puras que el Excel y Claude (`plan_de_campanas`), y
  no toca Meta ni pide cuenta publicitaria. Cosas que no se ven:
  · **Los nombres llevan `{etapa}`** («Dcasa · Presentación · …»): por ella la revisión de lo que corre reconoce cada
  campaña. Un Manual guardado de antes, sin `{etapa}`, la recibe detrás del cliente (`plantillaConEtapa`); el estratega de una
  campaña suelta no la sabe y la quita con su separador.
  · **La guía se guarda en `planes_campana` con `datos.tipo = "ciclo"`** y el id fijo `ciclo-<cliente>-<mes>`. El estratega no
  la enseña entre sus planes (`listarPlanes` la filtra). `marcar` se FUNDE con lo guardado: dos personas que marcan pasos
  distintos no se pisan (si marcan a la vez el mismo instante, la última escritura gana: no hay condición). Los ids de los
  pasos son estables («publico:<id>», «<campaña>:campana», «<campaña>:c1», «<campaña>:a2»); si el plan cambia, lo marcado de
  un paso que ya no existe no cuenta.
  · **Qué pieza va en cada anuncio:** primero lo publicado que rindió (la MISMA cuenta de «Lo mejor», `rindesDePropias`) si
  su texto sirve para pauta (`problemasDePauta` sin caption que caduca, ni llamado ausente, ni atributo personal); luego lo de
  «Va a pauta» en su etapa. Dos con el mismo tipo de arte y la misma composición son UNO para Meta: la segunda no se pone y
  se avisa. Lo que falta abre el lote con `?lote=pauta` (lib/lotePauta.js) y las piezas llegan marcadas «Va a pauta»
  (`publicacionDePieza` copia `pauta` y `anuncio`).
  · **Lo aprendido de sus anuncios ORDENA, no decide** (`conPiezas(…, { aprendido })`, con `preferenciasDelCliente`): el tipo
  de arte más barato va primero en lo que falta y el más caro detrás; los tipos de cada etapa no cambian. Sin muestra, nada
  cambia y no hay aviso.
  · **El tipo de arte de una pieza es UNA regla** (`tipoArteDePost` en lib/tiposArte.js, que reexportan planCiclo.js y
  aprenderAnuncios.js): con dos, la misma pieza contaba como un tipo en el plan y como otro al aprender.
  · **El lote abierto por la dirección es UNO** (`loteDeLaDireccion`): `?lote=mes`, `?lote=pauta` y `?lote=anuncios` (la
  revisión 3Q, que manda su etapa: también sus piezas llegan marcadas «Va a pauta»). Sin `lote`, no lee nada más.
  · **El Excel se hace en el navegador**: `crearXlsx` sobre `crearZip(…, { rutas: true })` (sin `rutas`, las barras de
  «xl/worksheets/…» se volvían guiones y Excel no lo abría). Columnas y orden, los del Excel de estrategia de la agencia
  (Presentación pone «App de mensajes» antes del presupuesto diario). Una cuenta nueva deja sus hojas de conversión y
  ascensión con el motivo.
  · **La pantalla trae sus propios estilos** (PlanCampanas.css): los de /campanas viven en el chunk de Campañas y no se cargan
  si se entra directo a /plan-campanas.
- **El plan de campañas es EL sitio de la estrategia, también de los ANUNCIOS y sus textos** (decisión de la agencia del 14
  de noviembre; `src/lib/anunciosPlan.js`, `src/lib/textosNivel.js`, `AnunciosDelPlan.jsx`). Lo que no se ve en la pantalla:
  · **Lo guardado del plan de un mes** (`planes_campana`, `datos`): `ajustes.que` («¿Qué vas a hacer?»: `campanas` —vacía =
  el ciclo de la cuenta—, `productos` «foco» | «varios» | «todos», `productoIds`, `logro`) y `anuncios` ({ "<campaña>:a<n>":
  { pieza: { calendarId, postId } | nuevo: true, como: "publicacion" | "subir", textos: la forma de `post.anuncio`, editado?,
  ia?, por, at } }), fundido hueco a hueco (`fundirAnunciosPlan`: otra publicación borra los textos de la anterior; null
  vuelve a lo sugerido). El id del hueco es el del paso de la guía.
  · **Con campañas escogidas, la inversión se reparte entre ellas** (como la cuenta nueva, 75/25: `repartoDelPlan` con
  `soloIds`), y la temporada va sólo si se escogió (aunque el mes no la traiga: «la pidió la agencia»).
  · **El reparto a mano** es `anuncios_clientes.reparto` (0078), `PUT …/ciclo { reparto }` con `actualizar` y sólo esa
  columna (null: «Volver al estándar»); el servidor no guarda uno que no sume 100.
  · **Qué se sugiere en cada hueco, en orden**: lo escogido a mano manda; luego los anuncios que YA FUNCIONARON
  (`anunciosQueFuncionaron` sobre `en_pauta`: costo de 30 días dentro del número mágico de ese día, o 3 resultados sin
  él), lo publicado que rindió y lo de «Va a pauta». Con productos escogidos, sólo lo de esos productos. Lo escogido y lo
  que funcionó puede ser de CUALQUIER mes: esos calendarios se leen aparte (`soloClaves`) y entra aunque no esté publicado
  ni marcado (`incluir` de `candidatasDelCalendario`). `c.anuncios` sólo trae los huecos llenos, cada uno con su `n`:
  se busca con `anuncioEn(c, n)`, no por índice.
  · **Con la publicación ya subida** (`como: "publicacion"`) el texto principal ES su caption (se enseña y se revisa con
  `problemasDePauta`) y sólo se escriben título y descripción; subiendo la pieza, de 3 a 5 textos, títulos, descripción y
  botón. `POST …/ciclo { escribir, reescribir? }` los pide a la IA (`pedidoDeTextosPlan`, función «ideas de anuncios»)
  con el nivel de cada hueco (`nivelesParaHuecos`: la regla de 100 dentro de su etapa) y su tabla de cómo hablarle, los
  productos con su precio, la publicación escogida, «lo que quieres lograr», la ficha del cliente y el cerebro. Se
  guardan con el plan fijando la pieza del hueco, y en `post.anuncio` SIN pisar lo que tenía (`rellenarAnuncioDelPost`);
  lo que escribió una persona en el plan no se reescribe salvo con `reescribir`. Lo que escribe una persona (`PUT` con
  `textos` y `editado`) sí reemplaza en `post.anuncio`. Las dos escriben una vez por calendario (`updated_at` como
  condición, la cola y `calendario:recargar` sin pestaña) y, si la publicación no iba a pauta, la marcan en su etapa.
  · **Lo que falta de Presentación se pide por niveles** (`?lote=pauta&niveles=inconsciente:2,problema:1`) y en el lote cada
  pieza que va a pauta toma el tipo de su nivel (`tipoParaNivel`: un educativo en los fríos, nunca «Anuncio» con precio).
  · **El Excel es el de la agencia hoja por hoja**: B «Presupuesto de la campaña Advantage+» es un sí/no y la cifra diaria
  va en C (Evaluación, Conversión, Ascensión y la Especial) o en E por conjunto (Presentación), con lo de la campaña y los
  anuncios en celdas combinadas; más una hoja «Textos de los anuncios».
  · **Un plan del mes en curso arranca HOY** (`hoy` en `planDelCiclo`) y el total del mes dice el ciclo y la temporada aparte
  (`plan.total`, `textoDelTotal`).
- **«En pauta» sale del creativo de cada anuncio, leído en la MISMA llamada de la revisión 3Q** (entrega 7; `worker/lib/enPauta.js`,
  `src/lib/enPauta.js`, `src/lib/aprenderAnuncios.js`, `anuncios_clientes.en_pauta`, 0073). Cosas que no se ven:
  · **Se casa por el id que guardó la cola al publicar** (`publicaciones_programadas.externo_id`; en Instagram también el
  código del enlace). Un anuncio montado subiendo la pieza no casa con nada: es «anuncio nuevo». Uno con una publicación que
  no salió desde la aplicación tampoco: «otra». La historia de un post no cuenta.
  · **El creativo baja por escalones si Meta rechaza un campo (#100)**: todos los ids, luego los de la publicación que corre,
  luego lo de antes. Si no deja leer ningún id, `en_pauta` NO se toca: si no, todo parecería salir de pauta de golpe.
  · **Se escribe con `actualizar` en la misma sentencia que `revisada_at` (al abrir) o `alertas` (el cron)**. El cron hace
  ahora 5 llamadas a Meta (2 son de esto).
  · **Lo que deja de correr no se borra**: queda `activo: false` con sus últimas cifras (sus perdedores son lo que más enseña)
  y se olvida a los 120 días. Sus ids de Meta quedan en `externos` para que «Para pautar» no los sugiera otra vez.
  · **GET …/en-pauta no pregunta a Meta**: es lo que lee el panel de cada publicación, que se abre mucho. Dice lo de la última
  revisión o del cron. El chip del mes no distingue «va a pauta» de «en pauta»: pedirlo desde la vista del mes sumaría a la
  carga inicial, que está en su tope.
  · **Lo que se aprende va por PIEZA (publicación), no por anuncio**: la misma publicación en tres conjuntos contaría triple.
  Hacen falta 3 piezas con gasto suficiente (el doble del número mágico y un cuarto de la típica) por valor, y dos valores:
  con menos, `linea` vacía y `motivo` dice qué falta. Llega al motor y al director sólo en lo que va a pauta, y al plan de
  campañas.
  · **«Marcar Va a pauta» escribe también en una publicación YA publicada** (`cambiarPublicacion(…, { publicadas: true })`,
  `como: "publicacion"`). Avisa sin pestaña: la pantalla que lo pidió relee y su guardado no lo pisa.
  · **La tasa de cierre medida por el enlace de ventas la aplica la PANTALLA** (Números del negocio, `onTasaMedida`): la
  revisión 3Q y el plan leen la guardada. Calcularla en el servidor pediría a Meta las conversaciones por semana en cada
  lectura.
  · **Nada se ha probado contra Meta real.** Lo primero con una cuenta: abrir la revisión y mirar en `en_pauta` qué ids trajo
  cada creativo.
- **UN solo número mágico y nada de crear campañas desde la app** (decisiones del 14-nov). `numeroMagicoDelCliente`
  (src/lib/numerosNegocio.js) es LA cifra de la ficha, la revisión 3Q (también el cron), el informe de anuncios, el plan de
  campañas y el estratega: el menor entre el objetivo y el equilibrio, con el presupuesto escrito (o el que pide la meta;
  lo gastado en Meta sólo se enseña) y SIN ajuste por etapa (`EXIGENCIA_ETAPA` se quitó). Sin costos no hay número: se dice
  qué falta y no se juzga contra una cifra inventada. «Decisión (listo para comprar)» es quien lo sabe todo y sólo le
  falta el EMPUJÓN —la oferta, la garantía, la urgencia real— (el «más consciente» de Schwartz y los prompts de
  investigación del curso; los apuntes decían «ya compró» y se unificó): va en Conversión (con Producto: la regla de 100
  da 2 de Producto por 1 de Decisión) y en Ascensión, donde quien ya compró recibe el mismo empujón para volver. Un
  «Anuncio» en nivel Decisión se sugiere a Conversión. «Nueva campaña» (crear por la API) ya no se abre: la
  página de Anuncios lleva a «Plan de campañas», que da campañas, conjuntos, anuncios (cualquier publicación, o una nueva)
  y sus textos según el nivel de consciencia de su etapa; el estratega de un cliente lleva a su plan.
- **El estudio de mercado más profundo, los ángulos de venta y el «Lenguaje del cliente»: lo que dice el cliente lo
  comprueba el CÓDIGO** (investigación del curso; `src/lib/estudioMercado.js`, `src/lib/lenguajeCliente.js`,
  `worker/lib/mercado.js`, `worker/lib/cerebro/lenguaje.js`; sin migración). Lo que no se ve en la pantalla:
  · **Todo lo nuevo es OPCIONAL y sólo se escribe si trae algo** (`profundoDeGeneral`, `limpiarPerfil`, los ángulos): un
  estudio aprobado de antes se lee y se vuelve a limpiar IGUAL, sin claves nuevas (un test lo exige), y su resumen sale como
  antes. Lo profundo de lo general (problema por fuera y por dentro, cree/necesita, antes y después, cómo justifica la
  compra, lo gastado, la competencia indirecta y los anuncios del rubro) sólo llega con «Rehacer todo» o escribiéndolo a
  mano en el borrador: no hay un botón barato para un estudio ya aprobado.
  · **`resumenGeneral` es lo que viaja a otras llamadas** (el motor de ideas, el kit, los ángulos): lo nuevo va en SIETE
  líneas, cada una con su tope (`breve`), y sin nombres de la competencia (`quitarMarcas` con los competidores del estudio).
  Si alguien suma un bloque, que sume una línea corta, no el bloque entero. La nota del cerebro sí lo lleva entero (sin
  marcas). La respuesta de la IA del estudio subió a 9.000 de salida (lo general venía de 7.000 y cada producto de 6.000): con lo nuevo y los ángulos, se cortaba.
  · **Los ángulos (`productos[id].angulos`, 3–5) van en la nota de cada producto por defecto** (`notaDeProducto(…, {
  angulos: true })`), y así los lee también el lote (worker/lib/estudio/lote.js). El pedido de los ángulos pasa
  `{ angulos: false }` para no leer los de antes.
  · **Una garantía o prueba en un ángulo sólo es real si el estudio del producto tiene alguna** (maleta de garantía o de
  testimonios, u objeciones/pruebas): si no, `sinGarantiaInventada` la quita y suma «Una garantía o una prueba real…» a
  `faltan`. Sólo en el camino de la IA (`leerDeProducto`, `leerAngulos`): lo que escribe una persona en el borrador no se
  toca.
  · **«Proponer ángulos» escribe en el BORRADOR, nunca en lo aprobado** (`estudioConAngulos` quita `aprobadoAt`; si no hay
  borrador se crea desde el aprobado, como «Llevar al estudio» de WhatsApp). Es barato: sin búsqueda web, con lo que ya
  dice el estudio. Relee la fila antes de escribir: si en medio otra persona guardó el borrador, se escribe sobre lo suyo.
  · **Una frase del «Lenguaje del cliente» que no esté TAL CUAL en el material se DESCARTA** (`leerLenguaje`,
  `fraseEnTexto`): se compara sin mayúsculas, tildes, comillas ni espacios de más, por palabras enteras, y se guarda el
  trozo ORIGINAL (así se ve como lo escribió el cliente). La IA no cuenta: `veces` es cuántos comentarios la dicen; una
  frase que ya estaba en la nota se cuenta con su peso de entonces, sin sumarla dos veces. Lo que sólo dicen clientes de
  la competencia va a «Lo que odian de otras opciones», nunca como elogio, y las marcas pasan a «otra marca».
  · **De la Bandeja sólo lo de OTROS** (`propio: 0`, los 150 más recientes) y de la encuesta las respuestas con su
  pregunta. Sin nada que leer (sólo la nota de ahora no cuenta), 409 sin llamar a la IA; con ninguna frase comprobada,
  502. No guarda: se abre en el editor con el id de la nota si ya existía, y NO es interna (la lee quien escribe).
  · **Nada de esto se ha probado contra la IA real**: los tests (tests/migracion/mercado.angulos.test.js) usan un `fetch`
  de mentira.
- **El plan de campañas ya no reparte por «lo que mejor funcionó va a presentación», y la revisión 3Q mira también la
  serie DIARIA** (`src/lib/planCiclo.js`, `src/lib/alertas3q.js`, `worker/lib/revision3q.js`). El Excel del plan salía
  con «18-65+» en todos los conjuntos, nombres cortados a media palabra, anuncios nombrados unos por tipo de arte y otros
  por título, todo lo que rindió en presentación (conversión, ascensión y temporada vacías), públicos que competían y
  campañas de 1 $ al día sin decir nada. Lo que no se ve en la pantalla:
  · **La edad** sale del texto del perfil del estudio o, si no la dice, de la maleta «Público» del producto
  (`edadDeTexto`: «de 30 a 45», «entre 25 y 38», «mayores de 40»; «de 30 a 45 minutos» no es una edad); sólo la llevan los
  conjuntos de intereses. Los demás van sin edad en el nombre y «Edad: abierta» en la guía (un público de quien ya
  interactuó no se recorta).
  · **Todo dato del nombre va ya cortado en una palabra** (`enPalabra`): `nombreConPlantilla` corta cada dato a 60 a
  media palabra. El nombre del anuncio es UNA regla: el ángulo de venta; si no, el título de la pieza; un nuevo, su nivel.
  · **Cada pieza a la etapa donde mejor encaja** (`encajeEnEtapa`: lo que habla de precio u oferta suma mucho en
  conversión y resta en presentación; su tipo de arte, en las campañas que lo piden; su nivel, en la etapa de ese nivel;
  un nivel frío fuera de presentación resta). Primero cada una a su mejor etapa; lo que sobra, a la siguiente que le
  sirva. Un aviso de «parecida» sólo sale si esa pieza no entró en ninguna otra campaña.
  · **Evaluación: el conjunto de 90 días excluye al de 30** (si no, pujan por la misma persona). La temporada NO excluye
  (es la misma gente a propósito): se avisa (`temporada-compite`) y se dice que no se suba evaluación esos días.
  · **Presupuesto bajo** = menos de `MIN_DIARIO` por unidad, o con número mágico menos de 7 resultados a la semana, o sin
  él menos de `DIARIO_POCO` (3) al día; con la semana calculada del mensual (no del diario redondeado). Un solo aviso
  `presupuesto-juntar` propone con los números del plan: menos conjuntos en presentación, evaluación en uno, sólo
  presentación y evaluación (con el 75/25) o cuánto subir. `conversion-chica` se quitó (lo cubre esto).
  · **Los ángulos de venta salen SÓLO del estudio APROBADO** (`estudioAprobado`: el Worker pasa `mercado.estudio`, nunca
  el borrador). Presentación prueba los fríos y las demás los tibios (y los que no dicen); los menos usados por las otras
  campañas primero. Lo escogido se guarda en `anuncios[hueco].angulo` ({ productoId, id, nombre }, o `false` = «sin
  ángulo»; `angulo: null` en el PUT vuelve al sugerido; cambiar de publicación no lo toca) y lo de antes, sin `angulo`,
  vale igual. Con la pieza de otro producto, el sugerido se cambia por uno de ESE producto. «Escribir los textos» fija en
  el hueco el ángulo con el que escribió (si mañana se sugiere otro, los textos no cuadrarían). `anunciosPlan.js` no
  importa el estudio de mercado: el Worker le pasa la línea ya hecha (`lineaDeAngulo`).
  · **Qué ángulo gana** es un rasgo más de `preferenciasDeAnuncios` con la misma muestra mínima: el de la publicación
  (`post.angulo`, objeto o texto: `anguloDePost`, que también recuerda `fotoDePublicacion`) o el del hueco del plan
  donde corrió (`angulosDeLosPlanes`, una lectura de los últimos 12 planes, en `preferenciasDelCliente` y en «Para
  pautar»; el GET de «En pauta» del panel no la hace: se abre mucho).
  · **La serie diaria son 2 llamadas más en la revisión (14) y 1 en el cron (6)**: por campaña desde el 1 del mes o 14
  días atrás (`desdeDeLaSerie`) y por anuncio 14 días, con `time_increment=1` y `time_range`, SIN los campos nuevos (no
  pueden tumbar la serie con un #100). Si falla, null: la revisión sale igual y `avisoDia` lo dice. Hoy no cuenta (va a
  medias): todo es hasta AYER.
  · **El ritmo se mide contra el MISMO presupuesto que pone el plan** (`presupuestoDelMes`, que llama a `planDelCiclo`
  sin catálogo ni estudio: la inversión de los números o la escrita en el plan del mes, más la temporada con las fechas
  especiales del cliente y el calendario del mes). Dos lecturas de D1 (`planes_campana` y `calendars`). Sin números,
  «sin datos» y dónde se completan.
  · **Al cron sólo van el destino roto y el gasto más de un 30 % adelantado** (`alertasGravesDiarias`, con su clave en
  `alertas.claves`: no se repite al día siguiente). El CPM, el cansancio y el formato son de la pantalla.
  · **«7 días antes» es 14 menos 7** (`semanaAnterior`); y con menos de `POCOS_RESULTADOS` (50) en 30 días, el semáforo de
  lo que pide un cambio fuerte (apagar, subir, duplicar, cambiar) lleva `ojo` («tómalo como una pista») y el resumen,
  `avisoPocos`.
  · **Nada de esto se ha probado contra Meta real**: los tests usan un `fetch` de mentira (la forma de la serie es la de
  la documentación de /insights con `time_increment`).
- **Las campañas y los números por MCP usan LAS MISMAS cuentas y el MISMO plan que la pantalla** (`worker/lib/herramientasCampanas.js`;
  sin migración). Antes, por el conector, Claude calculaba el presupuesto con las calculadoras de otros skills y escribía los textos
  de los anuncios a mano: se saltaba el número mágico, los niveles de cada hueco y la regla del anuncio. Lo que no se ve:
  · **`numeros_del_negocio` es la ficha de la pantalla** (`fichaDeNegocio`, lo que era el GET de la ruta, sacado a función): el
  número mágico es `numeroMagicoDelCliente` con lo GUARDADO. La tasa de cierre MEDIDA por el enlace de ventas (`ventasDelCliente`,
  sólo si el cliente apuntó alguna semana: una llamada más a Meta) se dice como «sería X», no se aplica: la revisión 3Q y el plan
  leen la guardada, y la pantalla la mete en el formulario hasta «Guardar». Lo de Meta nunca tumba la ficha. Con `proponer`, la
  propuesta de la IA (`proponerNegocio`) se devuelve con el pedido listo para `guardar_numeros_negocio` y NO se guarda; quien es de
  sólo lectura no la pide (la herramienta es de lectura, así que el MCP no la corta: lo hace ella).
  · **`guardar_numeros_negocio` sólo cambia lo que se nombra** (null lo quita, los costos reemplazan la lista). Un valor que no se
  entiende es un ERROR: `limpiarNegocio` lo quitaría en silencio y el dato de antes desaparecería. Sin `confirmado: true` devuelve
  «NO SE GUARDÓ NADA.», cada cambio de → a, el número mágico antes y después y el `antes` (el `actualizado` leído; "" si no había
  nada), que con el sí se compara en `guardarNegocioSinPisar` (la misma función del PUT de la pantalla): si otra persona guardó, no
  se pisa. Firma «Claude (persona)» en `negocio.por` y avisa `anuncios`.
  · **`escribir_textos_anuncios` es `escribirTextosDelPlan`** (una llamada de IA, hasta `MAX_TEXTOS_POR_LLAMADA` = 8). Sin hueco,
  escribe lo que FALTA (`faltanTextos`) sin los de una persona, y dice «Quedan N»: converge porque lo escrito ya no falta. Por eso
  `reescribir` sólo vale con hueco o con campaña (como mucho 6 anuncios): sin eso, «vuelve a llamar con lo mismo» reescribiría
  siempre los mismos 8. Lo que la IA no devolvió se dice aparte.
  · **`ajustar_plan_campanas` guarda `que` y los huecos al momento (`guardarCiclo`) y el reparto sólo con `confirmado`**: con un
  reparto sin confirmar NO se guarda nada de la llamada (tampoco el `que` que viniera con él). `que` se funde campo a campo sobre
  lo guardado (la pantalla manda el objeto entero); `producto_ids` acepta el id o el nombre del catálogo. Cambiar sólo `como` fija
  la pieza que tiene el hueco (como la pantalla); un `como: "publicacion"` que el plan no puede usar (la publicación no salió ni
  tiene día) se avisa. El reparto se valida con `errorDeReparto`, que ahora usa también la ruta (PUT …/ciclo).
  · **`plan_de_campanas` dice el HUECO de cada anuncio, el ID de su publicación y la clave de cada ángulo**
  (`planATextoCiclo(plan, { ids: true })` en `textoDelPlan`): es lo que nombran las dos herramientas que lo cambian. «Copiar el
  plan» de la pantalla va SIN ids (`planATextoCiclo(plan)`): un test lo vigila.
  · **Los módulos del Worker se importan en el momento** (negocio.js, planCampanas.js, ventas.js, anuncios.js): llegan a mercado.js,
  que importa herramientasServidor.js (el ciclo de siempre si mcp.js los cargara de una vez). Nada toca Meta ni crea campañas.
  · **Nada de esto se ha probado contra la IA ni Meta reales**: tests/migracion/campanas.mcp.test.js usa una D1 de verdad y `fetch`
  de mentira.

- **Un negocio que vende por WhatsApp Y por la web a la vez** (`dosCanales`, en `src/lib/numerosNegocio.js`). Antes, «¿dónde
  cierra la venta?» era UNA respuesta: un cliente con tienda web y WhatsApp tenía un número mágico, un ciclo y unas alertas
  pensados para uno solo, y la mitad de su pauta se medía con la vara equivocada (las compras de la web contaban como «0
  conversaciones» y la campaña salía en rojo).
  · **El destino sigue siendo el canal PRINCIPAL** y la ficha plana sigue siendo la suya: todo lo de antes (y lo que no sabe de
  canales) lee lo mismo que leía. Lo del otro canal va en `canales.<canal>` y sólo lo que CAMBIA; lo vacío se hereda
  (`canalSinFijos`), salvo la META y el PRESUPUESTO, que son de cada canal (heredarlos duplicaría la pauta). La web no tiene
  tasa de cierre (la compra es el resultado). `limpiarNegocio` sólo guarda `canales` y `repartoFijos` con `dosCanales: true`:
  un negocio de un canal sale idéntico al de antes (un test lo vigila).
  · **Los costos fijos se reparten, no se duplican** (`repartoDeCanales`): el % escrito en `repartoFijos` (lo que carga
  WhatsApp), si no la parte de la pauta de cada uno, si no 50/50. Sin esto cada canal cargaba los fijos enteros y el equilibrio
  de los dos salía el doble de exigente.
  · **Qué canal es cada campaña** lo dice `canalDeCampana` (tresQ.js): interacción → WhatsApp; ventas → WhatsApp si tiene más
  mensajes que compras, si no la web. Es una deducción: una campaña de ventas a WhatsApp SIN resultados todavía se lee como web.
  La revisión 3Q (Q1 por canal, alertas con su propio resultado), el informe y las ventas de la semana (lectura por CAMPAÑA con
  `time_increment: 7`, sólo si hay dos canales: una petición más) usan esa misma función.
  · **El plan de campañas tiene un ciclo por canal**: el id del plan guardado lleva `-web`/`-whatsapp` SÓLO para el secundario
  (`idDelPlanDelMes`), así el plan de antes sigue siendo el del principal. La campaña de temporada va sólo en el principal.
  `presupuestoDelMes` suma los dos ciclos.
  · **El píxel** (`alertasDelPixel`): sin píxel, callado más de 48 h o con gasto en ventas y ninguna compra en 7 días. Lee
  `last_fired_time` de los AdsPixel de la cuenta (`pixelesConSalud`).
  · **Por MCP**: `numeros_del_negocio` dice «LOS DOS CANALES» (pauta, fijos y número mágico de cada uno) y
  `guardar_numeros_negocio` acepta `dosCanales`, `canales` y `repartoFijos` con el mismo «sin confirmado no se guarda nada»;
  `plan_de_campanas`, `escribir_textos_anuncios` y `ajustar_plan_campanas` aceptan `canal`.
  · **Nada de esto se ha probado contra Meta real**: ni el `last_fired_time` del píxel, ni la lectura semanal por campaña, ni la
  clasificación con campañas de verdad. Los tests usan `fetch` de mentira; las pantallas se abrieron en Chromium con `wrangler dev`.

### La pestaña Anuncios del cliente: el árbol junta DOS lecturas, y encender un conjunto o un anuncio gasta (2026-12-08)

`/cliente/<slug>/anuncios` pinta el árbol del Ads Manager (`src/lib/arbolCampanas.js`, `ArbolCampanas.jsx`). Lo que no se ve:
  · **La revisión 3Q sólo trae lo ACTIVO** (campañas, conjuntos y anuncios encendidos, con su veredicto). Lo que está en pausa
  sale de la lista de campañas (`/campanas`) y, al desplegar una, de su detalle (`/campanas/:id`), leído UNA vez. `armarArbol`
  junta las tres sin repetir: lo revisado manda. Una fila sin revisar lleva sus cifras de la lista y el chip «En pausa» o
  «Sin revisar», nunca un veredicto inventado.
  · **La ventana de 14 días no es un `date_preset` de Meta**: va con `desde`/`hasta` (`fechaEnZona` y `sumarDias`). La revisión
  trae 30, 14 y 7 a la vez; cambiar de ventana sólo vuelve a pedir la lista.
  · **El interruptor**: pausar va al momento y lo puede cualquiera que no sea de sólo lectura (pausar un anuncio no reinicia el
  aprendizaje del conjunto). Encender, sólo el administrador por ahora (el permiso «puede lanzar» es del paso 5), y la ruta
  nueva `POST /objetos/:id/activar` contesta 409 con lo que va a gastar (`resumenDeActivar`: el presupuesto del conjunto o el
  de la campaña, y si el padre sigue en pausa) hasta que llegue `confirmado: true`. Lo cambiado se ve al momento con un estado
  optimista (`conEstados`) porque Meta tarda en volver a contarlo; «Volver a leer» lo borra.
  · **El panel de una fila** no se cierra tocando el fondo (un `div` con `onClick` lo caza un test): con «Cerrar» o Escape.
  · **No se ha probado contra Meta real**: ni encender un conjunto o un anuncio (`objetoParaActivar` pide `adset{…}` y
  `campaign{…}` según el nivel), ni el árbol con una cuenta de verdad. La prueba de Chromium (`tests/vivo/navegador.test.js`)
  contesta la revisión y la lista desde la página con lo que devolvería el Worker.

### Las columnas y las métricas propias de Anuncios → Campañas (2026-12-08)

`src/lib/columnasAnuncios.js`, `DialogoColumnas.jsx`, tabla `anuncios_columnas` (0085), rutas `/api/anuncios/columnas`.
  · **La fórmula NO se evalúa como código**: la interpreta un analizador propio (corchetes, números con coma o punto, + − × ÷,
  paréntesis). Un nombre entre corchetes que no esté en `VARIABLES_FORMULA` es un error en español. Una cifra que falta o una
  división entre cero dan «—», nunca un número inventado. El Worker vuelve a validar todo lo que se guarda (`limpiarMetrica`,
  `limpiarColumnas`).
  · **La tasa de cierre entra en tanto por uno** (5 % → 0,05), para que «gasto ÷ (conversaciones × tasa)» dé el costo por venta.
  Sale de `revision.numero.tasaCierre` (la del negocio, o la medida por el enlace de ventas). El número mágico, de la fila.
  · **«Sólo para mí»** es `user_id` con la persona: no lo ve nadie más del espacio, ni lo puede cambiar ni borrar (404). Lo de
  toda la agencia, cualquiera que pueda escribir.
  · **Lo escogido se recuerda en el navegador** (localStorage, con try/catch): el conjunto si es tal cual, o las columnas
  sueltas («(cambiado)»). Un conjunto cambiado se sigue: si alguien edita «Dueña», quien lo usa ve el cambio al recargar.
  · **Borrar una métrica que usa un conjunto** deja su id en el conjunto; `columnaDe` devuelve null y la tabla la salta.
  · **Nivel de consciencia y ángulo de venta** son del ANUNCIO, de la pieza del calendario que usa (lo guardado de «en pauta»:
  `enPautaPublico` ahora expone `post.nivel` y `post.angulo`). Se leen sólo si esas columnas están a la vista. En campañas y
  conjuntos, «—». Las ventas apuntadas por el enlace semanal son de la CUENTA, no de una campaña: no son columna.
  · **% de visitas de la página y Agregar al carrito** salen de `actions` (`landing_page_view`, `add_to_cart`, sus `omni_`
  primero). No se ha comprobado con una cuenta de Meta real qué tipo trae cada cuenta.

### Anuncios → Crear: tres formas de guardar, y quién puede lanzar (2026-12-08)

La creación por la API vuelve (estaba congelada desde el 14-nov) dentro de la pestaña Anuncios del cliente, con lo que
la agencia aprobó en el rediseño:

  · **«Puede lanzar» es un permiso por persona** (`memberships.puede_lanzar`, 0086), no un papel. Lo da el administrador
  en Equipo; el administrador puede siempre; alguien de sólo lectura NUNCA, aunque la columna diga 1 (la sesión calcula
  `puedeLanzar` mirando las dos, y el PUT de Equipo rechaza dárselo). Lo exigen las TRES rutas que gastan: activar una
  campaña, encender un conjunto o un anuncio y cambiar un presupuesto. Pausar no lo exige: no gasta.
  · **Lanzar ya confirma ANTES de crear nada.** `resumenDeLanzar` (src/lib/anuncios.js) dice lo que se gasta al día y en
  30 días (o hasta la fecha de fin), se escribe ACTIVAR, y entonces se crea en pausa y se activa con `confirmado: true`.
  Si la activación falla, la campaña YA está en Meta en pausa: se dice así, no como un error de crear.
  · **El borrador no se valida** (está a medias) y sólo vive en D1: no pide cuenta ni Meta. Se acota a 100 kB. Al crearlo
  en Meta se borra; si no se puede, se queda (no se pierde nada). Escoger una pieza en el editor SÍ la sube a Meta (hash o
  video): sin cuenta asignada, el editor no se abre.
  · **Ir a Lo mejor o a la biblioteca desde «La pieza» guarda antes el borrador**: el editor no vive en la dirección y se
  perdería al navegar.
  · **`/medios` pone primero lo del calendario** (con `publicada` y `postId`): una imagen del Estudio que ya está en una
  publicación sale como de la publicación, que es como la busca quien arma el anuncio.
  · **Cambiar un presupuesto más de un 20 %** lo dice el resumen del 409 («vuelve a la fase de aprendizaje») y el panel lo
  enseña en «Revisar y aplicar». El umbral es la regla que Meta publica; no se ha comprobado con una cuenta real cuándo
  reinicia el aprendizaje exactamente.
  · **Los mejores anuncios** se ordenan por «veces el número mágico» antes que por dinero: un mensaje y una compra no se
  comparan en dólares. Sin número mágico, por costo, detrás.
  · **No probado contra Meta real**: crear y lanzar desde este editor, el aviso de aprendizaje, y que activar la campaña
  recién creada encienda sus conjuntos y anuncios con la cuenta de un cliente.

### Del plan de campañas al borrador, y los públicos de la cuenta (2026-12-08)

«Armar en Anuncios → Crear» (en cada campaña del plan) guarda un borrador con origen `plan` y abre el editor con él
(`?borrador=<id>`, que se quita de la dirección al abrirlo). Lo que convierte es `src/lib/planABorrador.js`:

  · **Los públicos del plan son TIPOS, no públicos de una cuenta** («Interactuaron · 30 días», «Lista de clientes»). Se
  buscan entre los de la cuenta del cliente: el nombre igual primero, después por palabras (`PALABRAS`). Puede escoger
  uno que no es si la cuenta los nombra raro: por eso el conjunto enseña «Del plan» y lo que NO encontró, y la persona
  revisa antes de crear. Nada se crea en Meta al convertir.
  · **Tipo nuevo de conjunto: «Públicos de la cuenta»** (`personalizados` → `custom_audiences`). Y **«Excluir» vale con
  cualquier tipo** (`excluidos` → `excluded_custom_audiences`), que es como el plan saca de una etapa a quien ya está en
  otra. Un mismo público incluido y excluido no pasa la validación.
  · **El presupuesto va siempre por conjunto** en el borrador: si el plan lo pone en la campaña (Advantage+), se reparte por
  igual y se avisa. Quien quiera el de campaña lo monta en el Ads Manager.
  · **La pieza del hueco NO se sube sola**: va como `piezaPostId` y el editor ofrece «Usar la pieza del plan», que la sube
  a Meta como cualquier otra. Si la publicación ya no tiene imagen en los últimos tres meses de `/medios`, se dice.
  · **No probado contra Meta real**: `custom_audiences` y `excluded_custom_audiences` desde este editor, ni la búsqueda de
  públicos por nombre con las cuentas de los clientes.

### Los anuncios por MCP: lo que gasta, con el sí y con permiso (2026-12-08)

`worker/lib/herramientasAnuncios.js` le da a Claude el Ads Manager de un cliente: ver el árbol, pausar, encender, el
presupuesto de un conjunto y crear una campaña desde un borrador.

  · **Las mismas puertas que la pantalla**: encender, cambiar el presupuesto y lanzar exigen `puedeLanzar` (el de la sesión
  del token MCP, `usuarioDeTokenMCP`) Y `confirmado: true`. Sin `confirmado`, la respuesta empieza por «NO SE …» y dice lo
  que se gasta; las instrucciones del servidor le piden a Claude enseñárselo a la persona antes del sí. Pausar y crear EN
  PAUSA no piden poder lanzar (no gastan); crear sí pide `confirmado` porque escribe en la cuenta del cliente.
  · **Lo que comparten la ruta y el MCP vive en `worker/lib/anuncios.js`** (`cambioDePresupuesto`, `resumenDeCampana`,
  `campanaPublica`, `detallePublico`, `exigirPermisos`): si cambia el umbral del 20 % o el texto de lo que se gasta, cambia
  en los dos.
  · **Crear desde un borrador valida con `validarBorrador` ANTES de enseñar el resumen**: Claude no completa borradores (el
  editor está en la pantalla); dice lo que falta y que se termine en Anuncios → Crear.
  · **El árbol de `ver_anuncios` es `armarArbol` sin la revisión**: estado, presupuesto y cifras de 30 días; el veredicto 3Q
  es de `revisar_campanas`. Un anuncio sin `adset_id` no sale (Meta lo trae siempre; el Meta falso de los tests, no).
  · **No probado contra Meta real**: ninguna de estas herramientas se ha llamado con la cuenta de un cliente.

### «Anuncios» de la agencia: el resumen sale de D1, no de Meta (2026-12-08)

La barra lateral abre `/anuncios`: cada cliente con cuenta publicitaria (o con números del negocio), su número mágico, lo
gastado en 7 días y lo grave, lo peor arriba, con el enlace a su pestaña Anuncios. Lo de antes conserva su dirección y
queda en pestañas: «Cuentas y campañas» (`/campanas`, donde se asigna la cuenta y vive el estratega), «Plan de campañas»
y la Biblioteca.

  · **No lee Meta**: con diez clientes serían cientos de llamadas por abrir una página. Lee lo que deja el repaso diario
  del cron (`alertasDelCliente` → `anuncios_clientes.alertas`), que desde hoy guarda también los TEXTOS de lo grave y el
  gasto de 7 días. Hasta que el cron pase por un cliente, su fila dice cuántos avisos hubo pero no cuáles, y el gasto «—».
  · **Lo grave es el del último repaso**: si se arregló en el Ads Manager después, sigue en rojo hasta el repaso de
  mañana. La revisión del cliente (su pestaña) sí lee Meta en el momento.
  · **El árbol en el teléfono** es una tarjeta por fila: interruptor, nombre y 3Q arriba; las cifras de tres en tres
  (`td[data-col]`, una rejilla de seis columnas en ArbolCampanas.css). Una columna nueva cae sola en la rejilla.
- **El catálogo tiene dos pantallas y un solo dato.** `Productos.jsx` (Marca → Productos) y el panel «Catálogo» del
  estudio de mercado guardan lo mismo con `guardarCatalogo`; un campo nuevo del producto se añade a `limpiarProducto`
  y a las DOS. `notaPrivada` no sale nunca de `lineaDeProducto`; `precioPrivado` sí deja el precio (para que la IA no
  invente otro) con la orden de no escribirlo, y `cantidadesDelCatalogo` no lo cuenta: por eso la revisión lo señala.
- **«Va a pauta» tiene dos entradas y una sola marca** (`post.pauta`): al planear (`pautaDelPlan`) y «Campaña de un
  producto» (`ponerCampana`, worker/lib/planear.js). Quién recibe lo marcado al planear lo decide `puedePautar`: la
  agencia siempre; una empresa, por `esencial.pauta` (sí/no) y, sin respuesta, sólo con cuenta publicitaria; con los
  anuncios apagados, nunca (y la campaña contesta 409). Pedir una campaña escribe `pauta: "si"` en lo esencial de la
  EMPRESA (no en un cliente de la agencia). Las piezas de la campaña nacen SIN `delPlan` (no son del plan semanal: si
  lo llevaran, «llenar los ocupados» daría esos días por puestos) y con `campana: <producto>`.
- **La guía de montaje va en su módulo ligero** (`src/lib/guiaMontaje.js`, sólo importa `cicloVentas`): la enseña el
  panel de una publicación. `campanaProducto.js` arrastra `asistenteMes.js`: no lo importes desde el panel. La guía no
  dice cuánto gastar ni promete resultados (hay una prueba), y el calendario NO monta nada en Meta desde ahí.
- **«Un plan que se completa» (28-dic): el orden del presupuesto cambió y con poco dinero el plan arma MENOS campañas.**
  La inversión del plan sale, en este orden, de lo escrito en el plan del mes, del presupuesto ESCRITO en los números
  del negocio, de lo que pide la meta de ventas y, al final, de lo gastado en Meta (`planDelCiclo`). Antes la meta iba
  delante del presupuesto escrito: un cliente con 3.000 escritos tenía un plan de 30.000 y un número mágico de 3.000.
  La meta queda de referencia (`inversionDeLaMeta`). Hasta `INVERSION_DOS_CAMPANAS` (600) el plan arma presentación y
  evaluación, y hasta `INVERSION_UNA_CAMPANA` (200) sólo presentación, salvo que la agencia escoja las campañas, haya
  un reparto a mano del cliente o pida «Armar las cuatro» (`ajustes.todas`, del mes). Los tests de antes prueban las
  cuatro campañas con 200: llevan `ajustes: { todas: true }`. Un plan que se rehace puede perder campañas con su
  progreso marcado: los pasos marcados se quedan guardados y vuelven si vuelven las campañas.
- **«¿Vuelven a comprar?» vive en los números del cliente (`negocio.recompra`), no en el plan del mes.** Lo pregunta el
  plan una vez; con «no» no se arma ascensión. `guardarRecompra` lee la fila EN CRUDO (`leerNegocio` añade el impuesto
  estimado del país, que no se guarda) y sólo toca esa clave. El formulario de números también lo manda: si una pestaña
  vieja guarda con `recompra: ""`, la respuesta se pierde (el aviso «anuncios» hace que relea antes).
- **Lo vencido no se propone como anuncio** (`venceDePieza`, con las reglas de `lib/vigenciaHistorias.js`): una fiesta,
  una fecha escrita, «este mes» o una promoción de otro mes. Sólo filtra lo SUGERIDO; lo escogido a mano se respeta y
  sale en rojo (`escogida-vencida`). Una promoción del mes del plan que es la oferta de ese mes sí vale. Las reglas
  son de texto: un anuncio que diga «Navidad» sin fecha vence el 25; si la marca lo usa todo diciembre, se escoge a mano.
- **Los escenarios del simulador mueven también el CPM, y un 20 %** (`MOVER_ESCENARIO`; antes sólo CTR y conversión, un
  25 %). Cambia lo que enseña Marca → Números del negocio. El simulador del plan (`simulacionDelPlan`) usa el dinero
  del plan y, al abrirlo, LEE Meta (los 30 días de la cuenta, por `/negocio`); sin cuenta se escriben las métricas.
- **El «Paso a paso» de Anuncios sale sólo de D1** (`worker/lib/recorridoAnuncios.js`): arma el plan del mes (las
  mismas ~10 lecturas del plan) y mira `en_pauta`, `alertas` y `revisada_at`, que escriben la revisión y el repaso
  diario. «Anuncios corriendo» es lo ÚLTIMO que se leyó de Meta, no lo de ahora. La pestaña entra por el recorrido
  hasta que se completa; después por Campañas, recordado en `localStorage` por cliente (otro navegador vuelve a
  empezar por el recorrido). `/cliente/x/anuncios/campanas` abre siempre el árbol.
- **La revisión antes de publicar es la MISMA en la pantalla, en el servidor y en el MCP** (`src/lib/revisionPrevia.js`):
  la pantalla la repinta con los hechos que le devuelve `POST …/revision-previa` (que sólo lee) y `crearCampana` la vuelve a
  correr con lo guardado en D1 antes de tocar Meta, así que saltarse la pantalla no sube nada en rojo. Un dato que no se
  pudo averiguar NO es rojo: sale «revísalo tú». Lo que contesta Meta con un «no» (WhatsApp de la página, forma de pago)
  queda en amarillo y no bloquea solo, porque esas lecturas están **sin probar contra Meta real**; bloquean lo que falta,
  el enlace que devuelve error, la cuenta desactivada y el píxel que ya no está. Un rojo de una regla de texto (hablarle a
  quien lee de su salud, su dinero…) se puede dar por revisado: el id queda en `borrador.revisados`.
- **Los retoques automáticos de Meta se apagan al crear el anuncio** (`sinRetoquesDeMeta` en `src/lib/anuncios.js`:
  `degrees_of_freedom_spec` con cada mejora en `OPT_OUT`), salvo que el borrador diga `retoques: "meta"`. Si Meta rechaza
  ese bloque, el creativo se crea SIN él (un solo reintento) y la respuesta lleva `retoquesSinApagar`: la pantalla y el MCP
  dicen que se apaguen a mano en el Ads Manager. Las claves son las de la documentación de la v23; **sin probar contra Meta
  real**, y lo que Meta hace cuando el bloque no va no está documentado.
- **El seguimiento del enlace (`url_tags`) lleva valores FIJOS**, no las variables dinámicas de Meta (`{{campaign.name}}`…),
  que no se pudieron confirmar: fuente, medio, el nombre de la campaña y el del anuncio hechos slug. No se pone en anuncios
  a WhatsApp ni si el enlace ya trae `utm_`.
- **El motivo de un rechazo se pide APARTE y sólo si hay rechazados** (`motivosDeRechazo` en `worker/lib/revision3q.js`:
  una petición `?ids=…&fields=ad_review_feedback,issues_info`, 10 anuncios como mucho). No va en la lista de anuncios a
  propósito: si Meta no acepta esos campos, la lista sigue llegando y el aviso queda como antes. El repaso diario pasa de 6
  a 7 llamadas sólo ese día. `DISAPPROVED` es por políticas (se corrige y se sube como anuncio nuevo); `WITH_ISSUES`, un
  problema de la cuenta (no hace falta crear nada). La forma de esos campos, **sin probar contra Meta real**.
- **Los errores de Meta se explican por código o por palabras de su frase** (`src/lib/erroresMeta.js`) y la frase original
  va siempre al final entre paréntesis. El 190 (sesión caducada) y los permisos siguen por `mensajeMeta`. La tabla se amplía
  con los que de verdad salgan: lo que no reconoce se enseña como lo dice Meta.
- **«Comparar anuncios» traduce el veredicto 3Q, no lo recalcula** (`src/lib/compararAnuncios.js`, `CompararAnuncios.jsx`: la
  otra vista de Anuncios → Campañas). «Qué hacer» es `QUE_HACER[veredicto.id]` (un test exige una palabra por cada
  veredicto de `VEREDICTOS`: uno nuevo en tresQ.js sin su entrada hace fallar el test); si la tabla juzgara por su cuenta,
  diría una cosa y el panel 3Q otra. «Dónde pierde» es RELATIVO: cada paso frente a la mediana de los DEMÁS anuncios de la
  cuenta (videos con videos; la página, con los del mismo tipo de resultado), desde un 20 % de caída y con los mínimos de
  la 3Q (1000 impresiones, 20 clics); con menos de dos con qué comparar, contra el umbral del Manual («mitad del video»,
  la página web y la compra no tienen umbral). El canal se filtra DESPUÉS de comparar. Meta omite las acciones en cero: sin
  `video_view` o sin `landing_page_view` es «sin dato». Perder después del clic (página, chat, compra) no es de la pieza:
  la fila lo dice y no cambia «Qué hacer». «Poco gasto» es el veredicto `pronto`, o cero resultados SIN haber gastado aún
  un número mágico entero. La fila se toca (`<tr onClick>`), pero el control es el botón del nombre. Sin probar contra
  Meta real.
- **El plan para crecer sólo ORDENA lo que ya decidió la revisión** (`src/lib/planCrecer.js`, `revision.crecer`): no juzga
  quién está sano (eso es el veredicto «escalar» de tresQ.js), sólo dice cuándo toca cada subida (20 % cada `diasCambio`
  días), el techo (el doble de hoy en cuatro semanas y lo que quepa en el presupuesto del mes ÷ 30) y cuándo volver. **Nada
  sube solo**: el botón pasa por la misma ruta `…/conjuntos/:id/presupuesto` (409 con el resumen, y sólo con `confirmado`
  cambia). «Volver atrás» necesita los NÚMEROS del cambio: desde el 28-dic `historial_anuncios.detalle` guarda `antes` y
  `despues` (la ruta y el MCP); los cambios de antes, y los hechos en el Ads Manager, no cuentan, y si el presupuesto de
  hoy ya no es el de esa subida no se propone. Con el presupuesto en la campaña (CBO) no hay botón: se sube en el Ads
  Manager. Las fechas como tareas se crean desde el navegador (una tarea por fecha, sin comprobar si ya existía: el botón
  se apaga en esa visita, pero al recargar se pueden duplicar).
- **El cuadro persona × mensaje no afirma huecos con datos a medias, y su columna es de un solo dueño**
  (`src/lib/cuadroPersonas.js`, `worker/lib/cuadroPersonas.js`, 0104). `GET /api/anuncios/clientes/:c/cuadro` se arma sólo
  con D1 (`en_pauta`, el estudio APROBADO, `voz_cliente`, la nota «Lenguaje del cliente»): nunca llama a Meta, así que con
  `en_pauta` sin `leidoAt` todo va en gris y no hay huecos, y una casilla con menos gasto que el número mágico es «todavía
  no se sabe», no un hueco. El lote guarda en `post.angulo` el ID del ángulo, no su nombre: se resuelve con
  `resolverAngulo(angulo, productoId, angulos)` (un id repetido en dos productos sólo casa con el `productoId` de la
  pieza); comparar por nombre deja todo en «Sin asignar». Una foto de `en_pauta` anterior a esta entrega no trae `perfil`:
  esos anuncios se asignan a mano hasta que se rehaga la foto. `anuncios_clientes.cuadro` se escribe SÓLO con `actualizar`
  y su valor de antes como condición; un `guardar` de la fila pisaría `en_pauta`, `negocio` y el kit. Lo que propone la IA
  (`…/cuadro/proponer`) no se guarda: sólo el PUT, con `ia: true` si se aceptó tal cual. Las citas de las ideas son frases
  literales de clientes: una fuente nueva de frases no puede pasar por la IA. Sin probar contra la IA real.

- **Crear una campaña tiene TRES extras que Meta puede no aceptar, y ninguno tumba la creación** (28-dic, sin probar
  contra Meta real). Las ubicaciones «todas menos WhatsApp» (`publisher_platforms` en el conjunto), los retoques
  apagados (`degrees_of_freedom_spec`) y, dentro de éstos, «lo que Meta añade solo» (una lista aparte, con los nombres
  de los que hay menos certeza). Cada uno tiene su escalón en `crearCampana`: si Meta rechaza el conjunto o el creativo
  con esa parte, se repite sin ella (ubicaciones: una vez; retoques: todo → sólo los de siempre → nada) y se AVISA. Un
  extra nuevo va con su escalón y su aviso, nunca a pelo: sin escalón, un nombre que Meta cambie deja a la agencia sin
  poder crear campañas. «Comentarios relevantes» (`inline_comment`) NO se apaga a propósito.
- **Después de crear, el servidor vuelve a LEER la campaña** (una petición más) y contesta `comprobacion` (qué quedó, qué
  no y qué falta a mano; `src/lib/despuesDeCrear.js`). Si esa lectura falla, la campaña YA está creada: no se lanza
  nada, sólo se dice que no se pudo comprobar. Nada se da por «quedó» sin haberlo leído. Los tests que cuentan las
  llamadas a Meta al crear tienen ahora una más (GET de la campaña).
- **El carrusel sale en el orden escrito** (`multi_share_optimized: false`) salvo con `retoques: "meta"`. Antes Meta
  ordenaba las tarjetas por rendimiento: un carrusel que cuenta algo (gancho, desarrollo, cierre) salía desordenado.
- **Las reglas de políticas son de PALABRAS y viven en un solo sitio** (`src/lib/politicasAnuncio.js`): las usan la
  revisión antes de publicar y la explicación de un rechazo. Se equivocan en los dos sentidos, así que nunca deciden
  solas: en la revisión van en amarillo (o en un rojo que una persona puede dar por revisado) y en el rechazo se llaman
  «probables» y siempre se dice que la causa oficial está en Calidad de la cuenta. Las palabras ambiguas («vino», «bar»,
  «ron») no entran: un falso aviso en cada anuncio enseña a ignorar la revisión. No son la lista oficial de Meta (los
  archivos de reglas del curso no se pudieron abrir): son las políticas públicas, en palabras de la agencia.
- **Un rechazo tiene TRES casos, no dos**: políticas (se corrige el anuncio), técnico (se arregla la configuración) y la
  CUENTA RESTRINGIDA (`tipo: "cuenta"`), que manda sobre los otros dos: no se toca el anuncio ni se abre otra cuenta.
  El texto del anuncio rechazado se pide en la misma llamada del motivo (`creative{body,title}`); si Meta rechaza ese
  campo, se repite sin él (una llamada más, sólo en ese caso: el cron la cuenta).
- **El aviso de un error al crear dice el NIVEL** (campaña, conjunto o anuncio; `e.pasoAlCrear` → `dondeFallo`) y que no
  quedó nada a medias (la campaña a medio crear se borra). Los errores se buscan por el código COMPLETO primero
  (`código/subcódigo`): sólo van los pares de los que hay certeza. No añadir pares «de memoria».
- **El mapa de consejos es único (`src/lib/consejos3q.js`).** Una acción `ir` nueva en `tresQ.js`, un veredicto nuevo o
  un `tipo` de alerta nuevo en `alertas3q.js` necesita su entrada en `ACCIONES_CONSEJO` / `VEREDICTOS_CONSEJO` /
  `ALERTAS_CONSEJO`: `consejos3q.test.js` lee las fuentes y falla si alguno queda sin botón ni paso. No se vuelve a
  poner un `BOTON_Q3` en un componente.
- **En el recorrido de la web, `null` no es 0.** Meta omite las acciones en cero. Un paso ausente en la ventana pero
  presente en los 30 días es un 0 real; ausente también en los 30 días es «sin dato» y la pantalla lo dice (y sugiere
  que quizá no se mide). Nunca se pinta un 0 inventado. Los pasos son los que Meta ATRIBUYE a los anuncios, no todo lo
  que registra el píxel. Los «esperados» (`UMBRALES_RECORRIDO`) son referencias de partida, no medidas del negocio.
- **El aviso del píxel por evento no cuesta llamadas.** Sale de la serie diaria por campaña, y por eso la del cron va 14
  días atrás y no 4. Si la serie llega con 1000 filas o más (`TOPE_SERIE`, una llamada sin paginar) o no cubre los 14
  días, no se compara. Una caída que explica el menor gasto NO avisa: es deliberado. Tampoco se añade si el píxel ya
  salió como ausente o callado. Los nombres de las acciones (`view_content`, `initiate_checkout`…) están sin probar
  contra Meta real.
- **`?oferta=1` en la dirección de un mes** abre «Editar el mes» en Ofertas y se quita de la dirección al leerse
  (`CalendarView.jsx`, como `?asistente=1`). Si el mes no tiene cajón, no hay diálogo que abrir.
- **La pregunta «antes de pausar» es sólo de la pantalla.** Usa lo que el árbol o la revisión ya tienen cargado: si el
  conjunto no está desplegado, no hay con qué saberlo y pausa sin preguntar. La ruta del servidor y el MCP
  (`pausar_anuncios`) pausan sin preguntar, como antes.
- **Un diálogo que se abre desde el panel 3Q se pinta FUERA del nodo del panel** (en el fragmento o en un portal): dentro,
  las dos trampas de foco de `useDialogA11y` chocan. Y un `.dialog` con `display:flex; flex-direction:column` encoge a
  sus hijos con `overflow` (un `.segmented` quedó en una raya): `flex-shrink: 0` en los hijos.
- **El fixture de la revisión en `tests/vivo/navegador.test.js` se arma con `revisar()` y `q1DeCuenta()` de verdad.** Un
  `q1Cuenta` a mano con una sola ventana revienta `Revision3Q`. `revisar()` ordena por semáforo: la primera campaña es
  la peor.
- **El lugar del plan no se inventa, y la agencia no tiene país.** Sale de `clients.esencial.ubicacion` y, si no, del
  país de la empresa (`localDe(acceso)`, que para la agencia es `null`). Sin ninguno, cada público dice «Falta el
  lugar…» y `plan.lugar.falta` lo trae: no pongas Panamá por defecto. El código de país se saca buscando el nombre de
  un país en el texto; si no aparece, el borrador se queda con el país del editor.
- **Los «intereses» del plan son PALABRAS, no intereses de Meta.** Salen sólo del estudio APROBADO
  (`interesesDelEstudio`: rubro, productos del plan con estudio, competencia). En el borrador van como texto
  (`conjunto.delPlan.intereses`); `publico.intereses`, que son ids de Meta, queda vacío a propósito.
- **Ascensión pide tres cosas que se saben y una que no.** Recompra (sin contestar se arma y se pregunta),
  `cuenta === "historial"` e inversión MAYOR que `INVERSION_ASCENSION` (1.000 justos no). El tamaño del público no se
  lee: es un aviso. `que.campanas`, `ajustes.todas` («Armar las cuatro») y un reparto a mano saltan la regla.
  `plan.sinAscension` lleva los motivos. Los textos guardados de sus huecos no se borran.
- **Evaluación tiene uno o dos conjuntos según el plan.** Sin conversión ni ascensión, es UN conjunto sin exclusiones
  («Ya te conocen»): `evaluacion:c2` deja de existir en la guía y lo marcado en ese paso se descarta
  (`limpiarProgreso`). Pasa al bajar de presupuesto o al escoger campañas a mano.
- **Públicos nuevos del plan y cómo se reconocen en la cuenta.** `compradores-180`, `similares-clientes`, `producto-30`
  y `pago-30`. En `publicoDeLaCuenta`, «clientes» ya NO acepta un público con «180» en el nombre, y
  `similares-clientes` no cae al de interacción si no hay uno de compradores. Un público nuevo necesita su entrada en
  `PUBLICOS_CICLO` y en `PALABRAS`.
- **La reserva de anuncios es una indicación, no un estado.** `c.encendidos`, `c.reservas` y `a.reserva` salen con
  historial e inversión ≥ `INVERSION_CRECER`, sólo en conjuntos de 4 anuncios o más. El borrador crea todo en `PAUSED`:
  la reserva viaja en el nombre («· reserva») y en `anuncio.delPlan.reserva`. Los textos 2 al 5 de cada anuncio también
  viajan (`anuncio.delPlan.textos`) pero NO se suben: el editor y Meta usan sólo `texto` y `titulo`.
- **El simulador: «casi» es un tercer valor de `frente`.** `frenteAlMagico` devuelve `dentro`, `casi` o `fuera`; quien
  lea `frente` como dos estados tratará «casi» como nada. `CASI_MAGICO` (20) no es una cifra del negocio. Los nombres
  de columnas de `AYUDA_SIMULADOR` y la ruta del permiso de WhatsApp Business (`antes:permiso`) no se comprobaron
  contra las pantallas reales. El nivel de consciencia del estudio sólo se ENSEÑA (`plan.nivelMercado`): el reparto
  de anuncios por nivel sigue con la regla de siempre.
- **Un anuncio agregado a un conjunto que ya corre no entra en `campanas_anuncios.ids`.**
  `worker/lib/anuncioEnConjunto.js` crea el creativo y el anuncio sueltos. «Activar» la campaña desde la app no lo
  enciende: se enciende con su interruptor o con `encender: true` al crearlo (sólo quien puede lanzar). En el historial
  queda como `crear` con `detalle.que: "anuncio"` (el CHECK de `historial_anuncios.accion` no admite acciones nuevas
  sin reconstruir la tabla). Sin probar contra Meta real.
- **El destino del anuncio agregado se LEE del conjunto, no se escoge.** `contextoDelConjunto` saca el objetivo de la
  campaña y `destination_type` del conjunto; Messenger, formulario o app → 409 y nada creado. Si
  `promoted_object.page_id` no es la página asignada al cliente en D1, 409. El píxel no se manda ni se revisa (ya está
  en el conjunto).
- **Reemplazar un anuncio no es atómico, y el orden es a propósito.** Primero el nuevo (en pausa); sólo entonces se
  pausa el viejo (nunca se borra). Si pausar falla, 201 con `reemplazo.pausado: false` y el aviso «páusalo tú». Si se
  pidió encender y falló, el viejo NO se pausa. Si Meta rechaza el anuncio tras crear el creativo, el creativo se borra.
  La revisión que bloquea el POST es la de D1 (texto, pieza, página); el enlace caído o la cuenta cerrada sólo los ve
  `…/anuncios/revisar`, que llama el diálogo.
- **`EditorAnuncio.jsx` es de dos pantallas** (el asistente de campañas y «Agregar un anuncio»), y sus estilos `.anu-*`
  siguen en `src/pages/Campanas.css`: montar el diálogo fuera de la pestaña Anuncios exige importar ese CSS. En el
  panel, poner el aviso NO debe desmontar el diálogo (`agregar.abierto`).
- **«Para todos» vive en el hueco de la persona.** Un anuncio que no le habla a nadie en particular se guarda en
  `anuncios_clientes.cuadro` con `persona: "*"` (`PARA_TODOS`), no con una columna aparte. No es «sin asignar»: no
  cuenta para ninguna persona y su gasto va en `genericos`.
- **Una casilla «activa» no es una casilla que rinde.** `estado: "activa"` sólo dice que se le habla. Si rinde va en
  `casilla.juicio`, y pide 30 resultados y 7 días. `creado` y `resultados30` sólo existen en fotos de `en_pauta`
  tomadas después del 28-dic: con una de antes, el juicio es `sin-dato` aunque el anuncio lleve meses.
- **Las partes del gasto del cuadro desaparecen si las cuentas no cuadran.** `en_pauta.leidos` se cuenta antes de
  recortar las listas. Si casillas + para todos + sin asignar no dan ese total, `cuentas.cuadra` es `false`,
  `dinero.parte` es `null` y no hay brecha ni reparto. `cuadra: null` es otra cosa: foto de antes, no se pudo comprobar.
- **El peso de una persona es una estimación por palabras.** Cada respuesta de la encuesta es una voz; cada frase de la
  nota de lenguaje cuenta sus menciones. Sin 30 voces afines, `peso.parte` es `null`: no es 0 %. «Sólo opinan los que
  ya compraron» sale de dónde viene la frase (toda respuesta de «Tu opinión» es de quien ya compró).
- **El plan de campañas mira el cuadro, pero sólo AVISA** (`avisoDeLoQueYaCorre`, aviso `ya-corren`): dice cuáles de
  sus mensajes ya tienen anuncios corriendo y cuáles prefiere para lo nuevo; no cambia qué propone. `crucesCubiertos`
  lee `cuadro.anuncios`, no las casillas, y su `mensaje` es «producto:ángulo», la misma clave del plan. Sin estudio
  aprobado o sin anuncios asignados en el cuadro, no dice nada.
- **La evidencia del estudio no se escribe a mano.** `leerGeneral` necesita el mismo material y la misma nota de
  lenguaje que se le dieron a la IA: sin ellos borra toda la evidencia. `guardarBorrador` sólo deja pasar frases que ya
  estaban en el estudio guardado. Y hay de dos a cuatro personas en el estudio, pero `planCiclo.js` arma los conjuntos
  de intereses con las dos primeras.
- **«Las campañas no coinciden con la ficha» sólo avisa** (`src/lib/desajusteFicha.js`): desde la quinta parte del gasto
  en campañas que buscan otra cosa que lo que dicen los números del negocio. Alcance y tráfico no se juzgan; los
  formularios se dicen aparte, sin alarma. Nunca cambia la ficha.
- **La tabla de comparar enseña lo que DICE cada anuncio** (`creative{body}` en `ESCALERA_CREATIVO`, recortado a 240 al
  guardarlo en la revisión) y sus fechas (`creada`, `actualizada`). La concentración (`concentracionDeAnuncios`) sólo
  habla con cuatro anuncios con gasto o más.
- **Los formularios son un canal sólo de la tabla.** `canalDeTipo("cliente")` da `"formulario"`, pero la ficha sigue con
  WhatsApp y web. Un formulario no se compara con el número mágico de WhatsApp: sin número propio
  (`numeros.cliente.propio`) su veredicto es «Medir cuántos acaban en venta». Para darle número hace falta guardar su
  tasa de cierre en la ficha (no se hizo: los números del negocio los corrige la agencia).
- **Las referencias del recorrido son de partida, no medidas.** 70 / 25 / 20 / 50 / 30 % en
  `UMBRALES_RECORRIDO.esperado` y 30 / 20 % en `UMBRALES_FORMULARIO`. La pantalla lo dice; si se cambian, ahí.
- **Caída y desaparición del píxel son alertas distintas.** Caída: `pixel:evento:<ids>`, sólo con 50 o más la semana
  anterior. Desaparición: `pixel:desaparece:<ids>`, cero ahora con 10 o más antes, siempre grave. Un fixture con menos
  de 50 ya no dispara la caída.
- **`promoted_object` se pide como campo de prueba.** `listaEncendida(..., prueba)` lo manda sólo en el primer intento
  y lo suelta primero ante un #100, para no perder `learning_stage_info`. El cron no lee conjuntos: con varios píxeles
  mira todos. Sin probar contra Meta real.
- **`compras28` en `null` no es cero.** `comprasDelPixel` devuelve `null` si Meta falla, pagina o cambia la forma; sólo
  un número cuando leyó `Purchase`. Sin probar contra Meta real.
- **«¿Funcionó el cambio?» usa ventanas fijas.** Antes = días 15 a 30 (la de 30 menos la de 14); después = últimos 7;
  los días 8 a 14 no se usan. Por eso sólo juzga cambios de 7 a 14 días. Lo pausado se mira en lo que lo contenía; una
  campaña pausada entera no sale. Los umbrales (15 % de margen, 3 resultados) no están contrastados con cuentas reales.
- **Un cambio a la vez.** `unoALaVez()` marca el primero y hace esperar al resto `DIAS_PARA_UN_CAMBIO` (7). Si se
  cambian dos cosas juntas, «¿funcionó?» no sabe cuál fue.
- **Cada ROAS dice de dónde sale.** `OrigenRoas` con `meta`, `ajustado` o `estimado`. Un ROAS nuevo en pantalla lleva
  su etiqueta; ninguno es «estimado» hoy.
- **`conjuntoPorDefecto(canal, canales)` recibe los canales de la tabla.** Con varios y sin escoger da «3Q · Todos los
  canales»; el selector sólo ofrece los canales que hay.
- **La velocidad que se mide es la del servidor.** `probarEnlace` da `ms` hasta las cabeceras, desde el Worker, sólo en
  https y con 6 s de tope. Más de 5 s avisa en amarillo. No es la carga en un teléfono.
- **«Agregar un anuncio a este conjunto» (el paso del consejo) lo abre el propio panel 3Q** si quien lo aloja no trae
  `onAgregarAnuncio`: el mismo diálogo de «Reemplazar por uno nuevo», pero sin reemplazar a nadie (`soloAgregar`).
- **Las etiquetas de WhatsApp tienen UNA lista:** `ETIQUETAS_BASE` (`src/lib/kitWhatsApp.js`). La guía de montaje del
  plan las lee de ahí; antes nombraba otras cuatro.
- **Un #100 de Meta no siempre es «no es de esta cuenta».** `objetoDeLaCuenta` pedía `daily_budget` también a los ANUNCIOS, que
  no lo tienen: Meta contesta #100 «nonexisting field» y se leía como un id ajeno, así que no se podía pausar NINGÚN anuncio
  (ni por MCP ni con el interruptor de la pantalla). El presupuesto se pide con `conPresupuesto`, y `noEsDeAqui` (lib/anuncios.js)
  distingue el campo mal pedido (`esCampoQueNoExiste`: se lanza) del id que no se ve (null). Un Meta de mentira que no mira
  `fields` no ve esto: el de `tests/migracion/anunciosBorrador.mcp.test.js` es estricto.
- **Vigencia de un anuncio ≠ vigencia de una historia** (`src/lib/vigenciaAnuncio.js`, sólo el plan). Un anuncio corre semanas:
  se leen también sus `post.anuncio`, un día escrito manda sobre «diciembre» o «fin de año», «por ser su mes» y «regálale a mamá»
  son el Día de la Madre y «el décimo» caduca a los 7 días de su pago. «Para todo el mes» de un producto no es una vigencia, y
  «desde el 1 de diciembre» dice cuándo empieza. La oferta del mes que cita la temporada pierde sus frases vencidas (`ofertasVigentes`).
- **La campaña entera se hace por MCP**: plan_a_borrador_anuncios → editar_borrador_anuncios → revisar_borrador_anuncios →
  crear_campana_anuncios (en pausa, con `confirmado`), y agregar_anuncio para un conjunto que ya corre. Subir la pieza a la
  biblioteca de la cuenta es lo único que toca Meta sin `confirmado` (no gasta ni crea anuncios); agregar_anuncio no sube nada
  hasta el sí. `dar_por_revisado` es la palabra de una persona, y un texto nuevo borra el visto bueno del anterior. Un video tarda
  en Meta: se guarda sin `listo` y se vuelve a preguntar al revisar y al crear. SIN PROBAR contra Meta real en lo que escribe.
- **Presupuesto de campaña**: si lo reparte la campaña, su conjunto no tiene `daily_budget`; cambiar_presupuesto_anuncios lo
  cambia con `campana`.
- **Los textos de error no hablan de la pantalla en que se escribieron** («Escógela arriba»): el mismo error lo lee Claude. Se
  dice dónde se arregla (Anuncios → Cuentas y campañas), y `mcpEmpresa.js` traduce esa frase ENTERA: si cambia una, cambia la otra.
- **Varios textos por anuncio** van en `asset_feed_spec` (hasta 5 textos, 5 títulos y 5 descripciones; un carrusel, uno). Si
  Meta no lo admite, `crearCreativo` lo repite con el primero y avisa: el anuncio no se pierde. SIN PROBAR contra Meta real.
- **Formularios de Meta**: crearlos y leerlos pide `pages_manage_ads` (más `ads_management`, `pages_show_list` y
  `pages_read_engagement`), y ese permiso tiene que estar en la configuración de inicio de sesión de la app de Meta; leer los datos
  que dejan, `leads_retrieval`. La página acepta una vez las condiciones de clientes potenciales. Un formulario no se edita ni
  se borra: por eso pregunta antes de crearse.
- **Local**: Meta va por DISTANCIA (`custom_locations`, 1 a 80 km; 25 con categoría especial) y no admite a la vez el país. No se
  cuentan visitas: se optimiza el alcance. Un enlace corto de Google Maps no trae coordenadas.
- **Públicos**: «escribieron» por la API es Messenger e Instagram; quien escribió por WHATSAPP no se puede sacar de ahí: va como
  lista de clientes. Una lista exige haber aceptado sus condiciones en el Ads Manager, y sale del navegador ya cifrada. Advantage+
  y el original (manual) no se crean: se escogen en el conjunto. «Vieron un video» se arma en el Ads Manager.
- **El tamaño de un público decide el plan sólo cuando Meta lo dice**: `chico` es «existe y Meta no llega a unas 1.000». Uno que no
  existe o que se está llenando NO es pequeño, y la presentación no se quita nunca.
- **Un conjunto por idea** sólo con historial, 1.000 $ al mes, dos ideas o más del estudio aprobado y presupuesto para cada una;
  se apaga con `ajustes.porIdea: false`. En el borrador, cada anuncio lleva su `conjuntos` y `anunciosDelConjunto` lo respeta.
- **`piezaClave` no es `medio`**: la pieza está en R2 y todavía no en Meta. Un borrador así no se puede crear hasta subirla
  («Subir las N piezas», o `subir_piezas` por MCP).
- **Las piezas del mes y las sueltas de la galería llevan topes SEPARADOS** (`mediosDelCliente`): con un tope común, un mes lleno
  escondía las sueltas en Anuncios → Crear y en `buscar_para_anuncios`. Y donde el MCP pide la «clave» de una pieza acepta
  también su ID de la galería (`claveValida`, asíncrona: siempre con `await`).
- **El número de WhatsApp va en el CONJUNTO y no se puede cambiar** (`promoted_object.whatsapp_phone_number`; Meta: «immutable»).
  Sin él lo pone Meta, y NO siempre el de la página: una campaña de Baby Caleb salió con un número de prueba. `borrador.whatsapp` es OBLIGATORIO, se escoge
  antes, sale en Revisar y en el resumen de `crear_campana_anuncios`, y al crear se vuelve a leer. Meta no documenta el formato
  (se mandan sólo dígitos con código de país) ni qué contesta si el número no está vinculado: SIN PROBAR contra Meta real.
- **Agregar conjuntos a una campaña que ya existe es el mismo borrador con `enCampana`** (src/lib/enCampana.js). `crearCampana` borra lo
  que dejó a medias si algo falla: ahí borra SÓLO los conjuntos nuevos, nunca la campaña, que ya corre. No se guarda en
  `campanas_anuncios` (es única por campaña y «Activar» encendería lo de otro). Con presupuesto de campaña
  (`enCampana.reparte`), los conjuntos van SIN presupuesto ni puja propios y el de la campaña no se toca: comparten ése. Se compara
  con Meta al crear: si la campaña cambió de tipo desde que se armó el borrador, no se crea. «Lanzar» no va ahí: encendería la campaña entera. Probado en Meta real
  (2026-12-29) con presupuesto por conjunto y con presupuesto de campaña.
- **El número de WhatsApp de cada cliente se guarda** (`anuncios_clientes.whatsapp_anuncios`, 0107): la primera vez se escoge, después sale
  puesto (pantalla y Claude) y al crear queda el último que se usó. Un borrador de antes, sin número, no se crea hasta escogerlo.
- **Las ubicaciones van ESCRITAS y son pocas** (`POSICIONES`, src/lib/anuncios.js): feed, historias y reels de Facebook e Instagram, sin
  WhatsApp. Con sólo `publisher_platforms`, cuatro conjuntos salieron en el Ads Manager con el feed y las historias apagados; con la lista
  larga (Explorar, Marketplace, búsqueda, Messenger, Threads…), uno acabó en automático CON WhatsApp y no se supo por qué, porque el
  rechazo no se guardaba (2026-12-29). Por eso ahora lo que contesta Meta se guarda y se enseña con sus palabras (`nivel.rechazos`).
- **«Sólo la ciudad» de verdad va SIN `radius`** (antes se mandaban 10 km callando). La documentación siempre lo enseña con radio y admite
  de 17 a 80 km: si Meta lo rechaza, `crearConjunto` (worker/lib/conjuntoEnMeta.js) repite con 17 km y lo dice. Baja sólo lo que el error
  nombra: rechazar el radio no debe hacer perder las ubicaciones, ni al revés.
- **El saludo del chat y el mensaje ya escrito** (src/lib/saludoAnuncio.js) van en `page_welcome_message`, un JSON pasado como TEXTO dentro
  de `link_data` o `video_data`. Documentado para imagen a WhatsApp; en video y carrusel, no. Van los dos o ninguno. El tope de 300 es nuestro.
- **Apagar los textos con IA** (`text_generation: OPT_OUT`): Meta documenta encenderlos, no apagarlos. Que lo ACEPTE no dice que lo guarde:
  sólo se da por apagado si vuelve al leer el anuncio. Tiene su propio escalón, para no perder los demás retoques si lo rechaza.
- **`execution_options: ["validate_only"]` pregunta sin hacer el cambio** (documentado en /adsets y en /adcreatives; contesta
  `{ success: true }`). Lo usa `revisar_borrador_anuncios` con `probar_en_meta: true`. Un conjunto sólo se prueba dentro de una campaña que
  ya existe, y si Meta devolviera un id se para. Es la validación de campos: que la pase no garantiza la revisión del anuncio.
- **Encender un conjunto recién agregado enciende sus anuncios** (`anunciosPorEncender`): sólo si NINGUNO está encendido. Si hay alguno
  encendido, los que están en pausa los pausó alguien. Primero los anuncios y al final el conjunto: si uno falla, no gasta nada.
- **«Por qué ganó» no adivina** (src/lib/porQueGano.js): compara sólo anuncios con el MISMO tipo de resultado, sin los de poco gasto y con
  cinco resultados o más; a menos de un 10 % «van parejos» y no hay ganador. El porqué son los pasos donde supera en un 20 % la mediana
  de los demás; si no hay, lo dice. La duda sale del ángulo del estudio (cuadro o plan) y nunca del texto: por MCP, Claude recibe el
  texto y las dudas del estudio para PROPONERLA. Con menos de 50 resultados avisa que es una señal.
- **Un cliente puede tener VARIAS cuentas publicitarias (0111)** y todo lo de anuncios trabaja con UNA: `conCuenta`
  (worker/lib/cuentasAnuncios.js) da la misma capa de acceso puesta en ella, y quien la recibe no cambia nada. Lo que NO vale: leer
  `cuentas_anuncios` por `client_id` a mano (da una cualquiera): va `cuentaDelCliente`. Una tabla nueva con algo de lo que
  CORRE en la cuenta se declara en `POR_CUENTA` o en `COLUMNAS_POR_CUENTA`; lo del negocio es uno por cliente.
- **La primera cuenta del cliente tiene la clave vacía** y las demás su `act_…`: así lo de antes no se tocó y con una sola todo sale
  igual. La clave no se cambia al quitar otra cuenta: si se va la primera, la que queda NO hereda sus borradores ni su plan. Un id que
  sea uno por cliente y mes lleva `sufijoDeCuenta(acceso)`.
- **Sin decir la cuenta, con varias: leer da la primera y cambiar algo se niega** (409 con `escogerCuenta`; por MCP, también al leer).
  La pantalla la añade sola (src/lib/cuentaActiva.js): una llamada nueva a `/anuncios/clientes/<id>/…` pasa por su `deCliente`.
- **Se suma sólo donde lo otro también es del negocio entero**: «Tus ventas de la semana» suma el gasto de todas (con monedas distintas,
  lo dice y no suma) y el calendario junta lo que está en pauta en cualquiera. El informe mensual las enseña separadas. SIN PROBAR con dos cuentas reales.
