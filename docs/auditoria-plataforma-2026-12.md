# Auditoría profunda: del calendario de la agencia a una plataforma para empresas

Pedida por Juan el 2026-12-27. **Sólo auditoría: no se cambió ni una línea de código.** La pregunta: qué falla, qué
sobra, qué confunde y qué falta para que un emprendedor o una agencia que nunca lo ha visto cree su semana, su mes, sus
videos y sus reels «tal como lo hace Juan con Claude», en la pantalla y con su Claude a la vez.

## 0. La conclusión

1. **El producto que funciona hoy es «Claude + el calendario», no la pantalla.** En diciembre Claude subió 1.284 imágenes
   y 227 videos; el Estudio generó 566 y 70. La IA de texto del calendario casi no se usó. Lo que hay que vender es ese
   camino, y la pantalla es donde se ve, se aprueba, se corrige y se programa.
2. **El método de Juan no está guardado en el calendario.** Sólo 2 de 9 meses de diciembre tienen estrategia guardada; Baby
   Caleb y Rofer no tienen ni un estilo en el catálogo; el tipo de reel (UGC, con código, con IA) sólo está escrito en la
   idea. Una empresa nueva hereda recetas, pero no estilos, ni un plan con reels, ni las fechas de su país.
3. **La pantalla sigue siendo la de una agencia.** El modo negocio cambia el menú, el inicio y los ajustes; al entrar a la
   marca, al mes o a una publicación vuelve todo: «cliente», 8 primeros pasos, 6 pestañas, 10 apartados de marca, unos 40
   controles en una publicación.
4. **Está hecho para Panamá.** Fechas, moneda, impuesto, variante del español y el «hoy» del servidor.
5. **No se puede abrir a desconocidos todavía.** Hay tres fugas entre empresas confirmadas ejecutando, el tope de créditos
   se rebasa, no hay límite de intentos de contraseña y no se puede suspender ni borrar una empresa.

Orden propuesto (§10): cerrar la seguridad → país y marca en el alta → el método dentro (plan, estilos de fábrica, tipo
de video) → un MCP corto → adelgazar la pantalla → cobro.

## 1. Cómo se hizo

| Parte | Cómo | Qué NO se probó |
|---|---|---|
| Producción | Consultas de sólo lectura a D1 y al MCP del calendario (Rofer y Baby Caleb, diciembre) | — |
| Recorrido como empresa nueva | Worker en local, alta por `/plataforma`, Playwright a 1280 y 390 px, 38 rutas | IA, redes, Drive, publicar, un Claude real |
| Seguridad y dinero | Dos empresas de prueba en local (`tests/vivo/espacio.js`) y lectura del Worker | Producción; el tope bajo carga real |
| MCP | Los módulos reales cargados con node para contar y medir; lectura | El servidor desplegado y un Claude ajeno |
| Planificación | Las funciones puras ejecutadas para 2026–2038; lectura | La pantalla del asistente en navegador |
| Crear y marca | Grafo de imports y de exports con scripts; lectura | Abrir cada creador en navegador |

En cada hallazgo: **[E]** ejecutado o visto en el navegador, **[L]** leído en el código, **[P]** dato de producción.

## 2. Lo que dicen los datos de producción [P]

**Quién produce (diciembre de 2026):**

| Origen | Imágenes | Videos | Audio |
|---|---|---|---|
| Subido por Claude | 1.284 | 227 (6,1 GB) | 1 |
| Generado en el Estudio | 566 | 70 | 167 |
| Subido a mano en pantalla | 3 | 0 | 4 |

**Qué cuesta (diciembre, en dólares):** voz 10,97 · imágenes 9,04 · música 2,71 · control de calidad 1,89 · clasificar
«Lo mejor» 1,50 · director de arte 1,37 · sincronizar canción 1,04 · video 0,54 (17,31 en noviembre). Todo el texto del
asistente, guiones e informes, menos de 0,10. **Lo que una empresa le cuesta a la plataforma es voz, imagen, video y
música; el texto lo paga su propia membresía de Claude.**

**Cómo se hizo un mes de verdad:**

- **Rofer, diciembre:** 29 publicaciones (17 reels), sin estrategia guardada. El método está en el texto de cada idea:
  concepto por semana («Semana 2: así se planifica bien una obra»), mezcla fija (post, carrusel guardable, UGC de Alex,
  reel de código con voz, hasta 3 reels de IA), saludos sobrios en las fechas (Día de las Madres, Navidad, fin de año),
  una hora por formato y el mismo cierre con WhatsApp.
- **Baby Caleb, diciembre:** 162 publicaciones, con estrategia guardada. Lo que Juan le dio al plan: ritmo (3 al día, 2
  los domingos), productos por inventario, ofertas con vigencia, los días de décimo (4 y 15), fechas con trato especial
  (el 20, duelo nacional: no se vende; 24 y 25, sólo saludos) y un concepto por semana.
