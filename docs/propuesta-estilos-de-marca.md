# Estilos de la marca: el mismo estilo con cualquier Claude

Aprobada por Juan el 2026-12-08. Sale de `docs/propuesta-contenido-sin-mi-claude.md` y de la conversación con el chat
que produce el contenido de D'CASA. **Estado (2026-12-08): Fases 0 a 3 implementadas** — el catálogo de estilos con su método y sus archivos, el candado (`marca_propuestas`, sólo aprueba Juan), las temporadas, `manual_de_pieza` y la puerta en toda herramienta que escribe (worker/lib/marca/). Pendiente: el paquete del motor de D'CASA (se sube como archivos de su estilo), la prueba con un Claude de otra cuenta y las Fases 4–6 (más adelante).

## El objetivo

Quien sea que produzca contenido por el calendario (el Claude de Juan, el de Abri, uno nuevo, un chat nuevo, una
persona nueva con acceso por MCP, el chat del calendario) recibe y respeta el estilo de **ese cliente** para **ese tipo
de pieza** —su kit, su cerebro, su estilo, lo publicado últimamente— **sin que se lo pidan**, y no puede cambiar la
marca sin la aprobación de Juan.

No hay un motor central: cada cliente y cada tipo de pieza conserva su forma de hacerse (animado, grabado, lyric, a
cámara, educativo, reel con IA, código externo). Lo que se unifica es dónde se guarda el estilo (el catálogo), cómo se
entrega (el manual), cómo se exige (la puerta) y quién lo cambia (el candado).

## Lo que ya existía (y no se rehace)

- En el kit: estilos visuales y `estiloPorTipo`, plantillas (con uso post/historia/portada/lámina y tipos de
  contenido), tipos de arte, reglas, personajes, voz, locución, música, `estilosVideo`, `estilosEdicion` e
  `identidadVideo`. `kit_descargable` ya da el ZIP de la marca para trabajar con código fuera.
- Guías por área en el MCP: `guia_de_diseno`, `ficha_de_textos` (con avisos al guardar), `guia_de_edicion`,
  `identidad_video` / `estilos_video`, `lexico_de_marca`, `voz_de_marca`, las recetas. Las instrucciones del MCP ya
  dicen «el método vive en el calendario».
- Lo que NO existía: nada obliga a leer esas guías; las guías están repartidas; cualquier Claude puede cambiar la voz,
  el léxico o la identidad de video sin aprobación (y `guardar_en_cerebro` sólo pide un `confirmado` que pone el propio
  Claude). La «Entrega 4» de `docs/auditoria-estudio-mcp.md` (`brief_de_pieza`, «lo que funcionó») nunca se hizo.

## Las fases aprobadas

### Fase 0 — Inventario (este documento, §Inventario)
Por cliente y por tipo de pieza: qué estilos tiene, con qué método se produce hoy, qué falta y qué se contradice. Juan
lo corrige y decide el estilo base de D'CASA, el estilo por defecto de cada tipo de pieza y qué piezas buenas se
guardan como estilo. Se fijan las excepciones de la puerta. Sólo lectura.

### Fase 1 — Catálogo de estilos y candado
- **Catálogo** en Marca → Kit y voz → Estilos, por cliente y tipo de pieza (post, carrusel, historia, anuncio, video
  animado, video con letra, grabado / a cámara, reel por planos). Cada estilo: nombre, tipo de pieza, cuándo se usa
  (producto, tipo de contenido, campaña, pauta, red), **método de producción** (motor del calendario / kit de edición /
  reel con IA / código externo), reglas en palabras, 2–6 ejemplos aprobados, lo técnico (la plantilla, el estilo de
  video o de edición que ya existe) y si es el de por defecto. Lo que ya existe entra tal cual.
- MCP: `estilos_de_marca` (ver) y `guardar_estilo` (desde una pieza que salió bien; propuesta, no guardado directo).
- **El motor HTML y el tema de D'CASA** entran como archivos del estilo, en `kit_descargable`. El calendario no los
  ejecuta. Para usarlos, el Claude necesita terminal con salida a la red hacia el calendario.
- **Candado:** nada de la marca se cambia sin aprobación de Juan: voz, léxico, identidad de video,
  `guardar_en_cerebro`, `guardar_estilo_video`, `guardar_estructura`, los estilos del catálogo y los archivos del motor.
  El Claude o Abri **proponen**; la propuesta llega a la pantalla y **sólo Juan aprueba** (permiso nuevo: ser admin no
  basta). Queda registrado quién propuso y quién aprobó. `estrategia_del_mes` queda **libre**;
  `proponer_nota_cerebro` no guarda nada y no necesita candado.
- **Ajuste de temporada** (Navidad, etc.): una capa con fechas encima del kit que no lo cambia. Lleva acentos (colores
  extra, decoración, música, palabras de la época) y a qué tipos de pieza aplica; no cambia logo, letras base ni colores
  principales. Se enciende y se apaga sola por fecha. Libre, como la estrategia del mes. Lo que salga bien se puede
  guardar como estilo de temporada para el año siguiente.

