# Propuesta: que el calendario cree como «mi Claude», sin depender de él

Estado a 2026-12-08: **auditoría hecha (sólo lectura: código, base de datos de producción, las skills personales y
`agencia_workspace`); nada construido.** Pedido de Juan: «el día que en Claude no tenga créditos, que el calendario lo
pueda hacer solo», y «que cualquier otro Claude que se pegue al MCP pueda hacer contenido con la misma
profesionalidad y estilo de marca».

La conclusión en cuatro líneas:

1. **El director del calendario no es tonto: está configurado con un modelo débil.** En Ajustes → IA, TODO lo de
   texto (director, asistente, guiones, redacción, prompts, análisis) va con *Muse Spark Contribuidor* de Meta, el modelo
   base es Haiku con razonamiento medio y el presupuesto es de 10 $/mes. Con eso no razona como Claude Opus.
2. **La mitad del método no está en el calendario.** Vive en la cabeza de «mi Claude»: las skills personales
   (`videos-dcasa`, `prompt-maestro`) y `agencia_workspace/00_Estandares_Agencia/`, que el calendario nunca importa. Otro
   Claude con sólo el MCP no lo ve, y en D'CASA ve lo CONTRARIO de lo que aprobó la dueña.
3. **Lo que SÍ está guardado se obedece a medias.** (Corregido el 2026-12-08: la primera versión decía que no había
   nada.) El calendario guarda identidades de video, estilos de video, estilos de edición y pautas de 57DMC, Baby
   Caleb, Feria del Lente, Rofer y Juancito Ads (§1.7). El servidor impone SOLO la identidad (subtítulos, músicas,
   efectos); el estilo de video («Lyric híbrido PRO») y las pautas de video entran únicamente si el Claude de turno los
   pide, porque ningún cliente tiene `identidadVideo.estiloId` y `crear_video` no lee las pautas.
4. **Por MCP no se puede «publicar ya».** Sólo programar; si la hora ya pasó, el servidor lo rechaza.
5. **«No puedo subir el video»** no es un permiso del calendario: `subir_a_galeria` necesita o un enlace https público
   del archivo o que Claude ejecute `curl` contra el calendario. Un Claude sin ejecución de código, o con la red de su
   entorno cerrada al dominio del calendario, no puede subir un archivo que le pasaron en el chat (§1.5).

La propuesta, en una línea: **meter el método en el calendario (una sola fuente de verdad), hacer que el servidor
lo imponga en vez de esperar que Claude lo recuerde, y poner un Claude DENTRO del calendario** que trabaje con las
mismas herramientas que el MCP, pagado por token con la llave de la aplicación (no con la suscripción de claude.ai).

---

## 1. Lo que se encontró

### 1.1 La IA propia del calendario ya existe y ya se paga aparte

- El calendario llama a la API de Anthropic con **su propia llave** (`worker/lib/anthropic.js`), por token. **No gasta
  la suscripción de claude.ai**: cuando a Juan se le acaban los créditos de su Claude, la llave de la aplicación sigue.
- Quién escribe lo decide el espacio en Ajustes → IA (`worker/lib/configIA.js`). Hoy, en producción:

  | Ajuste | Valor actual | Lo que significa |
  |---|---|---|
  | Modelo base | Haiku | El más pequeño de Claude |
  | Razonamiento | medio | |
  | Por función (prompts, asistente, guiones, redacción, lectura, análisis, general) | `muse-contribuidor` | Meta Muse Spark: sin razonamiento, sin caché, sin búsqueda web |
  | Presupuesto | 10 $/mes, «avisar» | Avisa pero no frena |

- Gasto del último mes (consumo_ia): la IA de texto costó **centavos** (director de arte 0,24 $, asistente 0,15 $,
  guiones 0,02 $). Lo caro fue voz (19 $), video (16 $) e imágenes (13 $). Subir el texto a Claude Opus cuesta poco al
  lado de eso.

### 1.2 El «director» de la aplicación