- **Rechazos del cliente en ese mes:** 12 de 28 reels, 7 de 39 posts, 3 de 28 carruseles, 4 de 67 historias.

**Lo que no se usa (filas en producción):**

| Función | Filas |
|---|---|
| Plantillas de plan, plantillas de imagen, recetas propias | 0 |
| Borradores de anuncios, campañas creadas desde el calendario | 0 |
| Ventas de la semana, voz del cliente, formulario de onboarding | 0 |
| Notas del equipo, avisos push, tendencias, sonidos propios | 0 |
| Tareas de cliente / rápidas | 4 / 2 |
| Banco de contenido de antes | 6 |
| Chat del director | Último mensaje: 15 de diciembre |
| Estilos del catálogo | Sólo D'CASA y Juancito Ads |
| Propuestas de marca | 8 sin decidir desde el 8–13 de diciembre |

**Lo que sí se usa mucho:** publicar (unas 2.400 salidas desde noviembre, 8 errores), historias automáticas, aprobación
del cliente (239 enlaces, 56 comentarios), cerebro (453 notas), «Lo mejor» (1.507 piezas), la galería.

**Otros datos:**

- Un mes vive en una sola fila: Baby Caleb, 274 kB; D'CASA, 277 kB. Cada cambio reescribe el mes entero.
- Almacenamiento: 15,5 GB. Más de la mitad de los archivos no está usada en ninguna publicación.
- Video con IA: 15 trabajos fallaron porque la cuenta de Kie se quedó sin saldo (no se cobraron). Topaz y Gemini Omni
  fallaron todas las veces (5 de 5).

## 3. Seguridad: lo que hay que cerrar antes de la primera alta

**Implementada (entrega 1, 0096), S1–S10.** Probada contra workerd y D1 en local (`tests/vivo/aislamiento.test.js`,
`tests/vivo/plataforma.test.js`); no contra una empresa real.

Hoy no hay ninguna empresa dada de alta (sólo la agencia, dos personas), así que nadie de fuera puede aprovecharlo aún.

| # | Qué pasa | Dónde | Arreglo |
|---|---|---|---|
| S1 | **Una empresa lee archivos de otra.** El enlace público sirve cualquier archivo cuya ruta esté escrita en el calendario, sin mirar de qué cliente es. Una empresa escribió en su publicación la ruta de un archivo de otra y lo leyó sin sesión [E] | `worker/lib/publico.js:425` (`mediaPermitida`), `worker/index.js:283` | Exigir que la clave cuelgue de `clientes/<cliente del calendario>/`; validar las rutas al guardar el mes |
| S2 | **Por esa vía se lee el secreto que firma los enlaces sin sesión**, que está en R2 (`firmas/vista-medios.key`) [E]. Con él se firman enlaces de exportar, de subir a la galería y el código del manual de otro espacio [L] | `worker/lib/medioVista.js:25` | Pasarlo a secreto del Worker y rotarlo |
| S3 | **Un calendario propio acepta el cliente de otra empresa**, y su enlace público enseña el nombre, Instagram, colores y logo ajenos [E] | `worker/lib/acceso.js:315` (`comprobarCliente` sólo mira a colaboradores limitados) | Comprobar que el `client_id` es del espacio en toda escritura; leer el cliente con su dueño en `publico.js` |
| S4 | Publicar firma una dirección pública de 3 días para cualquier clave `clientes/…` que venga en la publicación [L] | `worker/lib/publicador.js:448` | `claveDelCliente` como ya hace `anuncios.js` |
| S5 | **El tope de créditos se rebasa en paralelo** (el gasto se apunta al entregar) y **falla abierto**: sin fila de plan no hay tope, y el alta la guarda fuera de la tanda [L] | `worker/lib/configIA.js:232,408`; `plataforma.js:296` | Reservar el costo estimado de lo que está en cola; negar por defecto a quien no tenga plan; tope de trabajos a la vez |
| S6 | **Sin límite de intentos:** 12 contraseñas malas y la buena entró [E]. `/oauth/register` crea filas sin sesión [E] | `worker/index.js:306`, `sesion.js:254` | Límite por correo e IP en acceso, OAuth e invitación |
| S7 | **No se puede suspender ni borrar una empresa.** Con el crédito en 0 sigue publicando y subiendo; borrar el usuario no limpia R2 ni PostPeer [L] | `worker/lib/plataforma.js` | Estado activa / suspendida / baja leído en la sesión, el MCP y el cron; borrado que recorra R2 |
| S8 | Sin cuota de almacenamiento: un archivo binario de 30 MB entró sin más [E]; por trozos, hasta 200 × 50 MB | `worker/index.js:437`, `rutas/trozos.js:26` | Cuota por plan y tipos permitidos |
| S9 | Los Claudes conectados no se desconectan al cambiar la contraseña; no hay lista de sesiones ni de conexiones [L] | `worker/lib/sesion.js:288` | Revocar al cambiarla; lista con «Cerrar» |
| S10 | `corregir_pieza` gasta sin preguntar (`confirmado: true` fijo) [L] | `worker/lib/estudio/herramientasDiseno.js:499` | Pedir el sí por encima del umbral |