### Fase 2 — El manual de la pieza
`manual_de_pieza` da en una respuesta: lo esencial del kit, las reglas del cerebro, el ajuste de temporada activo, el
estilo que toca (escogido por el calendario) con **2–3 ejemplos en miniatura**, lo publicado en las últimas 4 semanas
**en texto** (formatos, largo y arranque de captions, hashtags), lo que funcionó y el camino a seguir (qué guía o
receta). Sin estilo para esa pieza: «pregúntale a la persona». Si el Claude no puede usar el método (código externo o
kit de edición sin terminal): «avisa; no lo sustituyas por otro estilo».

### Fase 3 — La puerta
Toda herramienta de **escritura** (la marca `readOnlyHint: false` que el MCP ya pone) pide el **código del manual de
ese cliente**, salvo una lista corta de excepciones que no son contenido. Una herramienta nueva entra con puerta. El
código es **por cliente** (vale para todas sus piezas mientras el manual no cambie), para que funcione
`programar_lo_aprobado`, que programa piezas de tipos distintos. Caduca si cambia algo de la marca. Vale igual para el
chat del calendario.

### Al final — La prueba
Un Claude de otra cuenta, que nunca usó el calendario, hace una pieza de cada tipo: lee solo, respeta el estilo y no
puede cambiar la marca.

Estimación (sin probar): unas 2 semanas y media en total. Cada fase se despliega sola.

### Para más adelante
Que el servidor imponga el estilo por defecto al crear; la revisión de marca antes de programar; que el estilo aprenda
de las correcciones; el motor HTML renderizado por el calendario como método del «video animado»; la página para subir
videos sin terminal.

---

## Inventario (Fase 0, datos de D1 del 2026-12-08)

«Publicado» = lo que salió por la cola del calendario del 27-10 al 08-12 (6 semanas). «Producción» = lo creado en el
calendario en ese tiempo: proyectos de video (motor del calendario), encargos del Estudio (lote = imágenes del
director, carrusel, reel por planos, mejora) y archivos **subidos** (lo que se hizo fuera: código externo, edición de
grabados, fotos).

### 57DMC
- **Kit:** paleta de 3 colores. Sin tipografía, plantillas, voz ni identidad de video.
- **Estilos de video (4):** «57DMC · Lyric híbrido PRO (aprobado)», «Lyric híbrido · grabado B/N + animación», «Lyric
  bíblico B/N · sin efectos de sonido», «Lyric bíblico en blanco y negro».
- **Estilos de edición (3):** «Rap a cappella en vivo (aprobado)», «Rimas con Respuestas Bíblicas en vivo (aprobado)»,
  «Educativo a cámara (Versículos mal interpretados)».
- **Cerebro (pautas):** «Videos con letra · Lyric híbrido PRO y gancho (obligatorio)»; «Captions sencillos, sin
  llamados a la acción».
- **Publicado:** 11 reels (Facebook, Instagram, TikTok, YouTube).
- **Producción:** 23 videos con canción en el motor del calendario (17 con estilo); 56 videos subidos (grabados
  editados fuera); 15 lotes de imagen.
- **Falta / decidir:** ¿«Lyric híbrido PRO» por defecto para «video con letra»? Tipografía. Identidad de video (música,
  subtítulos).

### Baby Caleb Panamá
- **Kit:** paleta de 7; Montserrat (700/400); estilos visuales «Corporativo» y «Creativo»; identidad de video (3
  músicas Nateen, transiciones swish, subtítulos en placa abajo).
- **Cerebro:** «Videos con IA en el calendario — método y lo aprendido», reglas duras del prompt maestro, reglas de
  texto.
- **Publicado:** 18 posts, 14 carruseles, 11 historias, 4 reels (5 en pauta).
- **Producción:** 80 lotes de imagen (director), 5 carruseles, 3 reels por planos, 5 videos del motor; 449 imágenes y
  42 videos subidos.
- **Falta / decidir:** plantillas de post y carrusel (hoy no hay ninguna); un estilo de video guardado.

### D'CASA Panamá
- **Kit:** paleta de 4; **sin tipografía**; 2 plantillas («Carrucel de producto» como portada, «MEJORA ABRI» como
  post). Nada de video. 5 actas de edición a cámara sin estilo de edición guardado.
- **Cerebro:** convivencia visual, bloque de estilo y negativos, reglas duras, reglas de texto (todas del ADN viejo).
- **Publicado:** 93 reels, 50 carruseles, 25 posts.
- **Producción:** 55 videos del motor del calendario; **118 videos subidos** (el motor HTML externo y los grabados);
  60 lotes de imagen; 1.327 imágenes subidas.
- **Contradicción:** el ADN viejo prohíbe serif, script, beige y dorado; la dueña aprobó crema, dorado, Playfair y
  Dancing Script (sólo en la skill personal); el motor HTML de diciembre usa azul y amarillo con Anton.
