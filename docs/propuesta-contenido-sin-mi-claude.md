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
3. **El estilo de marca en los videos depende de que Claude se acuerde.** Ningún cliente tiene su estilo de video
   fijado (`identidadVideo.estiloId` vacío en los 10), y paleta y letras no las impone el servidor: las escribe quien
   crea. La receta `video-animado` ni siquiera manda leer el kit.
4. **Por MCP no se puede «publicar ya».** Sólo programar; si la hora ya pasó, el servidor lo rechaza y Claude no tiene
   otra salida. Lo más probable es que eso fuera el «no puedo publicar» del otro Claude.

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
  marca; D'CASA no tiene ninguno).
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
- Sin el mensaje exacto que dio el otro Claude no se puede asegurar cuál fue; la más probable es la hora pasada.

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