Las tres primeras deben entrar como casos nuevos en `tests/vivo/aislamiento.test.js`.

**Qué gasta y si pasa por los créditos de la empresa:**

| Gasto | Créditos | Tope |
|---|---|---|
| Texto, imagen, video, voz, música, analizar video | Sí | Sí, con la carrera de S5 |
| Scrape Creators | No | Sólo lo automático; el tope lo fija la propia empresa |
| Render de video en el Container | No (costo 0) | No; 2 instancias para todos |
| Almacenamiento y descarga de R2 | No | No |
| PostPeer, límite de la app de Meta, saldo de Kie y ElevenLabs | Compartidos | Una empresa ruidosa o un saldo en cero para a todas |

## 4. El primer día de una empresa (recorrido en navegador)

**Ya funciona [E]:** la invitación crea la cuenta y entra; volver a entrar respeta la dirección; el enlace de contraseña
nueva; `/plataforma` cerrada para la empresa; ningún desborde horizontal a 390 px; «Abrir en Claude» abre y copia.

| # | Qué pasa | Dónde | Arreglo |
|---|---|---|---|
| D1 | **El modo negocio se acaba al salir de Inicio.** La página de la marca muestra «Primeros pasos 0 de 8» («La ficha del cliente», «7 maletas») contra el «Para empezar 0 de 5» del Inicio, 6 pestañas, 10 apartados en Marca, «Editar cliente», «Eliminar cliente», «ADN en GitHub», «Lo que contrató el cliente» [E] | `modoNegocio()` sólo se usa en 5 archivos; `ResumenCliente.jsx:62` | Modo negocio en la marca, el mes, Crear y el panel |
| D2 | **Poner el logo no se puede terminar.** Lo subí en la ficha: sale en la cabecera, pero «El logo: falta» sigue. Hay tres logos (ficha, kit, firma). «Subir el logo» lleva al kit, que está al fondo de una página de 5.124 px y no tiene campo de archivo. El color de la ficha no llega al kit [E] | `src/lib/primerosPasos.js:30`; `EstudioKit.jsx:540,599` | Un solo «Tu logo y tus colores» que escriba los tres |
| D3 | El logo de la ficha se guarda como `data:` dentro de la fila del cliente, contra la regla de oro 6 [E] | `ClientModal.jsx` | Subirlo a R2 |
| D4 | «Para empezar» sólo abre el paso 1; los otros cuatro son títulos sin botón. Quien no tiene Claude no tiene salida desde Inicio. «Planea tu primer mes» queda hecho con una sola publicación [E] | `InicioNegocio.jsx:96` | Pasos desplegables y «Lo hago después» |
| D5 | **Una publicación tiene unos 40 controles** y habla de un cliente que la empresa no tiene: «Agregar idea: para que el cliente la revise», «Aprobada por el cliente», «¿Qué aprueba el cliente?», «Hilo del equipo», «Lo lleva», «Tareas», «Historial», «Se va a pautar». La pestaña Idea mide 2.158 px en el teléfono [E] | `calendario/dialogos.jsx:37`, `trabajo.js:79`, `PorProgramar.jsx:137` | En negocio: formato, idea, texto, pieza y Aprobar; lo demás en «Más» |
| D6 | Los ejemplos son de otro cliente: «Una mamá abre el sofá cama…», «4 anuncios del sofá cama» [E] | `PostSidePanel.jsx:461`, `ChatPanel.jsx:2076` | Ejemplos neutros o con el rubro de la empresa |
| D7 | El chat se llama «Agente de la agencia · Conoce todos tus clientes» y enseña «Sonnet 5 · Alto» [E] | `ChatPanel.jsx:1487` | Nombre y textos de negocio; sin etiqueta de modelo |
| D8 | Los fallos salen en jerga: «No se pudo generar «textoPieza»… llave de IA», «GOOGLE_AI_KEY, FAL_KEY, HF_KEY…» [E] | `PostSidePanel.jsx:244`, `Estudio.jsx:969` | «Ahora no se pudo» con el botón de ayuda |
| D9 | 31 textos mandan a «Ajustes → Integraciones», que en los ajustes simples no existe; otros piden `META_APP_ID` o «Anuncios → Campañas de la agencia» [E] | Resultados, Publicar, Bandeja, Drive | Enlazar a «Tus redes» o a «Pedir a Juancito Ads» |
| D10 | «Ajustes avanzados» pasa de 5 secciones a 15 (9.160 px) con los pasos de Google Cloud y Cloudflare; «Ver todo» añade Auditorías, Equipo, Bandeja, Mi día [E] | `Ajustes.jsx`, `NavPrincipal.jsx` | Quitar de una empresa lo que no puede hacer |
| D11 | `/claude` sin conectar deja pulsar «Abrir en Claude», que allí no significa nada. 29 tarjetas; una dice «el método de la agencia… de cualquier cliente». El conector se llama «Calendario Juancito Ads» [E] | `AccionesClaude.jsx`, `recetas.js:255` | Conectar primero; 8–10 tarjetas |
| D12 | «Necesito ayuda» y «Pedir una recarga» mandan el aviso sin dejar escribir nada; sin número de WhatsApp puesto no hay contacto. El login dice «pídenos un enlace» sin a quién [E] | `Login.jsx:136` | Un campo de texto y el contacto visible |
| D13 | En el teléfono la rejilla del mes empieza a 1.963 px; las 6 pestañas se enciman; Números mide 19.611 px [E] | `CalendarView.jsx`, `BarraPestanas.jsx` | El mes arriba; 4 pestañas |
| D14 | Cerrar la pestaña del navegador con una idea abierta deja publicaciones vacías (2 veces) [E] | `PostSidePanel.jsx` (guarda al desmontar) | No crear la publicación hasta que tenga algo |
| D15 | El registro de `/plataforma` dice «Juan: abrió su cuenta» cuando la abrió la empresa [E] | `worker/lib/plataforma.js` | Firmar con quien aceptó |