- `/crear/director` es el asistente de chat con herramientas (`worker/rutas/chat.js`): un bucle de **8 vueltas como
  mucho**, con parte de las herramientas del MCP. Varias se ejecutan **en el navegador**: si se cierra la pestaña, se
  para. Para un video de muchos pasos, 8 vueltas no alcanzan.
- Los demás «directores» (guion animado, director musical, carrusel, fichas de diseño) son **una sola llamada** con
  un prompt fijo; el guion animado reintenta una vez si falla la validación.
- La aplicación **mira sus imágenes** (control de calidad con visión y una corrección automática), pero **no mira sus
  videos**: `ver_cuadro` y la revisión de video existen, pero nadie los llama solo.
- Por MCP, `corregir_pieza` manda la indicación de Claude a un modelo de imagen: la calidad de la corrección sale de
  que Claude MIRE el resultado e insista. Dentro de la aplicación nadie hace eso.

### 1.3 Lo que sabe «mi Claude» y el calendario no

| Conocimiento | Dónde vive | ¿Lo ve otro Claude con sólo el MCP? |
|---|---|---|
| Reglas de video que aprobó la dueña de D'CASA (voz sin cortes, cama grande desde el primer cuadro, sin círculos ni marcos, crema/nogal/dorado, Playfair + Dancing Script, «desde» y «más ITBMS», «costaba/te queda» sólo con precio comprobado, cierre fijo con WhatsApp y web, música de la biblioteca sin repetir) | skill personal `videos-dcasa` | **No** |
| Guiones modelo y frases aprobadas de D'CASA, las piezas de cierre, las fuentes | skill `videos-dcasa` (referencias, kit, scripts) | **No** |
| Método de video IA de la agencia (zonas y no x/y, mascota como imagen, `revisar=true`, Veo Lite, escena más corta que su clip, no fijar `hasta`, un render a la vez) | `agencia_workspace/00_Estandares_Agencia/metodo_videos_ia.md` | **Parcial** (lo de zonas, sí) |
| Comando «combo» con PRODUCT LOCK | `00_Estandares_Agencia/comando_combo.md` | **No** |
| Prompt maestro de Meta AI y sus verificadores | skill `prompt-maestro` + `00_Estandares_Agencia/` | **Parcial** (la receta JSON del cliente, sí) |
| Protocolo del orquestador y reglas de oro | `_EL_ORQUESTADOR_MAESTRO.md` | **Parcial** (tres reglas copiadas) |
| Trampas del motor de video (`pantalla: ""`, la capa `dibujo`, 8 capas, renders de 2 en 2) | skill y `docs/trampas/` | **No** (docs no se sirven por MCP) |
| ADN por cliente | `agencia_workspace/<Cliente>/01_ADN_y_Memoria/` | **Sí**: se sincroniza solo al cerebro cada día |

**El choque de D'CASA:** su ADN en `agencia_workspace` (`05_receta.json`) **prohíbe** serif, letra script, beige
premium y dorado, y pone azul y amarillo como colores de trabajo. La dueña aprobó lo contrario en los videos (crema,
dorado, Playfair, Dancing Script; azul y amarillo sólo en el logo), y eso sólo está en la skill personal, que dice «lo
que ella dijo manda sobre esas notas». El cerebro del calendario se sincroniza con el ADN viejo, y las instrucciones del
MCP dicen «no uses métodos de otros skills». **Un Claude nuevo que obedece al calendario sale fuera de marca.**

### 1.4 El estilo de marca en los videos