- **Falta / decidir:** **el estilo base**; la tipografía; los estilos de reel (motor HTML: «Reel promo con voz»,
  «Video feed con música»), de carrusel de producto, de anuncio y de edición a cámara.

### Feria del Lente
- **Kit:** paleta de 5; Montserrat + Oswald; identidad de video (subtítulos en placa abajo).
- **Cerebro:** locuciones para reels con la vocera, guiones para videos, bloque de estilo, reglas duras y de texto.
- **Publicado:** 33 posts, 15 reels, 6 carruseles, 1 historia (8 en pauta).
- **Producción:** 26 lotes, 6 carruseles, 10 videos del motor, 5 mejoras de video; 38 videos subidos.
- **Falta / decidir:** plantillas; estilo de video; estilo de anuncio (tiene pauta).

### Juancito Ads
- **Kit:** paleta de 8; Inter + Hanken Grotesk; estilo de video «Montaña Rusa · motion oscuro de marca».
- **Cerebro:** guion Montaña Rusa, cortes de voz, bloque de estilo, reglas duras y de texto.
- **Publicado:** 6 reels, 1 historia.
- **Producción:** 8 videos del motor, 11 lotes, 1 carrusel.
- **Falta / decidir:** ¿«Montaña Rusa» por defecto para video animado?

### Rofer Service
- **Kit:** paleta de 3; tipografía **provisional** (Anton / Archivo Black + Inter / Barlow, «pendiente de
  confirmar»); «beneficios» → estilo corporativo; identidad de video completa (efectos por momento, subtítulos en
  placa); estilo de edición «Alex en obra» con 4 actas.
- **Publicado:** 13 posts, 12 reels, 3 carruseles.
- **Producción:** todo subido (80 imágenes, 29 videos): se produce fuera.
- **Falta / decidir:** confirmar la tipografía; plantillas de post.

### COMUNIDAD
- **Kit:** paleta de 5; nada más. **Publicado:** 1 reel (foto con música). **Falta:** casi todo.

### Roca de Vida (RDV), Ingeniería KMT, Tómalo
- RDV: kit vacío (sólo la nota de cortes de voz); 26 videos subidos, nada publicado por la cola en 6 semanas.
- KMT y Tómalo: kit vacío; nada publicado.
- **Decidir:** si entran ahora al catálogo o cuando vuelvan a producir.

### La puerta: excepciones propuestas
Con puerta: toda herramienta de escritura de contenido (crear, editar, diseñar, corregir, video, voz, música, reel,
mejorar, recrear, subir, confirmar subida, poner en publicación, programar, programar lo aprobado, publicar con
música…). **Sin puerta** (no son contenido): `crear_tarea`, `completar_tarea`, `anadir_idea`,
`cancelar_programacion` (la salida de emergencia), `mover_a_papelera`, `recuperar_de_papelera`, `vaciar_papelera`,
`borrar_carpeta`, `ordenar_galeria`, `guardar_numeros_negocio`, `ajustar_plan_campanas`, `estrategia_del_mes`,
`acta_de_edicion`. A revisar en la fase 3: herramientas que leen y escriben con la misma llamada (`identidad_video`,
`voz_de_marca`, `lexico_de_marca`) y que la marca de lectura/escritura de cada una sea la correcta.

### Lo que Juan tiene que decidir
1. D'CASA: el estilo base (crema y dorado con Playfair, o azul y amarillo con Anton).
2. El estilo por defecto por cliente y tipo de pieza (los «¿…por defecto?» de arriba).
3. Qué piezas ya publicadas se guardan como estilo (con sus ejemplos).
4. Rofer: confirmar la tipografía.
5. RDV, KMT, Tómalo y COMUNIDAD: ¿ahora o después?
6. Las excepciones de la puerta.

### Decisiones de Juan (2026-12-08)
- **D'CASA usa los dos estilos**, cada uno para lo suyo: **azul y amarillo** (el motor HTML, Anton) para anuncios y
  eventos especiales; **crema y dorado** (Playfair) para carruseles y posts de producto. Hay que corregir las notas
  del cerebro que vienen del ADN viejo («sin serif, sin beige ni dorado»): hoy harían que un Claude nuevo rechace el
  estilo crema y dorado. El paquete del motor llega durante la fase 1.
- **57DMC:** sin estilo de video fijo; cada reel puede tener el suyo y todos respetan el kit. La tipografía del kit
  (hoy vacía) es la que sale en sus videos: se saca de los aprobados y Juan la confirma.
- **Juancito Ads:** «Montaña Rusa» es un TIPO DE GUION (estructura), no un estilo de la marca: no va por defecto.
- **Rofer:** la tipografía actual queda como oficial (se quita «provisional»).
- **El Claude de Juan no cambia su estilo:** el manual le confirma lo que ya sabe; sólo suma la llamada al manual y
  que sus cambios a la marca pasen a ser propuestas que Juan aprueba en la pantalla.