**Pasos hasta la primera publicación lista:** 7 acciones con archivo propio, 6 como idea (entre unos 40 controles). Por
Claude: 3 pasos fuera de la aplicación más la tarjeta; no probado de punta a punta.

## 5. Planear la semana y el mes

**Cómo decide hoy el código** [L+E]: una sola función (`planDelAsistente`) para la pantalla y para `preparar_mes`. Días y
formatos salen del plan semanal o de una de 9 plantillas; el tipo de contenido, de un ritmo fijo por día de la semana; el
producto rota por el catálogo; una fecha especial cambia el tipo del día; la pauta se marca sola. Para Claude quedan la
estrategia, escribir y toda la producción.

| # | Qué pasa | Dónde | Arreglo |
|---|---|---|---|
| P1 | **Las fechas son sólo de Panamá** (Mártires, las de noviembre, Madre el 8 de diciembre, duelo del 20). Mayo de 2027 sólo trae el Día del Trabajo: faltan la Madre de México, Colombia, EE. UU. y España, Reyes, Buen Fin, Hot Sale, Amor y Amistad [E] | `src/lib/fechasEspeciales.js:74-128` | Catálogo por país más uno común; el país se pide en el alta |
| P2 | **El «hoy» del servidor es el de Panamá** en 27 llamadas a `fechaEnZona()` sin zona. Para España, el mes se prepara con el día equivocado 6–7 horas diarias [E] | `herramientasTextos.js:343,515`, `marca/manual.js:84,302`, `estudio/lote.js:299`, `publicador.js:538`, `configIA.js:360` | `zonaDe(acceso)`, como `meses.js:108` |
| P3 | **Un negocio nuevo sin plantilla recibe 26–27 posts de imagen:** sin reels, sin carruseles, sin hora, sin domingo [E] | `planSemanal.js:167`, `asistenteMes.js:144` | Tres preguntas en el alta que eligen la plantilla |
| P4 | **7–9 publicaciones salen «Va a pauta» solas** aunque no haya cuenta publicitaria; se escriben como anuncio y la revisión les exige WhatsApp [E] | `herramientasTextos.js:531`, `pauta.js:313` | No sugerir pauta sin cuenta o con anuncios apagados |
| P5 | Día de la Madre y Navidad están como «feriado», y sólo «comercial» dispara el día de promoción. El 25 de diciembre publica «7 maletas» [E] | `fechasEspeciales.js:91`, `pilares.js:146` | Separar «es feriado» de «vende» y de «sólo saludo» |
| P6 | Una fecha en domingo no genera pieza ese día; no hay cuenta atrás, sólo la víspera [E] | `pilares.js:138` | Pieza el día de la fecha y arco de 3–7 días |
| P7 | **No existen quincena, día de pago ni temporadas por rango** (lo primero que Juan puso en Baby Caleb: «décimo del 4 y del 15») | — | «Días de cobro» por espacio y temporadas con rango |
| P8 | **Claude no puede ver ni añadir las fechas propias ni tocar el plan semanal.** «Mi plan del mes» pregunta cuántas por semana y no hay dónde guardarlo [L] | `accionesClaude.js:52`, `herramientasTextos.js:107` | Herramientas de fechas del negocio y de plan semanal |
| P9 | **«Mi semana» no existe.** `preparar_mes` sólo acepta un mes; la acción de la semana crea a mano, fuera del método [L] | `herramientasTextos.js:512`, `accionesClaude.js:65` | `preparar_mes` con `desde` y `hasta` |
| P10 | Las semanas se parten entre meses, cada mitad con su concepto [E] | `planMes.js:36` | Que la semana partida herede el concepto vecino |
| P11 | La regla de precios sólo entiende `$`, `B/.` y dólares: «45 €» no se detecta y «$ 25.900» se lee 25,9 [E] | `src/lib/fidelidad.js:15` | Moneda y formato por espacio |
| P12 | El voseo se marca como error y se «corrige», aunque se ofrecen las zonas de España, Argentina y Uruguay [E] | `idioma.js:15`, `revisionMes.js:36` | Variante del español por espacio |
| P13 | **La publicación no sabe qué tipo de video es** ni con qué estilo (coincide con producción) [L+P] | `asistenteMes.js:214` | `post.produccion = { como, estiloId }`, decidido en el plan |
| P14 | En pantalla hay cuatro caminos para hacer un mes, y la estrategia pide hasta 15 decisiones con «Ascensión», «7 maletas», «Diferenciador» [L] | `AsistenteMes.jsx:229`, `PlanWizard.jsx`, `EstudioLote.jsx` | Uno solo; dos preguntas y lo demás propuesto |
| P15 | Una fecha propia `02-30` se acepta [E]; dos `toISOString` para un día [L] | `fechasEspeciales.js:140`; `worker/index.js:217`, `exportarPiezas.js:140` | Validar; `fechaEnZona` |