- `crear_video` aplica el estilo de video guardado del cliente **sólo si** el kit tiene `identidadVideo.estiloId`.
  **Ningún cliente lo tiene** (57DMC tiene 4 estilos guardados y Juancito Ads 1, pero ninguno elegido como el de la
  marca; D'CASA no tiene ninguno). El resto de la identidad (subtítulos, músicas, efectos) sí se aplica sola: ver §1.7.
- La paleta y las letras del guion las escribe quien crea. La descripción de `crear_video` pide «lee antes el kit»;
  es opcional. La receta `video-animado` no menciona `identidad_video`, `estilos_video` ni el kit.
- El corte de voz no se previene en el motor: las plantillas ponen pausas por defecto y el silencio entra unos 0,1 s
  tarde, dentro de la palabra siguiente. La skill de D'CASA lo evita con `pausa: 0`; el calendario no.
- La zona segura se revisa en las capas que dibuja el motor, **no en el texto ya horneado dentro de una imagen**, que es
  justo como trabaja el método de D'CASA.

### 1.5 Publicar por MCP

- La conexión de Claude entra con la persona que aprobó en `/conectar-claude`. Hay dos: Juan y Abri, **las dos
  admin**. El papel no frena nada.
- **No hay herramienta de «publicar ya».** `programar_publicacion` sólo programa; si el día y la hora ya pasaron, el
  servidor contesta «Esa fecha y hora ya pasaron… usa Publicar ahora», y ese botón sólo existe en la pantalla.
- Otras negativas del servidor: la publicación está marcada «la publico yo», falta la cuenta de esa red o no está
  conectada Meta, la imagen no es JPEG o no está subida.
- **Subir un archivo** (`subir_a_galeria`, `worker/lib/estudio/subidaClaude.js`) tiene dos caminos: con `url` (un https
  que el servidor pueda descargar) entra al momento; sin `url`, devuelve un enlace de un solo uso (15 min) al que Claude
  manda los bytes con `curl -T archivo.mp4 "<enlace>"` y luego `confirmar_subida`. Claude no puede «adjuntar» por MCP:
  un archivo que la persona le pasó en el chat sólo llega si Claude tiene ejecución de código y su entorno deja salir a
  la red hacia el dominio del calendario. Juan y Abri suben porque su Claude tiene las dos cosas; el otro Claude creaba
  y programaba (eso va por MCP puro) pero no podía mandar los bytes. Sin el mensaje exacto no es seguro, pero es lo que
  encaja con «crea, programa con la descripción y no sube el video».

### 1.6 Qué se puede hacer hoy sin Claude, en la pantalla

| Pieza | En la aplicación, con su IA | Sólo por MCP / en ninguna |
|---|---|---|
| Post, carrusel, historia | Sí | — |
| Video animado, subtítulos, voz, música | Sí | — |
| Reel por planos (video IA) | Sí | — |
| Textos y captions | Sí (con el modelo que diga Ajustes) | La ficha de textos «la escribes tú» es del MCP |
| Editar video grabado | En parte (color, gancho, unir) | La receta completa usa el kit local de Claude |
| **Video con código** (HTML, Remotion) | **No** | Sólo Claude con su computadora y el kit descargable |
| Programar y publicar | Sí | — |

### 1.7 Lo que el calendario ya guarda de video, y quién lo obedece (D1, 2026-12-08)

| Cliente | Guardado | Se aplica solo | Sólo si Claude lo pide |
|---|---|---|---|
| 57DMC | 4 estilos de video («Lyric híbrido PRO (aprobado)», «Lyric híbrido · grabado B/N + animación», «Lyric bíblico B/N · sin efectos de sonido», «Lyric bíblico en blanco y negro»); 3 estilos de edición aprobados (rap a cappella en vivo, rimas con respuestas bíblicas en vivo, educativo a cámara); pautas «Videos con letra · Lyric híbrido PRO y gancho (obligatorio)» y «Captions sencillos, sin llamados a la acción» | — (no tiene identidad de video) | El estilo de video (`estilo_id` en `crear_video` / `video_con_cancion`, o `aplicar_estilo_video`), el de edición (`guia_de_edicion`) y las pautas (`buscar_cerebro`) |
| Baby Caleb | Identidad: 3 músicas, efectos de transición, subtítulos en placa abajo; notas del repositorio «Videos con IA — método y lo aprendido» | Músicas, efectos y subtítulos en cada video animado nuevo | El método (está en el cerebro como documento) |
| Feria del Lente | Identidad: subtítulos en placa abajo; «Locuciones para Reels con la vocera»; «Guiones para videos» | Subtítulos | Locuciones y guiones |
| Rofer Service | Identidad completa (efectos y subtítulos); estilo de edición «Alex en obra»; 4 actas de edición | Efectos y subtítulos | El estilo de edición |
| Juancito Ads | Estilo de video «Montaña Rusa · motion oscuro de marca»; pautas «Guion Montaña Rusa»; nota sobre cortes de voz | — | Todo |
| D'CASA | 5 actas de edición a cámara (sin estilo de edición guardado); nada de video | — | — |
| COMUNIDAD, KMT, RDV, Tómalo | Nada de video (RDV: la nota de cortes de voz) | — | — |

Las pautas (`tipo = pautas`) las lee SIEMPRE el motor propio del calendario cuando escribe (guiones, ideas, carrusel),
pero NO entran solas cuando un Claude escribe el guion y llama a `crear_video`: ahí dependen de que lo busque.

### 1.8 El chat del calendario («el director») frente al MCP

El chat de la aplicación (`worker/rutas/chat.js`) corre en el servidor con estas herramientas: TODAS las de video
animado (`crear_video`, `video_con_cancion`, `renderizar_video`, `escuchar_video`, `sonido_video`, `estilos_video`,
`aplicar_estilo_video`, `identidad_video`, `publicar_con_musica`, `derivar_video`, `preparar_youtube`…), el reel por
planos (`crear_reel` … `montar_reel`, `extraer_guion_ugc`, `deconstruir_video`), el Estudio (`crear_en_estudio`,
`mejorar_video`, voz y música), las recetas, el cerebro (leer), la web, y en la pantalla abierta: crear y editar
publicaciones, `generar_imagen`, `disenar_piezas`, `corregir_pieza`, `poner_en_publicacion`.

Le falta frente al MCP: `ficha_de_textos` / `escribir_textos`, `guia_de_edicion` / `estilo_de_edicion` / `kit_edicion` /
`acta_de_edicion`, `guia_de_diseno`, `ver_estudio_mercado`, `programar_publicacion`, `subir_a_galeria`, `recrear` /
`ver_lo_mejor`, y guardar en el cerebro. Y aunque se le diera, **la edición de video grabado y el video con código
no caben en el chat**: necesitan la computadora de Claude (Python, ffmpeg, Remotion) para cortar y componer.

Con Opus en Ajustes → IA, el chat haría con la calidad de Claude: videos animados de marca, lyric con canción, reels
por planos, imágenes, carruseles y correcciones. No haría: editar los clips grabados (UGC, a cámara, el rap en vivo),
video con código, ni subir un archivo desde fuera (eso se hace en la pantalla, a mano).

---

## 2. La propuesta

Cuatro fases. Las dos primeras arreglan «otro Claude sale distinto»; la tercera es «el calendario lo hace solo»; la
cuarta, lo que hoy no hay en ninguna parte.

### Fase 0 — Ajustes (minutos, sin código)

En Ajustes → IA:

- Guiones, asistente (es el director) y prompts → **Claude Opus**, razonamiento **alto**.
- Redacción, lectura y análisis → **Claude Sonnet**.
- Muse de Meta, sólo para lo masivo y barato (clasificar «Lo mejor», vigencia de historias), si se quiere.
- Presupuesto realista (por ejemplo 60–100 $/mes de texto) y al límite **«bajar»**, no «avisar» (avisar nunca frena).

Esto solo ya mejora el director, el guion animado, el lote y las fichas. Es una estimación: el costo exacto depende de
cuánto se use; el texto del último mes, con Muse, costó menos de 1 $.

### Fase 1 — El método, dentro del calendario (una sola fuente de verdad)

1. **Resolver D'CASA.** Lo que aprobó la dueña pasa a su ADN en `agencia_workspace/Dcasa/01_ADN_y_Memoria/`
   (receta, guía de marca y un `04_master_prompts.md` de video) y entra solo al cerebro por la sincronización diaria. Lo
   viejo se marca retirado. *Necesita la decisión de Juan: lo de la dueña manda.*
2. **Importar `00_Estandares_Agencia/`** como el «cerebro de la agencia» (método de video, combo, prompt maestro,
   trampas del motor), servido por MCP y leído por la IA de la aplicación.
3. **Los activos de la skill, al kit del cliente:** las fuentes (Playfair, Dancing Script…), el logo en PNG transparente,
   las piezas de cierre, los guiones modelo.
4. **Elegir el estilo de video de cada cliente** (`identidadVideo.estiloId`) para que el servidor lo aplique siempre.
5. **Recetas que faltan:** reel por planos, subtítulos sobre un video, «combo», video con código; y la `video-animado`
   que mande leer identidad, estilos y kit.

### Fase 2 — Que el servidor lo imponga (cualquier Claude, el mismo resultado)

1. **Una herramienta de arranque, `manual_del_cliente`:** en una sola llamada, todo lo que hace falta para crear para
   ese cliente (ADN vigente, kit, estilo de video, reglas aprobadas, frases y guiones modelo, recetas, trampas). Las
   instrucciones del MCP la ponen como primer paso obligatorio.
2. **Paleta, letras y estilo de video los pone el servidor**, no Claude: `crear_video` y `plantilla_video` aplican el
   estilo del cliente siempre; un color o una letra fuera del kit sale como aviso.
3. **Controles de calidad en el servidor**, antes del render final: voz sin cortes (pausa 0 salvo la última escena, o
   corregir el desfase de 0,1 s, y medirla con `escuchar_video`), zona segura también del texto horneado en las imágenes,
   escena de al menos 1 s, música de la biblioteca, producto visible desde el primer cuadro.
4. **Publicar:** una herramienta `publicar_ahora` (admin, con `confirmado: true` y la regla de no duplicar) y mensajes
   que digan qué hacer cuando la hora ya pasó.

### Fase 3 — Claude dentro del calendario

Un encargo como «hazme el reel de esta cama para D'CASA» que trabaja solo, en el servidor, hasta dejarlo listo para
aprobar:

- **Las mismas herramientas que el MCP** (`crearHerramientasMCP` ya devuelve `llamar(nombre, args)`; el trabajo es
  adaptar las imágenes al formato de la API) y **las mismas instrucciones y recetas**.
- **Corre en el servidor** (en el Durable Object del espacio, por pasos, como los encargos del Estudio): no necesita
  una pestaña abierta y no tiene el tope de 8 vueltas del chat.
- **Mira lo que hace:** cuadros del video, la pieza terminada, y corrige como lo hace Juan con su Claude.
- **Claude Opus por la API**, con tope de gasto por encargo y del mes; video, voz y música piden permiso como hoy
  (o un tope «sin preguntar» por encargo que Juan fije).
- **Nunca publica solo:** deja la pieza en la publicación, sin programar, y avisa.

Es la fase grande: varias entregas. Lo que no se ha probado (la calidad final contra la de Juan con su Claude) se mide
con un caso real, por ejemplo el próximo video de D'CASA hecho por las dos vías.

### Fase 4 — Video con código

Hoy sólo existe en la computadora de Claude (el kit descargable con Remotion). Para hacerlo en el servidor, el
Container tendría que renderizar HTML o Remotion. Va después de la fase 3, cuando se sepa cuánto se usa.

---

## 3. Orden propuesto y lo que decide Juan

1. **Fase 0 hoy** (Juan en Ajustes, o con su permiso).
2. **Fase 1.1 (D'CASA) y 1.4 (estilos de video)**: rápido y es lo que más se nota.
3. **Fase 2** (manual de arranque, estilo impuesto, controles, publicar ya).
4. **Fase 3** (Claude dentro del calendario).
5. Fase 4 cuando haga falta.

Decisiones pendientes:

- **D'CASA:** ¿lo que aprobó la dueña reemplaza el ADN viejo? (la auditoría lo recomienda).
- **Presupuesto mensual de la IA de texto** y qué hacer al llegar al tope.
- **El mensaje exacto** que dio el otro Claude al no poder publicar, para confirmar la causa.