**Sin error [E]:** fechas móviles 2026–2038 (Pascua, Carnaval, Black Friday), meses de 28 y 31 días, cambio de año, y
preparar el mes dos veces (no duplica).

**Lo que la pantalla aplica y Claude no:** el planificador que mira el mes entero, el revisor de tanda, elegir casilla por
casilla qué ajustes entran, las horas en bloque. **Lo que Claude aplica y la pantalla no:** el estilo de la marca y los
avisos al guardar cada campo.

**Cableado a Panamá o a la agencia que le llega a una empresa ajena [L]:** «agencia en Panamá» en 18 prompts
(`director.js:425,578`, `kitMarca.js:727`, `estudioMercado.js:1257`, `revisionMes.js:158`, `informes.js:194`…); «Juancito
Ads» en 16 sitios (`guionAnimadoIA.js:54`, `directorMusical.js:181`, `auditorias.js:158`, `push.js:81`…); ITBMS al 7 %,
balboas, Yappy, ACH y el teléfono de 8 cifras (`numerosNegocio.js:33`, `kitWhatsApp.js:50`, `formularioCampos.json`,
`enviarCliente.js:9`); y Rofer y Alex por nombre en el manual del editor, que se hereda (`manualEditor.js:63-181`).

## 6. Crear, estilos y presets

| # | Qué pasa | Dónde | Arreglo |
|---|---|---|---|
| C1 | **Un espacio nuevo arranca sin estilos.** El método que se copia al alta trae recetas, estructuras y plantillas de plan; no estilos de marca ni de video [L] | `worker/lib/plataforma.js:552-600` | Estilos de fábrica (abajo), elegidos en el alta con vista previa |
| C2 | **El catálogo de estilos sólo lo lee Claude.** Ningún creador de la pantalla lo consulta [E] | `resolverEstilo` sólo en `worker/lib/marca/manual.js:303` | Que toda creación resuelva el estilo igual |
| C3 | El estilo real de Baby Caleb vive fuera, en su `05_receta.json` (lienzo, colores con papel, retícula, escala, logo, negativos) [P] | `agencia_workspace` | Importarlo; es el molde de un estilo de fábrica |
| C4 | El modo negocio no llega a Crear, al Estudio, a Marca ni al panel [E] | `grep -rl modoNegocio src` → 5 archivos | Ver D1 |
| C5 | **37 modelos de imagen y 32 de video** en el selector, más «Prueba (gratis)» y filtros por creador [E] | `EstudioCompositor.jsx:611`, `estudioCatalogo.js` | Tres calidades con su costo; los nombres, sólo para la agencia |
| C6 | «A mano» ofrece tres ideas de estilo a la vez (tipo de pieza, estilo, plantilla) y ninguna es el catálogo de Marca [L] | `EstudioCompositor.jsx:248-330` | Un selector «Estilo» con miniatura |
| C7 | El mismo video tiene cuatro juegos de nombres [L] | `EstudioCompositor.jsx:44`, `FlujoReel.jsx:55`, `seccionPublicar.jsx:685`, `estilosMarca.js:19` | Una constante compartida |
| C8 | Unas 9 formas de poner una pieza en el panel; 9 controles en la cabecera del mes («Mes» y «Ver el mes» juntos son cosas distintas); 5 selectores de imagen [L] | `seccionPublicar.jsx:647`, `CalendarView.jsx:1012` | Diseñar / Subir / De mi galería; un selector con pestañas |
| C9 | Marca → Kit y voz son 10 tarjetas, 4 sobre «estilo de video» [L] | `cliente/Marca.jsx:60` | «Logo y colores · Estilos · Voz y música · Mi negocio» |
| C10 | **No se saca la marca de un logo, un Instagram ni una web** [E] | `worker/lib/estudio/kit.js:180` | Paleta desde el logo; el Instagram como moodboard (`prepararKitDesdeImagenes` ya hace la mitad) |
| C11 | El candado de marca en una empresa de una persona: su Claude propone y ella misma tiene que aprobar en otra pantalla. En la agencia, 8 propuestas llevan dos semanas sin decidir [L+P] | `worker/lib/marca/candado.js:48` | Con un solo miembro, guardar directo; en la agencia, avisar con un clic |
| C12 | 19 `window.confirm`, uno sin tilde («Eliminar esta publicacion?») [E] | `CalendarView.jsx:587,603,747,1096` y 13 más | Un diálogo propio |
| C13 | Topaz y Gemini Omni fallan siempre [P] | `estudioCatalogo.js` | Corregido con los datos: Gemini Omni 1.0 sí funcionó; 1.2 falló 3 de 3 (tarda y Kie corta) y Topaz 2 de 2 (sin conexión). Sólo esos dos quedan `enPausa` |

**Un solo camino por tipo de pieza:**

| Pieza | Caminos hoy | Dejar |
|---|---|---|
| Post | 9 (panel, A mano, chat, lote, «muchas», recetas, dos «recrear», «otra igual») | Panel → Diseñar; en lote, el paso Diseñar del mes |
| Carrusel | 4 | `FlujoCarrusel` |
| Historia | 3 | La del panel |
| Reel con código | Menú de 3 niveles | `VideoAnimado` con la plantilla como primer paso |
| Reel con IA | 3 | `FlujoReel`; «clip rápido» pasa a «Animar» |
| Reel UGC | 4 | El guion en la pestaña Idea |
| Con canción | 3 | `CrearConCancion` |
| El mes | 4 | `AsistenteMes` |

**Estilos de fábrica propuestos** (cada uno con la forma del `05_receta.json`, teñido con el logo y los colores):

| Tipo | Estilos |
|---|---|
| Post y anuncio | Producto limpio · Oferta fuerte · Editorial claro · Educativo guardable · Testimonio |
| Carrusel | Paso a paso · Errores comunes · Antes y después · Qué incluye (4 de las 14 estructuras) |
| Historia | Recordatorio u oferta · Pregunta · Detrás de cámaras |
| Reel con código | Texto cinético con voz · Juego «¿cuál escogería?» (el de Rofer) · Producto que salta · Respondo tu comentario |
| Reel con IA | Producto en uso · Problema y solución · Cierre con foto real |
| Reel UGC | Probé varios · Error común · Reseña (3 de las 22 formas de gancho) |
| Con canción | Letra grande sobre fotos · Letra y producto |
| Voz y música | 4 voces; 6 pistas por ánimo; los 283 efectos, escondidos |
| Motores | Imagen: Rápida, Buena, Máxima. Video: Veo 3.1 Lite, Kling 3, Seedance 2 |

Los reels «de juego», «en fases» y «la flota en ráfaga» de Rofer, y los carruseles guardables, son los mejores candidatos
para convertirse en estilos de fábrica: hoy sólo existen como videos ya hechos.

## 7. Trabajar con Claude por MCP

**Tamaño [E]:** la agencia ve 129 herramientas (192 kB, unos 55.000 tokens); una empresa en modo negocio, 79 (unos
31.000 tokens) antes del primer mensaje. 43 piden `codigo_manual`.

| # | Qué pasa | Dónde | Arreglo |
|---|---|---|---|
| M1 | **La receta principal pide herramientas que la empresa no ve** (`identidad_video`, `listar_videos`, `tiempos_locucion`, `kit_edicion`). El test sólo mira las 9 acciones [E] | `src/lib/recetas.js:254-287`, `mcpEmpresa.js:19-30` | Variante de negocio y el test sobre toda receta visible |
| M2 | **Subir un archivo depende de que el entorno de Claude salga a la red hacia el calendario**; las instrucciones de negocio no dicen el dominio ni dan otra salida [L] | `mcpEmpresa.js:71-76` | Decir el dominio; un tercer camino: enlace que abre «Subir» en esa publicación |
| M3 | **El primer paso se queda «propuesto».** «Que Claude conozca mi marca» guarda 4 notas que el candado deja pendientes; dos textos mandan a sitios distintos [L] | `rutas/mcp.js:266`, `candado.js:27,97` | Ver C11 |
| M4 | **«El contenido de esta semana» no se puede hacer como está escrito:** `ver_calendario` sólo acepta un mes y no dice si la pieza ya tiene imagen o video [L] | `herramientasServidor.js:224,248` | Rango de días y una línea de estado por pieza |
| M5 | Tres voces sobre quién escribe: las instrucciones dicen Claude; `preparar_mes` termina mandando a `escribir_textos`; las recetas de imagen dicen `disenar_piezas` y un prefijo las contradice [E] | `herramientasTextos.js:571`, `recetas.js:481` | Una sola voz por modo |
| M6 | Tres reglas opuestas sobre cuántas preguntas hacer [E] | `mcpEmpresa.js`, `recetas.js:495` | Una |
| M7 | «La agencia» en 12 herramientas visibles para una empresa (16 frases) y en resultados [E] | `mcpEmpresa.js:40-46` | Textos por modo, no reemplazos |
| M8 | Descripciones visibles que nombran herramientas ocultas; `ver_estudio` lista modelos apagados [E/L] | `estudio/herramientas.js:641` | Filtrar por lo encendido |
| M9 | El código del manual vale por cliente, no por pieza, y caduca con cualquier cambio del kit hecho en pantalla [L] | `marca/manual.js:82` | Que no caduque por cambios menores |
| M10 | `resolverCliente` acepta coincidencias parciales: con nombres parecidos puede escribir en otro cliente [L] | `worker/lib/mcp.js:247` | Si hay más de una, preguntar |
| M11 | **Un mes de 20 piezas son unas 130 llamadas** (estimación), porque los textos se guardan uno por uno [L] | — | `guardar_textos` en lote |
| M12 | Cada `editar_publicacion` lee todos los calendarios del espacio y reescribe el mes entero [L] | `mcp.js:262` | Buscar por mes; a medio plazo, una fila por publicación |
| M13 | Cambios de Claude en la galería, la papelera y el cerebro no avisan a la pantalla; no hay señal de «Claude está escribiendo» [L] | `estudio/herramientas.js:883-946` | `difundir()` |
| M14 | Faltan recetas: reel UGC producido, reel con IA, reel con código, mes completo con piezas, semana desde cero, «publicar ya» [L] | `src/lib/recetas.js` | Ver §9 |

**Bien resuelto [L]:** escribir en el calendario a la vez desde Claude y la pantalla (versión, 3 reintentos, aviso de
recarga, junta por campo); lo apagado a una empresa se esconde y además se niega.

**El camino corto propuesto (6 llamadas):** `empezar` (marca, estilo, código, estado, fechas y siguiente paso) → `plan`
(estrategia y preparar, con frecuencia y rango) → `metodo_de_textos` → `guardar_textos` en lote → `subir_pieza` (se pone
sola en la publicación) → `programar`.

**Qué fundir o quitar para una empresa** (objetivo: 25–30 herramientas, menos de 12.000 tokens):

| Herramientas | Qué hacer |
|---|---|
| Crear, editar, mover y eliminar publicación | Una |
| Programar, programar lo aprobado, cancelar | Una |
| Subir, confirmar subida, poner en publicación | Un solo paso |
| Manual de pieza, estilos de marca, guía de diseño | Una |
| `escribir_textos`, `disenar_piezas`, `corregir_pieza`, `recrear` | Fuera por defecto; son el plan «sin código» |
| Avisos, bandeja, informes, enlace del cliente, formulario, tareas, kit de WhatsApp | Sólo para agencias |
| Las 7 de anuncios | Ocultas hasta que haya cuenta publicitaria |
| `listar_clientes` y el parámetro `cliente` | Opcional con una sola marca |

## 8. Qué quitar, esconder o fundir

**Sin uso en producción (candidatos a retirar o a no enseñar a una empresa):** plantillas de imagen, banco de contenido de
antes (`ContentBankPanel`, `BancoSelector`), tendencias, sonidos propios, notas del equipo, push, ventas de la semana,
voz del cliente, crear campañas por API (congelado), `PlanWizard`, `EstudioMuchas`, el chat del director como camino de
creación.

**Código sin uso [E]:** `src/components/anuncios/RevisarCampanasDia.jsx` (nadie lo importa); `src/lib/componer.js` y
`seleccion.js` (sólo su test); 96 funciones exportadas sin uso (7 en `db.js`, 5 en `loteAnuncios.js`, 6 en
`numerosNegocio.js`, `DEFAULT_CATEGORIES`, `PALETTE`, `categoryHue`); `/api/estructuras-guion` sin cliente; dos paneles de
tareas vivos (`TaskPanel.jsx`, 998 líneas, y `PanelTareas.jsx`).

**Para una empresa, esconder:** Referencias y Anuncios (en «Más» hasta que conecte); de Marca: formulario, Drive, música
y efectos, WhatsApp, números; del panel: lo lleva, hilo, tareas, historial, etapa, «¿qué aprueba el cliente?»; de
Ajustes: IA, integraciones, manuales, copia de seguridad, editor de video; Auditorías, Equipo, Mi día.

**Palabras:**

| Hoy | Para un emprendedor |
|---|---|
| Cerebro | Lo que sé de tu negocio |
| Kit de marca | Tu marca |
| Lote | Varias a la vez |
| Receta | Guía paso a paso |
| Director | Diséñala por mí |
| Pauta | Anuncio pagado |
| 3Q | Revisión de anuncios |
| Número mágico | Lo máximo que puedes pagar por cliente |
| 7 maletas | Motivos de compra |
| Gancho | Primera frase |
| UGC | Video grabado por una persona |
| Estudio | Mis diseños |

## 9. Qué añadir

1. **El alta en cuatro preguntas:** país; qué vendes y a quién; logo e Instagram (la marca se propone sola); cuántas por
   semana y si grabas tú. De ahí salen fechas, moneda, idioma, plan con reels y estilos de fábrica.
2. **«Tu logo y tus colores» en un solo sitio**, con la paleta sacada del logo.
3. **Estilos de fábrica** con vista previa y «crear el mío» desde 3–5 piezas que le gusten.
4. **El tipo de video como dato** de la publicación y del plan semanal.
5. **«Planear mi semana»** y **«Planear mi mes»** en cuatro pasos: qué empujas y qué oferta hay → el mes armado con
   fechas, días de cobro y el tipo de cada reel → escribir todo → una pieza de muestra y luego el resto.
6. **Fechas del negocio y días de cobro**, editables en pantalla y por Claude; fechas «sólo saludo» y «no se vende».
7. **Recetas nuevas:** mes completo, semana, reel UGC, reel con código, reel con IA, carrusel guardable, saludo de fecha.
8. **Guardar como estilo lo que salió bien** desde una pieza aprobada, con un clic.
9. **Subir sin red abierta:** Claude entrega el archivo y un enlace del calendario lo recibe en esa publicación.
10. **Para el dueño de la plataforma:** fallos por empresa, aviso al 80 % del crédito, saldo de cada proveedor con
    alarma, entrar como la empresa en sólo lectura, suspender y borrar.
11. **Marca blanca completa** para agencias: título, imagen de vista previa, icono, push y las páginas `/ventas`, `/voz`
    y `/formulario` con la firma de la empresa.
12. **Planes:** precio, periodo, límites (marcas, miembros, almacenamiento, publicaciones) y cobro.

## 10. Plan por entregas

| # | Entrega | Tamaño | Contiene |
|---|---|---|---|
| 1 | Puerta cerrada | Mediana | S1–S10, con sus casos en la prueba de dos espacios |
| 2 | País y zona (**implementada**, 0097; tasas y fechas sin contrastar) | Mediana | P1, P2, P5, P11, P12 y los textos cableados; el país en el alta |
| 3 | Tu marca en un paso (**implementada**; el Instagram, sin probar contra Meta real) | Mediana | D2, D3, D4, C10, C11 |
| 4 | El método dentro (**implementada**; los creadores con el estilo, sin probar con la IA real) | Grande | P3, P4, P6–P9, P13, C1–C3; estilos de fábrica; mes y semana en cuatro pasos |
| 5 | Un Claude corto (**implementada**: de ≈28.600 a ≈6.600 tokens; sin probar en un claude.ai real) | Mediana | M1–M14 y las recetas nuevas |
| 6 | Modo negocio de verdad (**implementada**; la prueba fija está en `tests/vivo/navegador.test.js`, «un NEGOCIO en el teléfono») | Grande | D1, D5–D13, C4–C9, C12; retirar lo que no se usa |
| 7 | Vender (**implementada**, 0098: precios, límites y cobro se configuran en /plataforma; el correo y el registro, apagados hasta poner la llave; sin cobro automático con tarjeta) | Grande | Planes, cobro, correo, registro abierto, marca blanca, panel del dueño |

Las entregas 1 y 2 son condición para la primera empresa de fuera. La 3, la 4 y la 5 son las que hacen que «crear como
Juan» sea cierto para otro.

## 11. Sin verificar

- Nada se probó contra producción, salvo las lecturas de datos. Ningún Claude ajeno se conectó de verdad.
- La IA, Meta, PostPeer, Drive y publicar no se probaron (sin llaves en local).
- Las 130 llamadas por mes y los tokens son estimaciones sobre el código.
- El tope de créditos en paralelo y el reparto del cron con muchas empresas se leyeron; no se cargaron.
- No se sabe si el secreto de S2 se leyó alguna vez; con dos personas de confianza es improbable, pero rotarlo es barato.
- No se auditaron a fondo: video (`herramientasVideo.js`, `herramientasReel.js`), anuncios, OAuth, el Container y las
  páginas `/aprobar` e `/informe`.
