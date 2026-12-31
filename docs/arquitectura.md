# Arquitectura: el árbol archivo por archivo

Lo que hay en cada archivo de `src/`, `worker/`, `container/` y `tests/`. Búscalo con grep antes de crear un archivo
nuevo (casi siempre ya hay uno que hace la mitad) y añade la línea del tuyo al crear uno.

```
src/
  App.jsx                 Enrutado (App) + puerta de acceso (Panel) + estado (Workspace)
  constants.js            Formatos, estados, planes, meses, categorías
  utils.js                Fechas, IDs, compresión de imágenes, escapado, iniciales
  api.js                  Llama a las funciones del servidor (IA y ADN)
  index.css               Sistema de diseño: tokens y clases base
  hooks/useCuentas.js     Las cuentas publicitarias de un cliente y en cuál se trabaja
  hooks/useDialogA11y.js  Foco atrapado, Escape y bloqueo de scroll en diálogos
  hooks/useEsTelefono.js   ¿Es la pantalla del teléfono (por debajo de 1024 px)?
  hooks/useCabeceraQueSeEsconde.js  En el teléfono, la cabecera se esconde al bajar y vuelve al subir
  hooks/useConfigIA.js    El modelo y el razonamiento del espacio, releídos con `pulso`
  hooks/useFirma.js       La firma del espacio (0094) para las vistas previas de lo que verá el cliente: la empresa, con su
                          nombre y su logo; la agencia, null (Juancito Ads)
  hooks/useAnchoAmplio.js ¿Pantalla ancha? (asistente acoplado, panel a dos columnas)
  hooks/useAltoVisible.js Lo que se ve de la pantalla con el teclado abierto (el asistente flotante mide eso)
  hooks/useEquipo.js      Los miembros del espacio (para «Lo lleva», menciones, carga)
  hooks/useRespuestas.js  Las respuestas del cliente: se ven al instante, se pueden deshacer (5 s), se guardan en el
                          teléfono y se reintentan sin señal (con lib/respuestasCliente.js, la cola, pura)
  hooks/useTareas.js      Todas las tareas y sus acciones (marcar, pasar a hoy, mover, convertir notas):
                          las comparten Mi día y el panel lateral
  hooks/useLoMejor.js     Leer una ventana de «Lo mejor», releer con los avisos y clasificar sólo lo que se ve sin tipo
  hooks/useRepaso.js      ¿Toca el repaso de la mañana? (una vez al día por persona)
  hooks/useBancoIdeas.js  El banco de ideas único: leerlo entero, añadir, cambiar (agrupado), asignar empresa, quitar
  hooks/useArrastrarOrden.js  Ordenar una lista arrastrando y con flechas (Hoy de Mi día y del panel de tareas)
  hooks/useAjustada.js   La imagen como saldrá en su red (el lienzo de `vistaAjuste`, recordado): la vista previa de cada red y la
                          cuadrícula de «Ver el mes como se verá»
  hooks/useMediosDelAnuncio.js  Los medios que se pueden poner en un anuncio (calendario, galería, publicadas) y subirlos a
                          Meta al escoger: el paso «Anuncios» del editor de campañas y AgregarAnuncio.jsx
  lib/
    filas.js              Conversores fila ⇄ aplicación
    auth.js               Sesión, inicio y cierre
    db.js                 Llama a /api/*; conserva todas sus firmas
    equipo.js             Miembros, invitaciones y perfil propio
    planes.js             Los planes que se venden, sin tocar la base: periodos, fecha tras un pago, estado del cobro (0098)
    plataformaApi.js      La plataforma desde el navegador: empresas, detalle, altas, registro; el enlace y el mensaje del alta;
                          las funciones de cada empresa y «Pasarle mi método ahora»
    firmaApi.js           Ajustes → Tu marca (0094): cómo firma una empresa las páginas de su cliente final (nombre y logo)
    zona.js               La ZONA HORARIA del espacio (0093, pura, de los dos lados): Panamá por defecto, la lista de la
                          pantalla, `desfaseZona`; en el navegador la fija la sesión (`zonaDelEspacio`), en el Worker se pasa
                          a mano (`zonaDe(acceso)`, configIA.js)
    paises.js             Los países que se pueden escoger, con sus zonas (0097, pura; sólo la lista)
    local.js              Lo LOCAL de una empresa (`usuario.local`): país, moneda, impuesto, español. null en la agencia
    logoArchivo.js        El archivo del logo listo para subir: original, copia pequeña y colores (navegador)
    comoSeHace.js         Cómo se hace cada pieza y con qué estilo (`post.produccion`; UGC, animado o con IA)
    planInicial.js        El plan semanal con el que empieza un negocio, y cambiarlo con dos respuestas
    estilosFabrica.js     Los estilos de fábrica por tipo de pieza, y cómo pasan al catálogo de la marca
    cuandoPlanear.js      «Esta semana, la quincena, el mes…» → desde y hasta
    catalogoPlataforma.js El catálogo de la plataforma (0100), puro: estilos publicados + de fábrica, a quién se le da cada uno
    planearApi.js         Cliente de /api/planear
    dinero.js             Leer cantidades de dinero en un texto, en cualquier moneda (puro; el único lector)
    funcionesPlataforma.js  Lo que la plataforma le APAGA a una empresa (0092, puro, de los dos lados): las funciones (video,
                          voz, música, anuncios), qué herramientas del MCP y qué rutas de /api son de cada una, modelo a modelo
                          y el texto con el que se niega
    rutas.js              Slugs, análisis y construcción de direcciones (puro)
    pestanas.js           Las barras de pestañas: el id de cada pestaña y de su panel, y las teclas (puro)
    semaforoKit.js        El SEMÁFORO del kit: qué le falta a un cliente para que el diseño salga bien (logo, fotos del
                          catálogo, plantillas, «Me gusta», ficha técnica, voz), con su arreglo; el aviso de una pieza (puro)
    semaforoKitApi.js     Lo de GET /api/estudio para el semáforo, recordado dos minutos por cliente
    contextoADN.js        Qué del ADN viaja a la IA al escribir (sin la maquetación de Meta AI)
                          y cómo se parte el contexto para la caché de prompt (puro)
    cerebro.js            Cliente de /api/cerebro (notas, buscar, importar, preparar ficha)
    cerebroVista.js       La pestaña Cerebro: tipos, filtros, lo que se lee siempre y los grupos por archivo, frases de
                          resultado, documentos (puro)
    datosCerebro.js       «Datos que no cuadran»: teléfonos y correos de la ficha, las cifras, la ficha del cliente y las
                          memorias que ninguna nota dice (puro; también el Worker)
    markdownSimple.js     Una nota en Markdown partida en bloques para pintarla sin HTML inyectado (puro)
    cerebroCliente.js     La generación con cerebro: texto estable, qué buscar por tanda (puro)
    cerebroGrafo.js       El mapa 3D: modelo, colores por tipo, filtros, búsqueda, vecinas (puro)
    cerebroLayout.js      Dónde queda cada nota dentro del cerebro (lóbulos, hemisferios; puro;
                          portado de layout3D de Agents Office)
    cerebroAprendizaje.js Lo que aprende el cerebro de lo que pasa después de escribir: cuántas
                          señales, qué frase decir tras cada botón (puro)
    camara3d.js           Cámara de órbita y proyección a pantalla (puro; sustituye a OrbitControls)
    estudioCatalogo.js    El Estudio: modelos (Google, fal.ai, Higgsfield), ajustes, costo estimado,
                          validar un pedido, ordenar/filtrar la lista, papelera (puro; también lo
                          importa el Worker)
    sinPreguntar.js       «Crear imágenes sin preguntar»: CONFIRMAR_DESDE (0,50 $), el tope del espacio, ¿se pregunta este
                          pedido? (sólo imágenes, con el modelo del cliente, dentro del tope; otro motor sugerido se
                          pregunta) y sus frases (puro; también el Worker)
    sinPreguntarApi.js    El tope del espacio desde la pantalla (recordado un minuto), el «¿Sigo?» con el ajuste delante y
                          «No volver a preguntar» (lo enciende el administrador)
    estudioHiggsfield.json  Los modelos de Higgsfield (también los que siguen un video), GENERADOS de su esquema: no se edita a mano
                          (`node scripts/estudio/generar-higgsfield.mjs`)
    estudioMercado.js     El estudio de mercado: catálogo (productos y precios), lo general (de dos a cuatro perfiles por su
                          situación de compra, con lo que probaron antes, el trabajo que le encargan y cuánto les pesa; la
                          evidencia: cada hallazgo con la frase de un cliente comprobada por el código y su fuente; deseos de Reiss, nivel de consciencia y, opcional, lo que hay detrás
                          de la compra: problema por fuera y por dentro, cree/necesita, antes y después, cómo la justifica,
                          lo gastado, la competencia indirecta y los anuncios del rubro), las 7 maletas por producto con
                          sus ÁNGULOS DE VENTA (3–5, con ganchos y público frío o tibio), ganchos por nivel, textos de
                          anuncio, referencias de la competencia; pedidos a la IA, notas y documento (puro; también el Worker)
    mercado.js            Cliente de /api/mercado (también el contenido de la competencia y traer un enlace de Instagram)
    lenguajeCliente.js    «Lenguaje del cliente»: el material numerado (lo pegado, la competencia, la Bandeja, la encuesta,
                          la nota de ahora), comprobar que cada frase esté TAL CUAL en él (sin mayúsculas, tildes ni
                          espacios de más; devuelve el trozo original), contar cuántos la dicen, ocultar las marcas de la
                          competencia («otra marca»), la nota del cerebro y lo que leen el estudio y los ángulos (puro)
    competencia.js        El contenido de la competencia en Instagram: el código de un enlace, ordenar por lo que funcionó, el @
                          de la página pública de «insertar» (puro; también lo importa el Worker)
    inspiracion.js        Inspiración: las cuentas fijas de cada cliente (10, competencia o inspiración; lee los @ sueltos de
                          antes), «rinde X× su promedio» (mediana de la cuenta), filtrar el feed, avisos, de una publicación a una
                          idea con REFERENCIA, YouTube por enlace, el resumen «Lo que funciona en tu competencia» (puro; también el Worker)
    inspiracionApi.js     Cliente de /api/inspiracion
    loMejor.js            «Lo mejor del momento»: la clave de una pieza, la señal de cada fuente y su PERCENTIL, la ventana, la cifra
                          de la tarjeta, los tipos (sin limitarse) y cómo se recrea cada uno, la clasificación, el próximo día libre
                          (puro; también el Worker)
    rubro.js              «Lo mejor» por rubro, lo PURO (también el Worker): cada cuánto, limpiar palabras y hashtags, la palabra que
                          toca, lo que cuesta una vuelta, la vara de lo viral, leer Instagram (Meta y Scrape Creators), los pedidos,
                          los grupos de la pantalla (`grupoDe`) y lo que se aprende (`aprender`, `conGustos`)
    loMejorApi.js         Cliente de /api/lo-mejor (leer, clasificar, recrear con su costo, traer, «Crear con Claude», créditos)
    referenciasPost.js    Los archivos de REFERENCIA de una publicación (`post.referencias`): aparte de `medios`, no se publican
    consciencia.js        Niveles de consciencia (Schwartz) y deseos de Reiss: pequeño, para el bundle principal
    ugc.js                UGC · guion para grabar: tramos «[0–3 s] VOZ: «…» | SE VE: … | TEXTO: …», duración (15–60 s, 2,5
                          palabras/s), ganchos, copiar voz y tomas; transcribir un video y adaptarlo; la «Voz UGC» de cada
                          cliente; «Guiones para grabar» (los UGC sin video y el mensaje de la sesión) (puro; también el Worker)
    formulasUgc.js        Las ESTRUCTURAS DE GUION de la agencia (antes «fórmulas UGC»): para qué sirve cada una (`para`: UGC y/o
                          voz en off), limpiar, repartir en cualquier duración, la línea para la IA, que la IA escoja y diga
                          cuál, sacarla de un video transcrito o de una voz en off que salió bien (puro; también el Worker)
    formulasUgcApi.js     Cliente de /api/formulas-ugc (= /api/estructuras-guion; también «proponer» desde una voz en off)
    videoCorto.js         Guiones de video de 8 s (Veo por fal) o 10 s (Omni): gancho, beneficio y cierre; el pedido
                          al modelo sin texto largo ni logo (puro; también lo importa el Worker)
    videoProducto.js      La receta «Video del producto» (10–15 s): tramos, el guion con la voz en español, las escenas del
                          primer fotograma y del cierre, el prompt corto del video (puro; también el Worker)
    videoEscenas.js       El VIDEO ANIMADO (escenas dibujadas con código): el formato de escenas v1, `validarGuion`, la línea
                          de tiempo anclada a palabras (`lineaDeTiempo`, `tiempoDeCapa`) y el ciclo del proyecto (puro;
                          lo leerán el motor de Canvas, el Worker y el render del Container). Ver docs/formato-escenas-v1.md
    motorVideo.js         El MOTOR del video animado: dibuja el instante t de un guion en un Canvas 2D (paleta del kit,
                          posiciones, entradas, salidas, bucles, transiciones, fondo, grano; y el movimiento gráfico:
                          transiciones que mueven las dos escenas, fondos vivos, cámara, viñeta, letra cinética y
                          resalte; sus pruebas en movimientoGrafico.test.js). Puro y determinista: lo comparten la
                          vista previa y el render del Container
    motorPiezas.js        Las PIEZAS del motor: iconos dibujados, cifra que cuenta, el dibujo libre (formas), los fondos de
                          estrellas y líneas, quitar el fondo liso del logo y su tono (puro: navegador y Container)
    motorComponentes.js   Los componentes del video animado que eran marcador: lista (escalonada), burbuja, reloj, antes y
                          después, teléfono (puro: navegador y Container; el motor le pasa sus ayudantes)
    personajeVideo.js     El PERSONAJE del video animado dibujado con código (bebé, niño, adulto; 5 expresiones, 6 poses) y su
                          aspecto por cliente (`kit.personajeVideo`) (puro: navegador y Container)
    motorTexto.js         El TEXTO CON CARÁCTER del video animado: *énfasis*, el rol «gigante» (cada línea a todo el ancho),
                          palabra por palabra con lo que se dice, y la LETRA DE LA CASA (Anton, `@fontsource/anton`: el mismo
                          archivo en el navegador y en el Container) (puro: mide; lo dibuja motorVideo.js)
    estiloVideo.js        El KIT contado a la IA que escribe el guion de un video animado: la paleta en TOKENS del motor, estilo,
                          letra, nunca, reglas, lo aprendido, logo, música y el ESTILO DEL VIDEO obligatorio (`kit.estiloVideo`) (puro)
    fondosVideo.js        Las IMÁGENES DE FONDO por sección: los fondos por crear (capas imagen con «pide» y sin archivo),
                          ponerlos en el guion, las reglas para la IA y lo que recibe el director (puro; también el Worker)
    estilosVideo.js       Los ESTILOS DE VIDEO guardados de un cliente (`kit.estilosVideo`): sacar las reglas de un video que salió bien
                          (`estiloDeGuion`), contarlas a la persona y a la IA (`resumenDeEstilo`, `lineaDeEstilo`) e imponerlas a otro
                          guion (`aplicarEstilo`) sin tocar lo que se dice ni lo que se lee (puro; también el Worker)
    estilosVideoApi.js    Cliente de /api/videos/<c>/estilos y de «Guardar como estilo» / «Aplicar» de un video
    identidadVideoApi.js  Cliente de /api/videos/<c>/identidad (leer, guardar por partes, la muestra de los subtítulos) y de sus músicas
    identidadVideo.js     La IDENTIDAD DE VIDEO de un cliente (`kit.identidadVideo`): su estilo de marca, sus músicas, sus efectos por
                          momento y el estilo de sus subtítulos; limpiarla, aplicarla a un guion y a un sonido nuevos, la música que
                          toca y contarla (puro; también el Worker y el Container)
    golpes.js             El RITMO de una canción: el BPM y los golpes por energía (envolvente de ataques, picos, autocorrelación)
                          y el «pulso» de una capa (puro: Container, Worker y pantalla)
    motorVideoNavegador.js  Lo que ese motor necesita en el navegador: las imágenes de la galería, el logo, la letra del kit
                          y la textura del grano (no es puro)
    videosApi.js          Cliente de /api/videos/<cliente>
    videoCancion.js       «Video con tu canción»: la letra (limpiar, líneas, coro), leer la sincronía de ElevenLabs o Gemini y
                          alinearla a la letra, el ajuste fino, las palabras del guion contra la canción (`palabrasParaLinea`),
                          si sigue valiendo, la prueba de sincronía (`guionKaraoke`), `comprobarLetra`, el FRAGMENTO de una
                          canción ya sincronizada (`limpiarRecorte`, `recorteDeSincronia`), lo que dura un audio (MP3, WAV,
                          M4A) y el costo aproximado (puro: Worker, Container y pantalla)
    youtubeVideo.js       Lo que un video lleva a YOUTUBE: capítulos de sus tiempos (3 o más, de 10 s, el primero en 0:00), las
                          citas bíblicas que enseña, la descripción (letra, capítulos, citas, redes; ≤ 5.000 bytes), las
                          líneas de la portada y la hora de Panamá a UTC (puro: worker/lib/estudio/youtubeVideo.js)
    derivarVideo.js       DERIVAR un video de su maestro con canción (derivar_video): las mismas escenas en otro formato y sólo
                          un tramo, el cierre del formato (YouTube: logo y «Suscríbete»; vertical: logo pequeño sobre negro) y
                          el gancho con un solo efecto (puro: lo usa worker/lib/estudio/cancion.js)
    cancionApi.js         Cliente de /api/videos/<cliente>/cancion (sincronizar, crear el borrador, ajuste fino, volver a sincronizar)
    subtitulos.js         Los SUBTÍTULOS por palabra: grupos por trozos de frase y parejos, la palabra clave, qué está dicho,
                          diciéndose o falta en cada instante (puro: lo leen el motor, la vista previa y el render)
    renderVideo.js        El RENDER a mp4: los cuadros, la voz en tramos con los silencios insertados (copiando muestras), el
                          fragmento de una canción con sus fundidos (`recortarPcm`), la ganancia a -14 LUFS, la calidad del
                          mp4 (`CALIDADES_RENDER`), lo que tarda y cuándo se puede renderizar (puro: Container, Worker y pantalla)
    sonidoVideo.js        Lo que suena DEBAJO de la voz (aparte del guion): limpiar el sonido del video, la música con ducking,
                          fundido y repetida (puro: Worker, Container y pantalla)
    conMusica.js          «Publicar con música»: el guion de UNA escena que sale de una foto (a sangre, con su movimiento y su
                          duración, sin habla), de post a reel con la foto de portada y «Volver a la foto», la música por
                          defecto (puro: Worker, render y pantalla)
    cancionesInstagram.js Las canciones de Instagram de cada cliente (`kit.musica.cancionesInstagram`) y la sugerida sin repetir
                          la última usada (puro y sin importaciones: también lo lee el kit)
    conMusicaApi.js       Cliente de POST /api/videos/<c>/con-musica y de seguir su render (lo carga ConMusica.jsx)
    musica.js             La música con SUNO por Kie: modelos V6, el pedido limpio, el cuerpo de createTask, leer las dos
                          pistas, el costo (puro; también el Worker)
    directorMusical.js    El DIRECTOR MUSICAL: lo que el código cuenta del video (BPM por los cortes, silencios, momentos), el
                          pedido a la IA con la música de la marca delante, leer su propuesta (sin artistas) y el respaldo (puro)
    efectosSonido.js      Los efectos del video animado: leerlos (`muestrasDeEfecto`), su pico (`picoDeEfecto`) y el AUDIO POR
                          PISTAS (`armarSonido`: voz, música y efectos; cada efecto nivelado contra la voz y contra la música del
                          segundo de antes, con techo bajo la voz; la música baja antes de un golpe); el whoosh, el impacto
                          (golpe y glitch) y el pop sintetizados son el respaldo (puro: el Container)
    efectosColocados.js   Los EFECTOS COLOCADOS: la lista de efectos anclados a un evento (escena, capa, palabra o segundo), las
                          REGLAS de cada papel medidas por earshot (alinear por arranque o pico, adelanto, dB sobre la música,
                          rachas, bajada de la música) y los automáticos como lista (puro: Worker, Container y pantalla)
    catalogoEfectos.js    El CATÁLOGO DE EFECTOS de la aplicación (283 MP3 en public/efectos/v1: earshot, MIT; uisfx, CC0): buscar
                          por papel o palabras (puro; sus datos pesan 80 kB: sólo Worker, Container y un chunk perezoso)
    catalogoEfectos.datos.js  Los datos del catálogo, GENERADOS por scripts/efectos/armar-catalogo.mjs (no se editan a mano)
    escucharSonido.js     ESCUCHAR SIN OÍDOS: con las pistas sueltas y los tiempos de cada palabra, el informe (cada efecto
                          frente a la voz y la música, qué palabra pisa, lo que se tapa o compite, densidad, huecos, volumen y los
                          5 momentos para una persona) y su texto (puro: el Container en /escuchar)
    bibliotecaSonido.js   La BIBLIOTECA DE SONIDO (música y efectos de cada cliente y de la agencia): la categoría por el modelo,
                          limpiar nombre, etiquetas, BPM y duración, el orden (la música de la marca primero) y qué pista encaja
                          con lo que propone el director musical (`pistasQueEncajan`) (puro: Worker, herramientas y pantalla)
    sonidosApi.js         Cliente de /api/sonidos (subir y medir lo que dura de su dirección, cambiar, quitar, copiar)
    revisionEscenas.js    La revisión antes de renderizar: subtítulos que tapan, texto que se sale o se parte, fuera de la zona
                          segura, capas encimadas; el instante «lleno» de cada escena (puro: mide con el lienzo que le dan)
    videoFormatoIA.js     El formato de escenas v1 contado a una IA (`formato_video`), sacado del mismo vocabulario que valida,
                          con un ejemplo NEUTRO que un test exige que valide (puro)
    voces.js              La VOZ del video animado: ElevenLabs v3 (principal) y v2, directo o por Kie, las voces de serie y las propias
                          del kit, el costo exacto, el texto que se manda y los tiempos de cada palabra en tres capas (del
                          motor, verificados al oírla, estimados sobre la duración del MP3) (puro; también el Worker)
    videoProductoEstudio.js  La receta en el Estudio: qué modelo, los dos fotogramas por el camino de una pieza, el video
    reelPedidos.js        Los PEDIDOS del reel por planos sin pedir nada (fotograma, video, clip, qué modelos): los arman la pantalla
                          y el encargo del servidor igual (puro; lib/reelEstudio.js los re-exporta)
    duracionesVideo.js    Las duraciones del reel POR RUTA con las llaves que hay: «uno» (un video que hace esa duración) o «clips»
                          (un clip por plano y el montaje); ya no hay «sólo Flow» (puro; también el Worker)
    motorDeVideo.js       EL MOTOR DE LOS VIDEOS: recomendado o uno para todo (agencia o cliente), quién puede con qué y el aviso
    motoresVideo.js       Los MOTORES DE VIDEO de prioridad (el orden, `prioridad` en el catálogo): qué hace bien cada uno y
                          la regla que, tras un desglose, sugiere el principal del video y el de cada toma (puro; Worker y MCP)
    montajeReel.js        «Montarlo aquí»: de los clips (o el video) de un reel al guion de un video animado (el clip a sangre, lo
                          que se dice, el gancho, los subtítulos, el logo y el llamado) y el guion del post por tramos (puro)
    encargoReelPuro.js    El reel como encargo, lo que comparten pantalla y Worker: salidas, fases del montaje, cómo se lee (puro)
    resultadoEnPost.js    Lo que el servidor pone SOLO en una publicación: el video en su sitio, y caption, guion y portada si
                          estaban vacíos (puro)
    guionVideo.js         La base común de todo guion de video: el guion que YA tiene la publicación, el producto, el criterio y
                          la marca, en las mismas líneas (puro)
    temporada.js          Las fechas especiales del cliente que se acercan (sin las delicadas) y cuál merece el aviso del mes (puro)
    modosFoto.js          Los atajos de «¿Qué quieres?»: modos de foto de producto y la versión de temporada (puro)
    portadaClic.js        «Portada que da clic»: 16 conceptos, el titular que se lee a 120 px, la escena por formato (puro)
    revisionVideo.js      «¿Está listo este video?»: los criterios, el pedido al motor que lo ve y el veredicto (puro; también el Worker)
    deconstructor.js      «Desglosar toma por toma»: el pedido para que el motor VEA un video y lo describa sin opinar
                          (ficha técnica, lo que se repite, el mapa de secuencia, el montaje), su lectura (tomas contiguas,
                          la cuenta, el ritmo de los cortes, sin palabras de valor), el texto y el mapa RESUMIDO que sigue un
                          guion (`resumenDeSecuencia`) (puro; también el Worker)
    pedidoVideo.js        Los pedidos a un modelo de video, cortos y en orden fijo (lo fijo, sujeto → acción → luz → cámara →
                          movimiento → sonido) y su recorte al revés si pasan de 1.000 (`armarPedidoVideo`; un storyboard,
                          `limiteDeStoryboard`): el clip, el video con storyboard y el del producto (puro)
    listoAnimar.js        «¿Listo para animar?» del storyboard: los cuatro criterios, el pedido a la IA que mira los fotogramas,
                          el veredicto (lo pone el código) y su frase (puro; también el Worker)
    piezasJuntas.js       «Las piezas juntas»: la rejilla de la hoja del mes, el pedido a la IA y su lectura (puro; también el Worker)
    hojaPiezas.js         La hoja de «Las piezas juntas»: las imágenes del mes numeradas en un JPEG (lienzo)
    revisionVideoApi.js   Cliente de /api/estudio/<c>/revisar-video y /serie (fuera de lib/estudio.js, que arrastra el catálogo)
    portadas.js           Las piezas del perfil por plantilla: estilos de portada, colores del kit, medidas (puro)
    materialTipo.js       Qué busca el cerebro según el TIPO de contenido, qué material falta (testimonios, garantía, equipo,
                          diferenciador, saber del rubro) y el pedido de la nota «Saber del rubro» (puro; también el Worker)
    pilares.js            Los 6 tipos de contenido de la agencia (+ Contenido humano), el ritmo semanal por
                          cliente, las sugerencias de temporada y la matriz (tipo × producto × nivel × deseo × perfil) (puro)
    estrategiaMes.js      La estrategia del mes (objetivos, etapas del embudo, el pedido a la IA y su lectura) y el BALANCE del
                          mes (formatos, tipos, niveles, productos y sus avisos) (puro; también lo importa el Worker)
    plantillasPlan.js     Las plantillas de plan: 3 objetivos × 3 negocios de arranque, juntar con lo guardado, la del
                          cliente, la línea que lee la IA (puro; también lo importa el Worker)
    plantillasApi.js      Cliente de /api/plantillas-plan
    recetas.js            Las RECETAS: el cómo de una pieza como dato (las de la casa, juntar con las de la agencia), el pedido
                          de «Crear con Claude» (handoff), el mensaje «/receta …» y lo que lee Claude (puro; también el Worker)
    accionesClaude.js     Las ACCIONES de la galería /claude (recetas con salida «plan»), sus grupos y las que no salen en modo negocio
    conectarClaude.js     El enlace oficial que abre Claude con el conector escrito
    conexionClaude.js     `useConexionClaude`: si esta persona ya conectó su Claude; se relee al volver a la pestaña
    sesiones.js           Los equipos donde está abierta mi cuenta: verlos y cerrarlos (0096)
    ayudaApi.js           /api/ayuda: el WhatsApp de ayuda y avisar a quien lleva la plataforma (0095)
    recetasApi.js         Cliente de /api/recetas y «Crear con Claude» (guarda el pedido, copia el mensaje, abre claude.ai)
    kitMarca.js           El kit de marca del Estudio: paleta, el bloque de marca (va en toda pieza), un preset
                          por tipo de contenido + los propios, el acabado, componer el pedido, el logo de
                          referencia, pedidos a la IA (puro; también lo importa el Worker)
    aprendizajeVisual.js  Lo que el kit aprende de los «Me gusta» y la papelera del Estudio: el pedido a la IA, las
                          guardas de las reglas, `kit.aprendido` en el bloque de la marca (puro; también lo importa el Worker)
    anclasEstilo.js       Las REFERENCIAS DE ESTILO de la marca (`kit.anclas`, hasta 6): limpiar, el aviso de lo que parece una
                          persona o una marca, las sugerencias de la casa y la línea corta que va en toda pieza (puro)
    kitDesdeImagenes.js   «Preparar desde imágenes» (moodboard): el pedido a la IA que MIRA de 3 a 10 imágenes de la galería, su
                          lectura (sólo lo visual) y `fundirMoodboard` (no toca presets, logo, reglas ni plantillas) (puro)
    variacionesAnuncio.js «Variaciones para anuncios»: de 3 a 5, qué cambia cada una (gancho, ángulo, composición, fondo,
                          detalle, encuadre), el encargo del director con la pieza maestra y el nombre de su carpeta (puro;
                          también el Worker)
    loteAnuncios.js       La producción en lote: las casillas (niveles, matriz deseos × perfiles × niveles, tipos),
                          la forma de cada pieza, el pedido y su lectura, la escena, la publicación y qué
                          composiciones funcionan con cada cliente (puro; también el Worker)
    loteEstudio.js        Cómo se arma cada pieza del lote (`pedidoDeLote`, lo que lee el director) y `ponerTexto` (la
                          compuesta recuerda su cruda: «Otra versión» sobre ella); los carruseles y reels del lote
    mejoraVideo.js        «MEJORAR MI VIDEO», «VARIOS ÁNGULOS» y «NUEVOS GANCHOS»: los modos (color, escalar, look, cambiar,
                          ángulos, alargar, ganchos, entrada y cierre con IA), nuestros LOOKS y ÁNGULOS, qué modelo edita según
                          lo que dura, el costo, los prompts y las VERSIONES de la unión (`planDeMejora`) (puro; Worker y MCP)
    coloresVideo.js       Los COLORES de «Mejorar mi video»: grades con filtros de ffmpeg, sin IA (puro; también el Container)
    plantillasVideo.js    PLANTILLAS de movimiento gráfico: el guion v1 de «Respondo tu comentario», «Búsqueda», «Producto que
                          salta» y «Logo sobre fondos», armado por el código (`guionDePlantilla`) (puro; también el Worker)
    loteServidor.js       El lote que lleva el SERVIDOR: armar cada pieza como paso (`pasoDeLote`, con «{{ESCENA}}») y
                          lanzarlo; un carrusel del lote (`lanzarCarruselDeIdea`)
    encargosApi.js        Los encargos desde el navegador: pedir, seguir (`seguirEncargo`), lanzar un carrusel, terminar lo
                          que necesita lienzo (`terminarPaso`, una vez) y, al abrir la app, lo que quedó (`terminarPendientes`)
    laminaPedido.js       El pedido de UNA lámina completo (`armarLamina`): lo usan la pantalla y el servidor (puro)
    encargos.js           Los encargos del Estudio, lo compartido con el Worker: el hueco de la escena, topes y cómo se
                          cuenta cada pieza en pantalla (puro)
    edicion.js            Editar una imagen ya hecha: el pedido, con qué modelo, la proporción (puro; también el Worker)
    estructurasCarrusel.js  Las estructuras de un carrusel (errores, mitos, paso a paso…): rotar por tipo sin repetir (puro)
    formasGancho.js       Las FORMAS DE GANCHO de la agencia (22, con palabras propias: cómo, niveles, voces, tipo, si piden
                          un dato real, si sirven en pauta, dónde van) y los ganchos visuales del primer segundo de un reel;
                          cuál toca a cada pieza (`formaPara`, `formasParaGanchos` para las 3 de una UGC), lo que se aprende
                          de los resultados del cliente (`aprenderFormas`) y las reglas del gancho: cifra que no está en
                          ningún sitio y frases de miedo (`problemasDelGancho`) (puro, sin importaciones; también el Worker)
    loteMes.js            El lote del MES completo: días por el ritmo y la temporada y su plan (puro; también el Worker)
    ideasEstudio.js       «Dame ideas» del Estudio: el plan (tipo, composición, producto), el pedido y su lectura
                          (puro; también lo importa el Worker)
    ideasFormato.js       «Dame ideas» de carrusel (tema + guion por láminas) y de reel IA (idea central) (puro; también el Worker)
    director.js           El DIRECTOR CREATIVO: su manual (el de la casa y el de Ajustes), la ficha de diseño, asegurar el texto
                          exacto, el pedido por tandas y su lectura, lo que el asistente sabe para diseñar (puro; también el Worker)
    disenoChat.js         Las herramientas de diseño del asistente: el plan y su costo, crear de 3 en 3, las imágenes que vuelven al
                          modelo, corregir, la versión final, lo que funciona (lazy)
    herramientasDiseno.js Las definiciones de esas herramientas (fuera de api.js: el bundle principal está en su tope)
    historiasEstudio.js   Las 3 historias del post por el Estudio: el director escribe su texto, el modelo del cliente, el control
    promptImagen.js       El pedido de la imagen de un post, YA LISTO (`promptImagen` + la huella `promptImagenDe`): lo escribe
                          el motor de ideas y «Crear con IA» / «Crear la imagen aquí» no esperan a «Mejorar idea» (puro)
    ideaPublicacion.js    «Generar» la idea de UNA publicación vacía por el camino del lote (modo «publicacion»): el pedido y
                          `rellenarConIdea` (sólo lo vacío)
    reglasFormato.js      QUÉ LLEVA CADA FORMATO, una sola regla (historia: ni guion, ni caption, ni hashtags; reel: sin texto en
                          la pieza; hashtags siempre aparte): la leen el motor, la completitud y el panel (puro, carga inicial)
    camposTexto.js        Lo que le FALTA a una publicación por el motor (modo «campos»): la casilla, el pedido, su lectura y
                          ponerlo (sólo rellena; el campo de su botón se reescribe); lo que le falta (`camposQueFaltan`,
                          `textosQueFaltan`), los campos de su botón (`camposConSuBoton`) y el concepto de su semana
                          (`conceptoDelDia`) (puro; también el Worker)
    escribirTextos.js     El cliente del modo «campos»: un campo («IA» del panel y del banco), lo que falta del mes
                          («Completar», «Generar con IA» de la lista, «Planificar mes») (en diferido)
    ideaPublicacionPura.js  Lo PURO de la idea de una publicación (ideaPublicacion.js lo reexporta: importa ./db): las casillas
                          sin idea, lo que ya hay en el mes, `rellenarConIdea` y `conIdea` (la idea del motor en su
                          publicación, como el paso de las ideas del asistente del mes) (puro; también el Worker)
    planMes.js            «Planificar mes» sin trampas: semanas = filas de la rejilla, el borrador por cliente y mes, los días
                          ocupados y la publicación que sale del plan con la ficha de diseño ya pagada (puro)
    cicloVentas.js        El CICLO DE VENTAS del curso de campañas: las 4 etapas (presentación, evaluación, conversión, ascensión)
                          con sus alias de antes (`idEtapaCiclo`), tipos de negocio, destinos y cuenta (puro; carga inicial)
    cicloNegocio.js       Qué pieza va en cada etapa según el negocio y el destino (`CICLO_POR_NEGOCIO`, `cicloDe`, `OBJETIVOS_CICLO`):
                          la tabla del curso con palabras propias y lo deducido; se importa de AQUÍ, no de cicloVentas.js (puro)
    tiposArte.js          Los 10 TIPOS DE ARTE (enlazados a COMPOSICIONES, PILARES y etapas) y los 6 SESGOS (con su táctica del
                          gancho); `lineaDeTiposArte` para el director y el motor de ideas (puro; también el Worker)
    maletas.js            El SEMÁFORO de las 7 maletas por producto (verde, ámbar, rojo; «si falta una, no lances»),
                          `maletasQueFaltan` para el plan de campañas, el resumen y la tarea «Pedírselo al cliente» (puro)
    pauta.js              LO QUE VA A PAUTA: `post.pauta` (etapa del ciclo, nivel, cómo se monta, `auto`) y `post.anuncio` (3–5 textos,
                          títulos, descripción, botón), la regla del anuncio que lee la IA (con la tabla del ciclo del negocio), qué
                          se marca solo (tipo «Anuncio» y la oferta del mes) y la revisión de anuncio con sus arreglos (puro; también
                          el Worker)
    tresQ.js              La REVISIÓN 3Q de lo que corre en el Ads Manager: cifras con las métricas del curso, Q1 frente al
                          número mágico (30/14/7 días), Q2 con umbrales, Q3 (qué hacer y a dónde ir), efecto desglose,
                          aprendizaje, cuándo se pausa, la etapa de cada campaña, lo grave del cron (puro; también el Worker)
    umbrales3q.js         Los umbrales de la revisión 3Q (los del Manual de campañas) y su limpieza (puro, pequeño)
    columnasAnuncios.js   Las columnas de Anuncios → Campañas (puro, también el Worker): los conjuntos de la casa, los
                          grupos y las MÉTRICAS PROPIAS (la fórmula con su analizador propio, sin eval; limpiar lo guardado)
    arbolCampanas.js      El árbol de Anuncios → Campañas (puro): junta la revisión 3Q con la lista y el detalle (lo que
                          está en pausa), el chip 3Q, el tono del costo frente al número mágico, las columnas y las tarjetas
    compararAnuncios.js   «Comparar anuncios» de Anuncios → Campañas (puro): una fila por anuncio encendido, en qué paso pierde
                          gente frente a la mediana de los demás (inicio y mitad del video, clic, página o chat, compra), qué
                          hacer (el veredicto 3Q traducido, nunca recalculado), ordenar, filtrar y el resumen en una frase
    porQueGano.js         «Por qué ganó el mejor» de Comparar anuncios y revisar_campanas (puro): el ganador por tipo de resultado, en
                          qué paso les gana a los demás y la duda del cliente que responde (sólo la de su ángulo del estudio)
    alertas3q.js          LO QUE SE VE DÍA A DÍA en la revisión 3Q, sobre la serie diaria de Meta: el ritmo de gasto frente al
                          plan del mes, el destino que falla (clics sin conversaciones, o menos por clic con el CTR igual), el CPM
                          fuera de lo normal (de fuera o suyo), el anuncio que se cansa y el formato que se lleva casi todo; lo
                          grave para el cron (puro; también el Worker)
    consejos3q.js         CONSEJOS QUE LLEVAN A LA ACCIÓN: el mapa ÚNICO de lo que se puede hacer con cada acción de la Q3,
                          cada veredicto y cada alerta del día a día (un botón a la pantalla donde se arregla, el enlace al
                          Administrador de anuncios o de eventos, «Revisar la página / el WhatsApp» o el día en que se vuelve
                          a mirar), y «antes de pausar» el único anuncio encendido de un conjunto (puro)
    recorridoWeb.js       El recorrido de la web (clic → visita → ver producto → carrito → pago → compra): cuántos, qué parte
                          pasa de cada paso al siguiente y en cuál se pierde más gente; «sin dato» lo que Meta no da (puro)
    revisarDestino.js     Revisar el destino antes de culpar al anuncio: cuándo se ofrece, qué clase de destino es (tienda,
                          formulario, WhatsApp, local) y la lista corta de arreglos con lo que los datos ya señalan (puro)
    efectoCambio.js       ¿Funcionó el cambio? Lo que se pausó o el presupuesto que se cambió desde la aplicación hace 7–14 días,
                          con cómo iba antes (días 15 a 30) y cómo va ahora (últimos 7): mejor, igual o peor, con el dato; sale
                          de las ventanas que la revisión ya lee (puro; también el Worker)
    origenRoas.js         De dónde sale cada ROAS que se enseña: de Meta tal cual, ajustado con las ventas apuntadas o
                          estimado con la tasa de cierre; un solo sitio para las tres etiquetas (puro)
    revision3qApi.js      Cliente de /api/anuncios/clientes/<c>/revision, /etapas y /revision/pendientes
    planCiclo.js          El PLAN DE CAMPAÑAS (curso, entrega 6): las campañas del ciclo (presentación y evaluación en una cuenta
                          nueva, las cuatro con historial, y la de TEMPORADA si el mes trae oferta o fecha comercial), su
                          presupuesto (la inversión de los números del negocio × el reparto del Manual; en la campaña o en los
                          conjuntos), los conjuntos con públicos y exclusiones, qué pieza va en cada anuncio (ordenada por lo que
                          se aprendió de sus anuncios), la guía de montaje, las 5 hojas del Excel de estrategia y el texto (puro;
                          también el Worker)
    planCompleto.js       «Un plan que se completa»: lo que le falta al plan (`loQueFalta`: textos, piezas y lo rojo) y el
                          simulador dentro del plan (`simulacionDelPlan`: el dinero del plan en tres escenarios, frente al
                          número mágico y a la meta de ventas)
    recorridoAnuncios.js  El recorrido de cinco pasos de los anuncios de un cliente (números, presupuesto, plan, crear,
                          mejorar): el estado de cada uno desde lo guardado y a qué pestaña lleva
    revisionPrevia.js     La revisión ANTES DE PUBLICAR una campaña: los puntos en verde, amarillo, rojo o «revísalo tú»
                          (campaña, anuncios, destino, cuenta) desde el borrador y los hechos que averigua el servidor; lo
                          rojo no se sube (puro; también el Worker)
    anuncioEnConjunto.js  Un anuncio nuevo en un conjunto que ya corre, o en lugar de uno viejo: leer del conjunto el
                          objetivo y el destino, validar y revisar UN anuncio con las reglas de siempre, sus parámetros
                          para Meta (en pausa), el resumen que se confirma y el aviso final (puro; también el Worker)
    rechazos.js           Un anuncio rechazado, explicado: por políticas (se corrige el anuncio) o técnico (se arregla la
                          cuenta), con el motivo que da Meta y qué hacer (puro; también el Worker)
    erroresMeta.js        Los errores de Meta al crear o cambiar anuncios, en español y con qué hacer, por código COMPLETO
                          (código/subcódigo), por código o por palabras de su frase, y en qué nivel se quedó la creación
                          (puro; también el Worker)
    politicasAnuncio.js   Las señales de políticas de Meta en el texto de un anuncio: promesas, categorías especiales y los
                          tipos de negocio con reglas y edad mínima; las causas probables de un rechazo con la frase exacta
                          (puro; lo usan la revisión antes de publicar y los rechazos)
    saludoAnuncio.js      El saludo de WhatsApp y el mensaje ya escrito de un anuncio (page_welcome_message)
    despuesDeCrear.js     Después de crear una campaña: qué quedó en Meta, qué no y qué falta hacer a mano, comparando el
                          borrador con lo que el servidor volvió a leer (puro; también el Worker)
    planCrecer.js         El PLAN PARA CRECER: los «súbele un 20 %» de la revisión ordenados en cuatro semanas por conjunto
                          (cada cuántos días, el techo, los frenos, volver al presupuesto anterior, crecer hacia los lados y
                          el aviso de depender de un solo conjunto); sólo propone (puro; también el Worker)
    manualCiclo.js        Lo del Manual que lee el plan: el reparto por etapa (60/20/10/10, que sume 100), el de un cliente a
                          mano (`repartoDelCliente`) y los anuncios por conjunto (3–6) (puro)
    anunciosPlan.js       Los ANUNCIOS del plan de campañas: «¿Qué vas a hacer?» (campañas, productos, lo que se quiere lograr), lo
                          decidido de cada hueco de anuncio (publicación escogida o «anuncio nuevo», cómo se monta, sus textos), el
                          pedido de sus textos a la IA y su lectura, «Cambiar» (cualquier publicación del cliente) (puro)
    publicosMeta.js       Los públicos que se crean por la API: qué son, su regla para Meta, su nombre (el del plan), el tamaño que
                          dice Meta, los contactos de una lista y su cifrado SHA-256 (puro; también el Worker)
    formulariosMeta.js    El formulario instantáneo de Meta: campos, validación, sus parámetros y los permisos que faltan (puro)
    loteABorrador.js      Un lote de piezas (galería o Estudio) → borrador de campaña, sin publicarlas: un anuncio por pieza, un
                          conjunto por idea si hay bastantes, y qué falta subir (`piezaClave`) (puro; también el Worker)
    planABorrador.js      Una campaña del plan de campañas → borrador de Anuncios → Crear: los públicos del plan buscados entre
                          los de la cuenta por su nombre, el presupuesto por conjunto, los anuncios de cada hueco con su pieza
                          (`piezaPostId`) y sus textos; lo que no está en la cuenta, dicho en `delPlan` (puro)
    textosNivel.js        Cómo se le habla a cada NIVEL de consciencia en un anuncio y la regla de 100 (qué nivel lleva cada anuncio
                          de una campaña; el tipo de lo que se produce para un nivel) (puro; también el Worker)
    xlsx.js               Un .xlsx sin librería: SpreadsheetML mínimo sobre lib/zip.js (puro)
    lotePauta.js          El lote del Estudio abierto por la dirección: ?lote=mes, ?lote=pauta (el plan de campañas) y
                          ?lote=anuncios (la revisión 3Q) (puro)
    planCicloApi.js       Cliente de /api/anuncios/clientes/<c>/ciclo
    enPauta.js            «Cerrar el ciclo» (entrega 7): qué publicación del calendario es cada anuncio (el creativo frente al id
                          que guardó la cola), lo que se guarda en `anuncios_clientes.en_pauta`, «En pauta · etapa · costo», y
                          «Para pautar» (lo orgánico que rindió y no corre); la foto guarda también cuánto se leyó (`leidos`)
                          y cuándo se creó cada anuncio (`creado`), para el cuadro de personas (puro; también el Worker)
    aprenderAnuncios.js   Qué tipo de arte, nivel, composición y etapa salen más baratos para un cliente, con muestra mínima
                          (`preferenciasDeAnuncios`: lo leen el motor de ideas, el director y el plan de campañas) (puro)
    enPautaApi.js         Cliente de /api/anuncios/clientes/<c>/en-pauta y /para-pautar (lo de un cliente, 2 min)
    cuadroPersonas.js     «¿A quién no le estás hablando?»: el cuadro PERSONA × MENSAJE de los anuncios de un cliente (personas y
                          mensajes del estudio aprobado, cada casilla con sus anuncios y su gasto de 30 días, lo gris «todavía
                          no se sabe», los huecos con tres ideas apoyadas en frases reales, lo asignado a mano y el pedido a
                          la IA que propone). Con pocos datos no afirma: una casilla sólo «rinde» con 30 resultados y 7
                          días, el peso de cada persona en lo que dicen los clientes pide 30 voces y se compara con su
                          parte del gasto (15 puntos), «desatendida» descarta antes tres cosas, los «para todos» van aparte,
                          las cuentas se comprueban contra el gasto leído, el reparto de la próxima tanda y
                          `crucesCubiertos` (para el plan de campañas; todavía nadie lo usa) (puro; también el Worker)
    kitWhatsApp.js        El KIT DE WHATSAPP BUSINESS de un cliente: limpiar (atajos, etapas del ciclo, guiones casados con el
                          catálogo), el pedido a la IA y su lectura, los PRECIOS que pone el código ({precio}, {precios}, {oferta}),
                          los avisos (cifras fuera del catálogo, garantía que el estudio no tiene, «[completar: …]»), volver a
                          proponer sin pisar lo editado y «Copiar todo» (puro; también el Worker y la herramienta kit_whatsapp)
    vozCliente.js         «La voz de tus clientes»: las preguntas (una obligatoria), limpiar lo que manda quien responde (trampa
                          para robots), el resumen, el enlace y los mensajes (puro, sin importaciones: la página pública lo carga)
    vozAlEstudio.js       «Llevar al estudio»: el pedido a la IA, la propuesta comprobada (testimonios sólo con permiso y con sus
                          palabras) y ponerla en el borrador del estudio (puro; aparte porque arrastra el estudio de mercado)
    whatsappApi.js        Cliente de /api/whatsapp y /api/publico-voz
    formularioCampos.json Los CAMPOS del formulario de onboarding como dato (secciones → campos, los 7 elementos de venta):
                          el JSON de la sesión del formulario nuevo se pone aquí con esta forma
    esencialMarca.js      «Lo esencial» de una marca (puro): los ocho pasos, limpiar, el avance y la PAUTA que sale de ella
    campanaProducto.js    La campaña de un producto (puro): tres piezas «Va a pauta», una por etapa, y sus días libres
    guiaMontaje.js        La guía para montar en Meta lo que va a pauta (puro, ligero: lo carga el panel de una publicación)
    preguntasPlan.js      Planear sin repetir preguntas (puro): «ya se sabe» y «pregunta sólo esto», con lo esencial, el plan, los estilos y los productos
    formularioCliente.js  El formulario de onboarding (puro): normalizar los campos (también la forma de un formulario HTML:
                          name/label/type/options; la versión lleva la huella de los campos), limpiar lo que manda el cliente,
                          juntar por campo, el avance de los 7 elementos, las respuestas por sección y el texto de ver_formulario
    formularioEnlace.js   El enlace del formulario y el mensaje para WhatsApp (aparte: el botón de la cabecera no carga los campos)
    formularioApi.js      Cliente de /api/formulario y /api/publico-formulario, y `mensajeDelFormulario` («Enviar formulario»)
    numerosNegocio.js     Los NÚMEROS DEL NEGOCIO de un cliente (cada dato con su origen) y las tres calculadoras de la agencia,
                          con sus mismas cuentas: objetivo (la Calculadora de presupuesto), equilibrio (deeplook, «todo el
                          negocio» y «sólo la pauta»), el Simulador (5 modos y 3 escenarios), el número mágico con su alarma y
                          lo que propone la IA (puro; también el Worker)
    negocioApi.js         Cliente de /api/anuncios/clientes/<c>/negocio (leer, guardar con `antes`, proponer)
    ventasSemana.js       «Tus ventas de la semana»: el lunes de Panamá, la ventana del cliente (3 semanas) y la de la
                          agencia (8), limpiar lo que llega, la tasa de cierre MEDIDA (cada semana de ventas con las
                          conversaciones de la anterior, 4 semanas), el ROAS real de WhatsApp, «sin medir desde…» y el
                          mensaje de los lunes (puro; también el Worker)
    ventasApi.js          Cliente de /api/ventas y /api/publico-ventas
    embudo.js             Los objetivos del mes, las etapas del ciclo de ventas (las de antes, por alias) y la estrategia guardada (pequeño: lo lee la tarjeta de
                          la campaña; estrategiaMes.js lo reexporta) (puro)
    control.js            El CONTROL DE CALIDAD de una pieza: el pedido a la IA (que la mira), comparar el texto palabra por
                          palabra (con tildes), el veredicto, la corrección quirúrgica del texto (puro; también el Worker)
    controlEstudio.js     Controlar y corregir: la pieza al terminar (lote, carrusel, «Producir el mes», compositor), editar
                          SÓLO el texto mal escrito de la misma imagen y quedarse con la mejor
    muestraFuente.js      La fuente de la marca en el navegador: registrarla para el lienzo y dibujar su muestra
    revisionIdeas.js      La revisión interna de las ideas: cuáles se revisan, cuáles están aprobadas por dentro (puro)
    sistemaCarrusel.js    El sistema de diseño de la portada de un carrusel (titular, zona del texto, márgenes, colores): el
                          pedido a la IA que la mira, su lectura y la línea que va en cada lámina y en el control (puro)
    zip.js                Un ZIP sin comprimir hecho en el navegador («Descargar el carrusel»), con su CRC-32 (puro)
    logoEncima.js         El logo ESTAMPADO: modos, esquinas, `posicionLogo` (puro, también lo lee el kit) y el lienzo
    logoEstudio.js        Estampar el logo y subir la pieza nueva a la galería; `conLogoSiToca` para lote, carrusel y mes
    acabadoLienzo.js      El texto de la plantilla y el logo ENCIMA de una pieza, dibujados en un contexto ya creado (puro: lo
                          comparten la pantalla y el Container, POST /acabado)
    recrear.js            «Recrear un anuncio»: el análisis en pocas líneas, la versión de partida y lo que va al
                          compositor (el anuncio sólo por su forma, las fotos del producto delante) (puro)
    otraVersion.js        «Otra versión» y «Recrear con mi marca» de un medio de la PUBLICACIÓN: se hacen ahí y ocupan
                          su sitio; «Recrear un anuncio» en imagen y «Generar en 4:5 con IA» (todo por el servidor) (lazy)
    piezaServidor.js      UNA pieza (o unas pocas) con las reglas del lote: el pedido listo como encargo del servidor
                          (proporción, control con su corrección, logo estampado), seguirlo y devolver la final
    marcaDeHoy.js         Un pedido de antes con la MARCA DE HOY: cambia el bloque de la marca, el acabado y el logo por los
                          del kit actual y acorta la escena, nunca el final (puro)
    visorEstudio.js       «Otra igual», «Otra versión distinta» y «Editar» del visor, por el servidor (lazy: el chunk del
                          Estudio está en su tope); también el «Crear» del compositor (`pedirDelCompositor`)
    pestanasPanel.js      Las pestañas del panel de una publicación (Idea · Pieza · Publicar) y lo que pedían las de antes (puro)
    ponerPiezas.js        «Poner en una publicación…» desde el Estudio: a qué publicación (de cualquier mes) y el pedido (puro + API)
    piezaChat.js          La imagen o el video que pide el asistente, por el Estudio con el kit del cliente; la imagen, con el
                          director y por el servidor (lazy)
    referencias.js        Qué se toma de cada imagen de referencia (estilo, composición, producto…), la foto
                          REAL del producto (y si es de otra marca), el producto que nombra la idea (puro)
    galeriaPura.js        Lo PURO de la galería que necesitan la pantalla y el Worker: fotos de un producto, piezas de un
                          carrusel en orden, poner piezas en un post, igualar el texto (lib/estudio.js lo re-exporta)
                          y la regla de la PORTADA de un reel al poner piezas (`postConPiezas` con `como`)
    ordenGaleria.js       Lo que se PROPONE ordenar por los nombres de la galería (puro): las versiones («… v1 / v2 / v3»)
                          y las portadas («Portada …») de lo suelto; `ordenar_galeria` lo enseña y sólo con el sí lo guarda
    estudio.js            Cliente de /api/estudio y lo puro de la pantalla: filtros (también «Usadas / Sin usar»),
                          trabajos en curso, carruseles, reels y PROYECTOS agrupados en una tarjeta (`agruparGaleria`,
                          `contenidoDeProyecto`), las versiones apiladas con la portada del video dentro (`apilarVersiones`),
                          de una publicación al Estudio y del Estudio a una publicación
    vivo.js               WebSocket: reconexión, latido, presencia
    horas.js              «9am» → «09:00» y vuelta; la hora que se TECLEA («930», «21:30») (puro)
    conversaciones.js     Las conversaciones del asistente: título (el de la IA y el provisional), orden, cuándo (puro;
                          también lo importa el Worker)
    conversacionesApi.js  Cliente de /api/chat/conversaciones y la última abierta por navegador (sólo lo carga el chat)
    herramientasChat.js   Las herramientas del navegador que se le declaran al asistente (`getChatTools`; fuera de api.js:
                          la carga inicial está en su tope)
    asistentePost.js      El asistente DENTRO de una publicación: qué herramientas le quedan, la guarda del post_id y lo
                          que sabe del post (puro)
    turnoChat.js          Recuperar una vuelta del asistente que se cortó (teléfono bloqueado, pestaña atrás) (en diferido)
    bancoIdeas.js         El banco de ideas ÚNICO: vistas (de este cliente, generales, todas), referencias (enlace limpio,
                          red, formato sugerido), la idea nueva, filtrar, la fila de D1 (puro; también lo importa el Worker)
    bancoIdeasApi.js      Cliente de /api/banco-ideas y abrir «Guardar referencia» desde cualquier sitio
    descargar.js          «Descargar» de la galería también en el teléfono: la hoja de compartir con el archivo (Guardar
                          imagen / video; con la app instalada iOS no descarga), y si no, lo ya bajado; el ordenador, igual
    dictado.js            El micrófono del asistente: escucha hasta que se vuelve a pulsar, se reenciende si el
                          navegador lo corta, cada frase una vez, lo provisional aparte (SR inyectado)
    idioma.js             La regla del español latino neutro, puesta en toda llamada de texto (puro)
    components/calendario/PiezaMini.jsx  La miniatura y la etiqueta del tipo del mes y de la agenda (los colores del cliente)
    respuestasCliente.js  La cola de respuestas de /aprobar (pura): «suena a que le gustó», qué se reintenta, lo que se ve
    estadoChip.js         Qué dice el chip del mes: miniatura, icono de estado, idea (puro)
    youtube.js            Cliente de /api/redes/youtube (conectar, enlace, elegir canal, privacidad)
    lote.js               Editar muchas publicaciones de una vez (puro)
    exportarContenido.js  Texto de «Exportar ideas y descripciones» (puro)
    completitud.js        Cuánto le falta a una publicación; qué le falta a una SIN contenido para ir al cliente (puro)
    carrusel.js           El carrusel por láminas: partir el guion, el pedido de cada lámina, sus referencias, los
                          colores y las líneas de la plantilla de texto (puro)
    carruselEstudio.js    Crear las láminas en el Estudio una a una (la anterior y la portada de referencia)
    textoSobreImagen.js   La plantilla: el texto exacto encima de la lámina, con los colores del kit (lienzo)
    produccion.js         «Producir el mes»: qué semanas y qué días, de lunes a domingo o por fecha (puro)
    revisionMes.js        «Revisar el mes»: reglas (precio fuera del catálogo, competencia, fecha delicada, voseo,
                          sin llamado a la acción, hashtags), arreglar el voseo, el pedido de la revisión con IA (puro)
    agenda.js             «Mi día»: hoy, atrasos, periodos de las recurrentes (puro;
                          también lo importa el Worker)
    semanaTareas.js       «Mi día» por semanas: los días fijos de cada empresa, en qué día va cada tarea, qué cambia al
                          soltarla en una empresa (puro)
    foco.js               La empresa en foco de cada persona, por día
    loQueSigue.js         «Lo que sigue» con una publicación (el botón de la agenda y del panel en el teléfono) y las semanas de un mes
    pedidoCalendario.js   Lo que «＋ Crear» (barra del teléfono) le pide al calendario de un cliente: planear o campaña
    configIA.js           Nombres de modelos y niveles de razonamiento (puro)
    mensajeChat.js        Marcas del chat: piezas, imágenes, videos, contexto (puro)
    medios.js             Fotogramas de video, imagen para la IA, descarga a tamaño
    drive.js              Id de carpeta a partir del enlace, tipo y tamaño; el plan de «Guardar en Drive»: carpetas
                          Mes / Semana, nombres de pieza, qué subir y qué quitar (puro; también lo importa el Worker)
    guardarDrive.js       Guardar una publicación en Drive por tandas (llama al Worker)
    buscar.js             Lo que encuentra el buscador Ctrl+K (puro)
    resumenCliente.js     Por aprobar / con cambios / a medias; mes por defecto (puro)
    publicacion.js        Qué se publica, límites de cada red, qué ve el cliente, a qué
                          hora sale (puro; también lo importa el Worker)
    borrarDeRed.js        Qué se puede borrar de la red y cómo (API en Instagram; abrir la red en TikTok y PostPeer)
    cola.js               La cola de publicación resumida para la rejilla y el panel, la
                          página Programación y «Programar lo aprobado» (puro)
    vistaMes.js           «Ver el mes como se verá»: qué entra en la cuadrícula del perfil y en qué orden, el feed del mes, qué está
                          LISTO para programar sin la aprobación del cliente (y por qué no lo demás), la confirmación y los detalles
                          de cada publicación (puro; también el enlace del cliente, «Así se verá tu perfil»)
    historiasAuto.js      Historias automáticas: ajustes, qué día toca (Panamá), qué se prepara, cuál sale, la carga
                          de la cola y las frases (puro; también lo importa el Worker)
    vigenciaAnuncio.js   Hasta cuándo sirve una publicación COMO ANUNCIO (aprieta las reglas de las historias) y la oferta del mes sin lo vencido
    vigenciaHistorias.js  ¿Sigue sirviendo una historia automática? Las reglas (felicitaciones, días especiales, promociones, meses
                          y fechas nombradas), lo más restrictivo de reglas e IA, el pedido a la IA que MIRA la historia (puro; también el Worker)
    historiasRepost.js    La historia de un post ya publicado, dibujada: la imagen encajada en 9:16 y su frase (lienzo)
    historiasAutoApi.js   Cliente de /api/historias-auto y preparar lo que falte (también sola, al abrir la aplicación)
    resultados.js         De las filas de métricas a cifras, formatos, horarios (puro)
    colores.js            Colores y logo de la marca a partir del ADN (puro)
    semanas.js            La vista de lista por semanas: agrupar, resumen, cuál se abre (puro)
    campanas.js           La campaña del mes y de cada semana: semanas de la rejilla, el pedido a la IA
                          y su lectura (puro)
    fechasEspeciales.js   Feriados de Panamá, comerciales e internacionales (Pascua y Carnaval
                          calculados) + lo que elige cada cliente; el pedido a la IA (puro)
    subir.js              «Subir»: formato deducido, redes por defecto, rellenar lo vacío con
                          la propuesta de la IA, poner o mover una publicación de día (puro)
    repetir.js            «Post que se repite»: las reglas (semana, n.º día del mes, último, número), qué le toca a un
                          mes y la copia como idea (puro)
    notasSemana.js        La NOTA FIJA de cada día de la semana («los lunes, muebles y camas»): limpiar, la de una fecha, el
                          producto que nombra, ponerla en las casillas del motor de ideas (puro; también el Worker)
    planSemanal.js        El plan semanal ÚNICO de la empresa (formato, tipo, HORA y nota de cada día; `clients.plan_semanal`):
                          leerlo (también lo de antes), la barra de los días, guardarlo con las columnas de antes derivadas,
                          volver al estándar, la hora del plan de una publicación (puro; también el Worker)
    asistenteMes.js       El asistente del mes: los 5 pasos, el paso que le toca a un mes, las casillas del plan semanal,
                          ponerlas en el calendario, las horas en bloque, `opciones.asistente` (puro)
    asistenteMesApi.js    Cliente de /api/estudio/<c>/reel/mes (los reels del mes: costo y lanzar)
    aprobacion.js         Qué aprueba el cliente (idea o pieza final; la «idea» del sistema se va con la pieza, sólo
                          la que escoge una persona se queda), qué cuenta de su respuesta, por programar / por
                          producir, cambios tras aprobar, contar como pieza la idea aprobada que ya tiene archivo
                          (puro; también lo importa el Worker)
    trabajo.js            Equipo: menciones, las 4 etapas que salen solas (`detalleEtapa`, `marcarEnviadas`), qué ve el
                          cliente con revisión interna, historial (qué cambió) y carga (puro; también lo importa el Worker)
    informeRedes.js       Qué redes entran en el informe mensual: limpiar, ¿entra?, describir (puro; también el Worker)
    programarAprobadas.js Preparar imágenes, guardar y programar en lote lo aprobado de un calendario (cada una por su lado)
    prepararRedes.js      Lo que necesita una publicación para salir en cada red, como plan: normalizar (JPEG, medidas) y las
                          copias 4:5 / 9:16 / TikTok 1080p (puro; también el Worker, para prepararla sin pantalla)
    descargarImagen.js    Descargar una imagen a una medida exacta (el asistente; aparte de medios.js por su peso)
    portadaNitida.js      ¿La portada del video se ve negra, lisa o borrosa en el feed? Y el mejor fotograma (puro: navegador y
                          Container); portadaNavegador.js la mira al programar desde la pantalla
    encajarLienzo.js      Encajar o reducir una imagen en un lienzo que se le da (puro: navegador y Container)
    prepararEnvio.js      Al enviar el mes con «Programar al aprobar»: preparar las piezas (JPEG, 4:5) para que el servidor
                          las programe solo (en diferido: la carga inicial está en su tope)
    tema.js               El modo claro, por persona y por equipo (localStorage); los colores, en `:root[data-tema="claro"]`
    sesionActual.js       Quién está dentro (papel), para las piezas que no reciben `yo`; `apagada` y `modeloApagadoAqui` (0092);
                          `segun(agencia, negocio)`, `esteCliente()` y `nombreRedes()`: cómo habla la pantalla a cada uno
    preguntar.js          `await preguntar(…)`: el «¿seguro?» de la aplicación, en vez de window.confirm (lo pinta Pregunta.jsx)
    enClaro.js            Un error técnico, dicho en palabras claras para un negocio (el crudo queda en `e.tecnico`)
    tiposDeVideo.js       Los nombres ÚNICOS de cada forma de hacer un video, para todas las pantallas
    auditoria.js          Auditoría de perfil: cifras, usuario, límites de Instagram (puro;
                          también lo importa el Worker)
    biblioteca.js         Biblioteca de anuncios de Meta: la consulta (topes), los parámetros de
                          /ads_archive, el enlace a la web, la tarjeta sin token y el CSV (puro;
                          también lo importa el Worker)
    bibliotecaApi.js      Cliente de /api/biblioteca (buscar y filtros guardados; también Scrape Creators)
    scrapeCreators.js     La Biblioteca por Scrape Creators: la consulta limpia, la ruta y los parámetros de cada endpoint,
                          cada anuncio como tarjeta, los errores dichos para la persona; y TikTok (los pedidos de una cuenta, una
                          palabra o #hashtag y un video, leer su respuesta «aweme» con tolerancia, las palabras de tendencia,
                          `cifraCorta`) (puro; también el Worker)
    meses.js              Calendario siempre activo: mes virtual (sin cajón), recorrer meses,
                          fusionar lo escrito en un mes vacío, días de los meses vecinos (puro)
    bandeja.js            Cliente de /api/bandeja (comentarios, hilos, interruptor, acciones)
    bandejaVista.js       La Bandeja: ventana de 24 h de los mensajes, filtros, conversaciones,
                          permisos que faltan (puro; también lo importa el Worker)
    anuncios.js           Meta Ads: objetivos ODAX, dinero en unidades menores, validar el asistente,
                          el cuerpo de cada llamada (TODO en PAUSED), resultados por objetivo (puro;
                          también lo importa el Worker)
    estratega.js          El estratega de campañas: las cuentas (costo máximo por resultado, tres escenarios), el
                          manual de la agencia, la nomenclatura, el pedido a la IA, leer el plan, pasarlo a «Nueva
                          campaña» y a texto (puro; también lo importa el Worker)
    diagnostico.js        El diagnóstico de las campañas activas: las reglas (apagar, revisar, renovar, vigilar,
                          escalar, duplicar) sobre 7 días frente a 30 y al costo aceptable (puro; también el Worker)
    informeAnuncios.js    El informe de anuncios: las cifras (4 grandes con el mes anterior, el día a día, los mejores
                          anuncios, las campañas), quitar el costo, el pedido a la IA y su lectura (puro; también el Worker)
    anunciosApi.js        Cliente de /api/anuncios
    cuentasAnuncios.js    Varias cuentas publicitarias por cliente (0111): las herramientas que piden cuenta y las de un cliente
    cuentaActiva.js       La cuenta con la que se trabaja: la añade sola a cada llamada de anuncios
  components/
    Icon.jsx              Set de iconos SVG monocromos (rejilla 24, trazo 1.75)
    BarraPestanas.jsx     Una barra de pestañas accesible (role="tablist", flechas, Inicio, Fin, foco): las del cliente,
                          sus sub-secciones y Anuncios
    cliente/Crear.jsx     La pestaña Crear: el director («¿Qué quieres crear?») y la galería del Estudio, con el aviso del kit (lazy)
    cliente/Referencias.jsx  La pestaña Referencias: banco de ideas, «Lo mejor» del cliente y la competencia (lazy)
    cliente/Marca.jsx     La pestaña Marca: semáforo del kit, ficha, kit y voz, cerebro, plan semanal, fechas y Drive (lazy)
    cliente/SemaforoKit.jsx  El semáforo del kit en pantalla (plegado; «Subir el logo» ahí mismo) y su aviso corto
    cliente/cliente.css   Los estilos de esas tres pestañas, de las sub-pestañas y del semáforo (van con sus chunks)
    SeccionComoTrabajamos.jsx  Ajustes → «Cómo trabajamos»: recetas, estructuras de guion (UGC y voz en off), la música y los efectos de
                          la agencia, plantillas de plan y manuales
    Drive.css / FichaCliente.css / PestanaContenido.css  Estilos que salieron de index.css (el CSS inicial estaba en su tope)
    Presencia.jsx         Avatares, estado de la conexión, «X está editando»
    Pregunta.jsx          El diálogo de `preguntar` (alertdialog; el foco entra en «Cancelar»)
    Interruptor.jsx       EL interruptor (role="switch") y su fila con etiqueta, descripción y motivo: para los ajustes que se
                          quedan y surten efecto al momento
    SelectorFecha.jsx     Calendario del mes para escoger una fecha (portal)
    SeccionIA.jsx         Ajustes → IA: modelo, nivel al escribir, nivel del asistente
    SinPreguntarAjuste.jsx  Ajustes → IA → «Crear imágenes sin preguntar»: la casilla y el tope por pedido (sólo el administrador)
    MotorVideoAjuste.jsx  «El motor de los videos» en Ajustes → IA y en la Marca de un cliente (recomendado o uno para todo)
    SeccionPresupuesto.jsx  Ajustes → presupuesto, qué pasa al llegar, consumo por día/cliente
    SeccionDrive.jsx      Ajustes → Integraciones: conectar Google Drive
    SeccionMeta.jsx       Ajustes → Integraciones: conectar Meta y asignar cuentas
    SeccionTikTok.jsx     Ajustes → Integraciones: TikTok de cada cliente, por PostPeer (conectar, pegar el id)
    SeccionInstagramPostPeer.jsx  Ajustes → Integraciones: la excepción del Instagram sin página de Facebook, vinculado por PostPeer
    SeccionYouTube.jsx    Ajustes → Integraciones: el canal de YouTube de cada cliente y su privacidad
    SeccionInformes.jsx   Resultados → informes mensuales: generar, revisar, compartir
    InformeVista.jsx      El informe como documento (claro, con la marca, imprimible)
    AuditoriaVista.jsx    La auditoría de perfil como documento, con copiar y portadas, referentes, fijados y
                          «Aplicar en el perfil» (guardada: quién y cuándo, «Comprobar en Instagram», «Perfil optimizado»)
    PiezasPerfil.jsx      Portadas de destacados (7 estilos, uno con el logo del kit) y foto de perfil con el logo, dibujadas en un lienzo (lazy)
    Graficas.jsx          Línea y barras en SVG, sin librería
    MedidorIA.jsx         El gasto del mes contra el presupuesto, en la cabecera
    Avisos.jsx            La campana: la bandeja de avisos de cada persona (y las del sistema)
    PorProgramar.jsx      «Aprobadas, por programar» (el paso final) e «Ideas por producir» (con su pieza: «Contarla
                          como aprobada»)
    HistoriasAutomaticas.jsx  «Historias automáticas» en Programación: interruptor, hora, redes, lo preparado (lazy)
    CargaEquipo.jsx       Qué tiene cada persona los próximos 7 días
    PanelTareas.jsx       Las tareas al lado, como Google Tasks: «Hoy» fijo, lo demás plegable (lazy)
    SemanaTareas.jsx      «Mi día» por semanas: lunes a sábado, cada día con sus empresas fijas y sus tareas, «Por agendar»
    RepasoAtrasadas.jsx   El repaso de la mañana: qué se hace con cada atrasada
    ElegirDia.jsx         «¿Cuándo la haces?»: sin día, hoy, mañana u otro día (el `today_date` de una tarea)
    InicioNegocio.jsx     El inicio del MODO NEGOCIO (0095): una marca, cinco pasos y atajos a Claude (lazy)
    ConectaClaude.jsx     «Conectar mi Claude» con sus tres pasos
    Ayuda.jsx             `BotonAyuda` (WhatsApp) y `BotonAvisar` (aviso a la plataforma)
    RedesEmpresa.jsx      Ajustes → Tus redes de una empresa: Meta por el portafolio; TikTok y YouTube, su permiso
    PieFirma.jsx          Quién firma una página pública de una empresa (0098)
    plataforma/Vender.jsx Planes y cobro, el plan y los pagos de una empresa, y el gasto por proveedor (0098)
    Novedades.jsx         «¿Qué hay de nuevo?»: el aviso de la plataforma en el inicio de una empresa (0101)
    plataforma/NovedadesPlataforma.jsx   /plataforma → Ajustes: escribir y quitar esos avisos
    CalendarView.css      Estilos que sólo usa el mes (deshacer, el mes vacío por semanas): fuera de la carga inicial
    MenuMas.jsx           El menú «···» (OverflowMenu): la cabecera del cliente y las barras del calendario
    plataforma/BarraVisita.jsx  «Ves lo de…» y Salir, mientras se mira como una empresa
    plataforma/Catalogo.jsx  /plataforma → Estilos y planes para las empresas: encender, publicar, editar, por plan y por empresa
    PlanYAyuda.jsx        Ajustes → Tu plan y ayuda de una empresa: créditos, recarga y contacto
    PropuestasMarca.jsx   Ajustes → Por aprobar: los cambios de marca propuestos sin cliente (en una empresa, todos)
    HoyInicio.jsx         «Tus tareas de hoy» en el inicio (sustituye al panel de tareas rápidas)
    calendario/aprobacionCliente.jsx  «¿Qué aprueba el cliente?» y en qué quedó («El cliente vio la pieza: contarla como
                          aprobada» si aprobó la idea y ya tiene su pieza)
    calendario/AvisoKitPieza.jsx  El aviso del kit en la pestaña Pieza: sin logo, o un producto que nombra sin fotos (lazy)
    calendario/cambiosCliente.jsx  Lo que pidió cambiar el cliente y «Rehacer la imagen con lo que pidió» (pestaña Subir)
    calendario/equipoPublicacion.jsx  Lo lleva, etapa, hilo del equipo, tareas de la
                          publicación e historial
    SubirRapido.jsx       «Subir»: cliente → archivo → la IA escribe → cuándo sale (diálogo)
    GuardarReferencia.jsx «Guardar referencia»: pegar el enlace de un video, la empresa (o ninguna: general) y una nota (lazy);
                          también lo que llega por «Compartir» (/compartir) y cómo dejarlo en la hoja de compartir
    calendario/BankPanel.jsx  El banco de ideas (junto al calendario y en la pestaña Ideas): filtros, empresa, enlace
    calendario/cuandoSale.jsx   «¿Cuándo sale?» del panel: Ahora / Programar / La publico yo
    calendario/BorrarDeRed.jsx  «Borrar de Instagram» (confirma en la línea, sólo admin) / «Borrar en TikTok» (abre la red)
                          en lo ya publicado: panel de la publicación y Producción → Publicadas
    calendario/configYouTube.jsx «Configuración de YouTube» del panel (lazy; sólo con YouTube elegido): título, descripción
                          propia o la misma (y «Armar con la letra y los capítulos»), etiquetas, categoría, privacidad,
                          miniatura (galería o «Crear miniatura»), lista de reproducción, primer comentario, contenido
                          sintético; lo que no se puede (colaboraciones…) dicho. Guarda en `post.youtube`
    calendario/horaSugerida.jsx La hora con mejores resultados, compartida por los dos
    calendario/destinoRedes.jsx «¿Qué sale y dónde?»: formato y cada red con su casilla y
                          lo que sale en ella; la usan el panel y «Subir»
    calendario/ajusteImagen.jsx La imagen que no cabe: difuminado, color, recorte o
                          GENERADA de nuevo con IA en 4:5/9:16 (Nano Banana); la usan el panel y «Subir»
    calendario/copiaDrive.jsx «Guardar en Drive» al programar (casilla del panel y de «Subir»)
    calendario/botonGuardarDrive.jsx  «Guardar en Drive» de cada publicación (pestaña Subir)
    calendario/GuardarMesDrive.jsx    «Guardar el mes en Drive» (lazy)
    ExploradorDrive.jsx   La carpeta de Drive de un cliente: gestionar o escoger
    BancoSelector.jsx     Escoger de Drive (o del banco anterior); forma única
    PestanaContenido.jsx  Marca → Drive (era la pestaña Contenido): Drive + migrar el banco anterior
    Estudio.jsx           Crear → Galería (era la pestaña Estudio; lo manual, plegado en «Avanzado») y el diálogo «Crear con IA»: pedir imágenes o videos,
                          verlos aparecer, galería, carpetas y papelera (lazy)
    EstudioCompositor.jsx Qué crear: tipo, prompt, modelo (ordenar/filtrar), ajustes, imágenes de apoyo
    EstudioVisor.jsx      La pieza grande (imagen o video) con todo lo que se sabe de ella, «Usar como logo»
                          y «Revisar marca»
    VariacionesAnuncio.jsx  «Variaciones para anuncios» del visor: cuántas (3–5), qué cambia cada una y el costo total con el
                          segundo toque (lazy: el chunk del Estudio está en su tope)
    ContenidoCompetencia.jsx  «Su contenido en Instagram» (pestaña Competencia del estudio de mercado): las publicaciones de
                          un competidor, las mejores primero; analizar como referencia o extraer su guion UGC (lazy)
    Inspiracion.jsx       Referencias → Lo mejor (era la pestaña Inspiración) = «Lo mejor» FILTRADO por el cliente (y el ojo del calendario, donde se arrastra
                          a un día): sus cuentas, «Actualizar» y el resumen al cerebro, con las tarjetas de «Lo mejor» (lazy)
    LoMejorTarjetas.jsx   Las tarjetas de «Lo mejor»: vista previa (el video se reproduce), la cifra de verdad, el tipo, «Recrear
                          para [cliente]», guardar en ideas, extraer guion, fórmula, «Crear con Claude», llevar a un día
    RecrearLoMejor.jsx    «Recrear para [cliente]»: UN recreador (también el del estudio de mercado): camino, producto, el costo
                          y el día antes de crear (lazy)
    SeccionZona.jsx       Ajustes → Zona horaria del espacio (0093; sólo el administrador; al guardar, recarga)
    EsencialMarca.jsx     «Lo esencial» de un paso a la vez (agencia: Marca → Identidad; negocio: Mi negocio); .css aparte
    Productos.jsx         «Productos»: el catálogo del estudio de mercado por tarjetas (foto, precio, detalle, público/privado, cuánto hay); .css aparte
    LogoYColores.jsx      «Tu logo y tus colores»: un solo sitio, los colores salen del logo (inicio de una empresa y Marca → Kit)
    EstiloDeFotos.jsx     «Tu estilo» desde su Instagram o de fotos que le gusten (la IA propone; no guarda sola)
    CampanaProducto.jsx   «Campaña de un producto»: escoger el producto, ver las tres piezas, ponerlas y la guía de montaje
    PlanearNegocio.jsx    «Planear mi semana / mi mes» en cuatro pasos (modo negocio)
    EstilosFabrica.jsx    Escoger los estilos de fábrica viéndolos con los colores de la marca
    VistaEstilo.jsx       El dibujo (SVG) de un estilo de fábrica
    calendario/ComoSeHace.jsx  En el panel: el tipo de video de un reel y el estilo de la pieza
    CampoPais.jsx         «¿En qué país está tu negocio?» y su hora (alta, invitación y Ajustes; 0097)
    SeccionFirma.jsx      Ajustes → Tu marca (0094): el nombre y el logo con que una EMPRESA firma aprobar, informes y auditoría;
                          la agencia no la ve (firma como Juancito Ads); sólo el administrador
    SeccionScrapeCreators.jsx  Ajustes → Integraciones: la llave de Scrape Creators, el tope de créditos por semana, lo gastado, lo
                          que espera su lectura (cuentas de TikTok, palabras, anuncios) y el interruptor de las tendencias de TikTok
    RubroPanel.jsx        El RUBRO de un cliente (lazy, en «Lo mejor» del cliente → «Rubro»): el interruptor (nace apagado), sus palabras y
                          hashtags (la IA los propone), cada cuánto, en qué busca, lo gastado y «Buscar ahora»; su hoja, RubroPanel.css
    CuentasReferencia.jsx Las cuentas fijas de un cliente (red, @, tipo, nota): en Resultados y en Inspiración
    BibliotecaSC.jsx      La Biblioteca por Scrape Creators: empresa o palabra, filtros, cada anuncio con analizar, traer,
                          al banco de ideas y transcribir (lazy)
    calendario/referenciasPost.jsx  «Referencias · no se publican» del panel: recrear con la marca, extraer guion, usar como contenido
    EstudioMercado.jsx    El estudio de mercado en Marca → Cerebro (y su competencia, `CompetenciaDeMercado`, en Referencias): catálogo, «Realizar estudio de mercado» por
                          pasos con revisión, y las referencias de la competencia (lazy)
    EstudioLote.jsx       «Producir en lote»: qué (anuncios, por tipo o el mes; post, historia, carrusel o reel), ideas por
                          tandas («Sólo las ideas al calendario») y crear; cada pieza «Llevar al calendario» (lazy)
    EstudioMuchas.jsx     La tarjeta «Muchas de una vez» de «Avanzado» (el lote y «Recrear con mi marca»), aparte: el chunk del
                          Estudio está en su tope (lazy)
    EstudioRecrear.jsx    «Recrear un anuncio»: el anuncio (subir, galería o Drive), el análisis y la versión editable (lazy)
    EstudioKit.jsx        El kit de marca (Marca → Kit y voz; la voz va en su tarjeta, VozDeMarca): prepararlo con IA desde el cerebro, revisarlo, guardarlo (también las reglas que no se
                          rompen y quién pone el logo)
    VisorGrupo.jsx        Un carrusel o un reel de la galería con sus piezas en orden, «Descargar» en ZIP, «Usar el carrusel
                          en la publicación» y «Mandar el carrusel a la papelera» (lazy)
    VisorProyecto.jsx     Un PROYECTO de la galería: sus videos (cada uno con sus versiones y su portada), sus reels y
                          carruseles y sus imágenes; la final con estrella; sacar un reel o quitar el proyecto (lazy)
    FuenteDeMarca.jsx     La fuente de la marca en el kit: subir el archivo, dibujar la muestra, guardar las dos
    GaleriaSelector.jsx   «De la galería» del panel de una publicación: imágenes sueltas o un carrusel entero, en orden (lazy)
                          y, con `una`, UNA imagen: la portada de un reel («Portada del video» → «De la galería»)
    SelectorModelo.jsx    «Con qué modelo (sólo esta vez)»: visor, post; marca los que no hacen la proporción; y el filtro
                          «Modelo» de la galería (`FiltroDeModelo`)
    IdeasDeFormato.jsx    «Dame ideas» en el paso 1 del carrusel y del reel IA
    FlujoVideoProducto.jsx  «Video del producto»: producto, guion, los dos fotogramas y el video (lazy; dentro de FlujoReel)
    ProbarVoz.jsx         «Probar una voz»: voz (las nativas en español primero), modelo y texto propio, el costo antes de
                          pagar, la nota (¿tiempos por palabra?), el audio, «Escuchar gratis» y «Fijar como voz de la marca»
                          (lazy; dentro de VideoAnimado)
    BibliotecaVoces.jsx   «Buscar voces en español»: la biblioteca de ElevenLabs (gratis), escuchar y «Añadir a mis voces»
    MusicaDeMarca.jsx     La música de la marca en el kit (Marca → Kit y voz): cómo suena, lo que nunca suena y las que gustaron (lazy)
    EstiloVideoMarca.jsx  «Estilo de los videos de la marca» en el kit (Marca → Kit y voz): el texto obligatorio y hasta 6 imágenes
                          de la galería de referencia (lazy)
    EstilosVideoGuardados.jsx  Los estilos de video guardados del cliente en Marca → Kit y voz: lo que hace cada uno, nombre, uso y quitar (lazy)
    IdentidadVideo.jsx    La IDENTIDAD DE VIDEO del cliente en Marca → Kit y voz: estilo de la marca, músicas, efectos por momento (con
                          «escuchar») y subtítulos (con la muestra del Container); se guarda con un botón (lazy, con su .css)
    SelectorEstiloVideo.jsx  «Estilo del video» al crear uno (con canción o con voz en off): el primero que sirva, o ninguno
    GuardarEstiloVideo.jsx  «Estilo del video» de un video abierto: «Guardar como estilo» y «Aplicar un estilo guardado» (lazy)
    CancionesInstagram.jsx  Las canciones de Instagram que le van a un cliente (Marca → Kit y voz, junto a la música de la marca; lazy)
    VideoAnimado.jsx      «Animado con código»: los videos animados del cliente, el guion (errores con su sitio), la vista
                          previa en el lienzo y «Aprobar el guion» (lazy; dentro de FlujoReel)
    CrearVideoAnimado.jsx «Video nuevo»: idea o publicación, duración, formato y la estructura de guion → la IA escribe el guion (lazy)
    SelectorEstructura.jsx  «Estructura del guion» al escribir una voz en off (Video nuevo, el reel por planos): la IA escoge o una
                          de las de la agencia; «Ver las estructuras» (en el reel, lazy: el Estudio precarga el reel)
    GuardarEstructura.jsx «Guardar como estructura» de una voz en off (video animado o reel): la IA la abstrae y se abre en el
                          editor de las estructuras con «Voz en off» marcado (lazy)
    EditorEscenas.jsx     «Editar los textos»: lo que se dice, lo que se lee, tipo, pausa, orden de las escenas (lazy)
    LocucionVideo.jsx     «La voz» del video en su pantalla: ver el costo y generarla (lazy)
    FondosVideo.jsx       «Imágenes de fondo» del video en su pantalla: los fondos por crear, ver el costo y crearlos con el director (lazy)
    CrearConCancion.jsx   «Con tu canción» de «Video nuevo»: la canción (escoger o subir), la letra, sincronizar con su costo, cada
                          línea con su tiempo, el ajuste fino y «Prueba de sincronía» o «Diseñar las escenas con IA» (lazy)
    CancionVideo.jsx      «La canción» en el sitio de «La voz» de un video con canción: la sincronía, el ajuste fino y «Volver a
                          sincronizar» (lazy)
    RenderVideo.jsx       «Renderizar a mp4»: pedirlo, esperarlo (relee cada 4 s), verlo, descargarlo y a qué publicación va
    VideoSonido.jsx       «Sonido» (efectos —los de la aplicación o uno de la biblioteca para cada sitio— y música de la
                          biblioteca del cliente o de la agencia, con su volumen) e «Historial de versiones» del video
                          animado (lazy: el chunk de VideoAnimado está en su tope)
    GenerarMusica.jsx     «Generar la música con IA (Suno)»: en «Sonido» (con el director musical) y en la biblioteca del cliente
                          (sin video); si en la biblioteca ya hay una que encaja, la ofrece antes de pagar
    BibliotecaSonido.jsx  La biblioteca de sonido en pantalla: Marca → «Música y efectos» de un cliente y, sin cliente, la de la
                          agencia en Ajustes → Cómo trabajamos (dos listas, subir, etiquetas, BPM, la estrella, quitar, «Usar de
                          la agencia», «Pasar a la agencia», «Generar con Suno») (lazy)
    ReferenciasGaleria.jsx  Ejemplos de la galería al corregir (y referencias del reel), cada uno con qué se toma
    GuardarRegla.jsx      «Guardar como regla» junto a cada corrección
    Recetas.jsx           Las recetas de la agencia: «Crear aquí» (el director, pestaña Diseño), «Crear con Claude» y el editor (lazy)
    calendario/RevisionMes.jsx  «Revisar el mes» antes de enviarlo: reglas, IA opcional e imágenes contra el kit (lazy)
    calendario/VistaMes.jsx  «Ver el mes como se verá»: Perfil (la cuadrícula 3:4), Feed (una a una, con vistaRed.jsx) y Detalles, y
                          «Programar todo lo listo» (lazy, con VistaMes.css)
    calendario/vistaRed.css  Los estilos de la vista previa de cada red (salieron de publicar.css: la usan el panel, «Subir» y VistaMes)
    calendario/CarruselIA.jsx   «Crear carrusel con IA»: el guion en láminas, el texto por IA o por plantilla, rehacer una (lazy)
    calendario/ProducirMes.jsx  «Diseñar las aprobadas» (paso del asistente del mes; `ponerSolas`): las piezas que faltan en lote, con
                          costo y confirmación (lazy)
    calendario/AsistenteMes.jsx  El botón «Producir el mes»: el ASISTENTE DEL MES (estrategia → plan → ideas → diseñar → revisar y
                          enviar), guardado en el calendario (lazy)
    calendario/envolturaMes.jsx  Las pantallas del mes sueltas (diálogo) o INCRUSTADAS como un paso del asistente
    calendario/RevisarIdeas.jsx  «Revisar las ideas»: la aprobación INTERNA en tarjetas (aprobar, otra con nota, quitar) (lazy)
    calendario/crearConIA.jsx  El Estudio en un diálogo dentro del panel de una publicación y de «Subir»
                          (el hook que lo abre, en hooks/useCrearConIA.jsx)
    DisenoDirector.jsx    «¿Qué quieres crear?» de Crear (era la pestaña Diseño): el asistente incrustado como director creativo, con atajos (lazy)
    PlanDePiezas.jsx      El plan de una tanda del director: las fichas, el costo, «Crear» y cada pieza según sale
    PonerEnPublicacion.jsx  «Poner en una publicación…» del visor, del carrusel y de la galería con varias escogidas (lazy)
                          y «Como portada del video» cuando va UNA imagen a un reel con su video
    GuardarPlantilla.jsx  «Guardar como plantilla» del visor: la IA lee su sistema de diseño y la pieza pasa al kit (lazy)
    calendario/OpcionesCrearAqui.jsx  Tipo, estilo, modelo y plantilla de «Crear la imagen aquí» (lazy)
    Cerebro.jsx           Marca → Cerebro (era la pestaña Cerebro): las notas de un cliente, ficha desactualizada, datos que no cuadran, añadir
                          (qué es), actualizar desde GitHub, filtros, buscar, subir
    LenguajeCliente.jsx   «Lenguaje del cliente» de Marca → Cerebro → Más: pegar reseñas propias o de 1 estrella de la
                          competencia y las marcas a ocultar; la propuesta se abre en el editor de notas (lazy)
    NotaLegible.jsx       Una nota del cerebro formateada para leer (títulos, listas, tablas, [[enlaces]])
    ConversacionesChat.jsx  La lista de conversaciones del asistente: abrir, nueva, renombrar, borrar (segundo toque)
    GuardarEnCerebro.jsx  «¿Lo guardo en el cerebro?»: lo que propone el asistente, corregible, a la espera de un sí
    CerebroAprendizaje.jsx  «Lo que aprende»: señales, aprender del historial y de los resultados,
                          y las reglas que la IA propone para que una persona las acepte
    CerebroGrafo.jsx      «Mapa 3D» de la pestaña: explorar, elegir una nota, ver sus vecinas (lazy)
    InterruptorBandeja.jsx  El interruptor de la bandeja de un cliente: en la ficha y en la Bandeja
    ContadorBandeja.jsx   El número de pendientes sobre «Bandeja» en la navegación
    cerebro3d/escena.js   El lienzo del mapa: dibuja, gira, elige; sin librerías (canvas 2D)
    HojaCrear.jsx         «＋ Crear»: la hoja de la barra de abajo del teléfono, con todo lo que empieza una pieza
    NavPrincipal.jsx / MenuCuenta.jsx / BarraInferior.jsx / Buscador.jsx
                          Armazón: secciones, cuenta, barra del móvil, Ctrl+K
    ClientModal.jsx       Alta y edición de cliente (5 pestañas)
    EstrategiaMes.jsx     El paso «Estrategia» de «Planificar mes», la etapa de cada semana y el balance (también en «Revisar el mes»)
    PlanWizard.jsx        «Planificar mes»: 6 pasos que escriben en el mes elegido (lo AÑADEN
                          si ya tenía publicaciones)
    calendario/navegadorMes.jsx ‹ Octubre 2026 › Hoy: recorrer el calendario siempre activo
    calendario/GuionUgc.jsx  El guion de un UGC en el panel: columnas, duración, ganchos, copiar, «Extraer guion de un video»
    calendario/ExtraerUgc.jsx  «Extraer guion y adaptar»: el video (de la publicación, la galería o subido), producto,
                          duración; el original transcrito y el adaptado → la publicación o el banco; «Guardar como estructura» (lazy)
    calendario/FormulasUgc.jsx  «Estructuras de guion de la agencia» (antes fórmulas UGC): la lista con su filtro UGC / Voz en off,
                          corregir, quitar, escribir una escogiendo para qué sirve (lazy)
    calendario/GuionesParaGrabar.jsx  «Guiones para grabar»: los UGC del mes sin video, escoger y ordenar, copiar o compartir
                          todo en un mensaje; pasan a «En producción» (lazy)
    calendario/tipoContenido.jsx  «Tipo de contenido» del panel: tipo, producto, nivel, perfil y deseo
    calendario/AgendaMovil.jsx  El mes en el teléfono: la semana en una fila y las publicaciones del día con «lo que sigue» (lazy)
    calendario/campanaMes.jsx   La tarjeta de la campaña: nombre del mes, semanas, ofertas, fechas
    calendario/repeticionesMes.jsx  Lo que se repite este mes (añadir, ahora no, no repetir más) y «Se repite» del panel
    calendario/ExportarContenido.jsx  «Exportar ideas y descripciones» (lazy: con su estado, fuera de la carga inicial)
    calendario/PortadaClic.jsx  «Portada que da clic» dentro de «Portada del video»: concepto, titular, formato, la vista a 120 px (lazy)
    calendario/ConMusica.jsx  «Publicar con música» en la pestaña Pieza: la foto → un reel con música (pista con «Escuchar», duración,
                          movimiento) y «Volver a la foto»; el carrusel → a mano con la música de Instagram y su canción (lazy)
    VideoListo.jsx        «¿Está listo este video?»: en la pestaña Subir y en el visor del Estudio (lazy)
    SelectorMotorVideo.jsx  «Con qué motor» en la caja del costo (Mejorar mi video, Nuevos ganchos): los que pueden, con su precio
    MejorarVideo.jsx      «Mejorar mi video» (color con muestras, escalar, look, cambiar algo, varios ángulos, alargar): el costo
                          antes, el sí, cómo va y «Poner en la publicación»; en la pestaña Pieza y en el visor (lazy, con su CSS)
    NuevosGanchos.jsx     «Nuevos ganchos»: versiones de la entrada (con el momento fuerte, gratis) o entrada y cierre nuevos con
                          IA, los textos escritos con IA; en la pestaña Pieza y en el visor del Estudio (lazy)
    CrearConPlantilla.jsx «Plantillas de moda» del video animado: escoger, escribir y las fotos de la galería (lazy)
    DesgloseVideo.jsx     «Desglosar toma por toma» en el visor de un video del Estudio: el costo, la cuenta, el mapa de
                          secuencia plegado, «Copiar el desglose» y «Desglosar otra vez» (lazy)
    calendario/avisoTemporada.jsx  «Se acerca …»: la fecha comercial del cliente en tres semanas y cómo reutilizar una pieza
    calendario/PlanSemanal.jsx  «Plan semanal de <empresa>»: el editor ÚNICO (`EditorSemana`: formato, tipo, hora y nota de cada día,
                          partir de un plan de la agencia); el diálogo de la barra, el asistente del mes y la ficha lo usan (lazy)
    calendario/fechasEspeciales.jsx  Escoger las fechas de un cliente (importante, ocultar, propias, IA)
    CalendarView.jsx      Vista de lista y de rejilla, filtros, generación, envío
    anuncios/AsistenteCampana.jsx  El editor de Anuncios → Crear, en tres columnas: los pasos, el paso (objetivo, públicos, anuncios
                          con la pieza de cinco sitios, revisar) y la vista previa con «¿Cómo lo guardo?» (borrador / en
                          pausa / lanzar, éste con DialogoActivar ANTES de crear nada) (lazy)
    anuncios/PublicosMeta.jsx   «Públicos» en Anuncios → Crear: los de la cuenta con su tamaño, y crear uno (lazy)
    anuncios/EnCampana.jsx      Campaña nueva o conjuntos dentro de una que ya existe
    anuncios/SaludoWhatsApp.jsx  El saludo del chat y el mensaje ya escrito, de la campaña o de un anuncio
    anuncios/NumeroWhatsApp.jsx  El número de WhatsApp de la campaña: escogerlo o escribirlo
    anuncios/FormularioMeta.jsx  Escoger o crear el formulario de Meta, con el permiso que falte
    anuncios/PuntosDelMapa.jsx  «Gente cerca de un punto»: la dirección de la página o un enlace de Google Maps, y los km
    anuncios/LoteACampana.jsx   «Con varias piezas»: escoger hasta 12 y armar el borrador
    anuncios/CrearAnuncios.jsx  Anuncios → Crear del cliente: los borradores (0086), «Nueva campaña» y los mejores anuncios con
                          «Recrear» (al lote de anuncios del Estudio) (lazy)
    anuncios/CuadroPersonas.jsx  «¿A quién no le estás hablando?» en Anuncios → Crear: el cuadro persona × mensaje (tabla; en
                          teléfono, lista por persona), las frases reales de cada persona, asignar a mano o aceptar lo que
                          propone la IA (también «para todos», con su fila), si cada casilla rinde, cuánto pesa cada
                          persona y si está desatendida (lo descartado, plegado), las cuentas, cómo repartir la próxima
                          tanda y los huecos con «Crear estos anuncios» (al lote del Estudio) (lazy, con su CSS)
    anuncios/ResumenAnuncios.jsx  «Anuncios» de la agencia (/anuncios): cada cliente con su número mágico, el gasto de 7 días y lo
                          grave del repaso diario (sólo D1, `resumenDeLaAgencia`), lo peor arriba, y el enlace a su pestaña (lazy)
    anuncios/SelectorCuenta.jsx  En qué cuenta publicitaria se trabaja (sólo se ve con varias)
    anuncios/DialogoActivar.jsx    Activar: el presupuesto y las fechas, y escribir ACTIVAR
    anuncios/Estratega.jsx         El estratega: para un cliente o alguien de fuera, el plan, ajustarlo, guardarlo y llevarlo
                          a «Nueva campaña» (lazy)
    SeccionManualCampanas.jsx      Ajustes → Manuales de la agencia (campañas, criterio de video, diseño y, plegado y lazy, el del editor)
    anuncios/Diagnostico.jsx       El diagnóstico: lo que dicen las reglas, «Apagar» y «Subir a…» (con confirmación) (lazy)
    anuncios/InformesAnuncios.jsx  «Informe» en Anuncios: generar, automático el día 1, el costo sí o no, compartir (lazy)
    anuncios/InformeAnunciosVista.jsx  El informe de anuncios como documento (lo usan el diálogo y la página pública)
    SemaforoMaletas.jsx   Las 7 maletas en pantalla: por producto en el estudio de mercado y el resumen en Marca → Cerebro, con
                          «Pedírselo al cliente» (una tarea del cliente con el mensaje listo)
    negocio/NumerosNegocio.jsx  Marca → «Números del negocio»: la ficha, «Proponer lo que falta con IA», el número mágico, cuánto
                          invertir, el equilibrio con su tabla, simular y las ventas de la semana (lazy)
    negocio/VentasSemana.jsx  Las ventas de la semana dentro de Números del negocio: 8 semanas con la pauta y las conversaciones,
                          escribir o corregir, copiar el enlace y el mensaje de los lunes, la tasa medida (`onTasaMedida`) y el ROAS real
    negocio/KitWhatsApp.jsx  Marca → «WhatsApp»: el kit (proponer con IA, editar, guardar, copiar cada bloque y todo), con lo
                          propuesto y no guardado recordado en el navegador (lazy)
    negocio/VozDelCliente.jsx  «La voz de tus clientes» dentro de Marca → WhatsApp: el enlace, el mensaje para el cliente, las
                          respuestas y «Llevar al estudio» con casillas
    negocio/FormularioOnboarding.jsx  Marca → «Formulario»: «Enviar formulario» (copia el mensaje con el enlace), el estado, el
                          avance de los 7 elementos, las respuestas por sección y «Marcar como revisado» (lazy, con su .css)
    ChipsAnalisis.jsx     Las preguntas del curso sobre un anuncio de la competencia en chips (problema, nivel, tipo de arte,
                          sesgo, oferta, llamado): en las referencias del estudio de mercado y en la Biblioteca
    calendario/pautaPublicacion.jsx  «Se va a pautar» (pestaña Idea): etapa, nivel, cómo se monta y los textos del anuncio con «Copiar»
    VersionAnuncio.jsx    «Versión para anuncio» de una ya publicada (Producción → Publicadas y Resultados): el texto de pauta y los
                          textos aparte, para copiar (lazy)
    cliente/ResultadosCliente.jsx  Resultados de un cliente: Redes (pages/Resultados) y Anuncios (la revisión 3Q), sub-secciones
    anuncios/Revision3Q.jsx  La revisión 3Q en pantalla (Resultados → Anuncios y el diálogo de Anuncios → Campañas) (lazy)
    anuncios/ArbolCampanas.jsx  Anuncios → Campañas del cliente: el árbol campaña › conjunto › anuncio del Ads Manager con el 3Q
                          de cada fila, el interruptor (pausar al momento; encender confirma lo que gasta), ventana y canal (lazy)
    anuncios/RecorridoAnuncios.jsx  Anuncios → «Paso a paso» del cliente: los cinco pasos con lo que falta y un botón a la
                          pestaña que toca (sólo lo guardado: no pregunta a Meta)
    anuncios/SimuladorDelPlan.jsx  El simulador dentro del plan de campañas: qué daría el presupuesto del plan y si llega a la meta
    anuncios/PlanParaCrecer.jsx  La tarjeta «Plan para crecer» de Anuncios → Campañas: las fechas de cada subida, el techo, los
                          frenos, «Volver a…» y «Dejar las fechas como tareas»; cada cambio se enseña y se confirma (lazy)
    anuncios/CompararAnuncios.jsx  La otra vista de Anuncios → Campañas: los anuncios encendidos en una tabla plana (tarjetas en el
                          teléfono) con su costo, dónde pierde y qué hacer; filtros por formato y etapa; abre el mismo panel 3Q (lazy)
    anuncios/DialogoColumnas.jsx  «Columnas» de Anuncios → Campañas: los conjuntos (de la casa y guardados), las casillas por
                          grupo, el orden y las métricas propias con su fórmula y «Así daría en…» (lazy)
    anuncios/PanelTresQ.jsx  El panel lateral de una fila del árbol: veredicto, Q1 (30/14/7), Q2 (mide / mejorar), el recorrido
                          de la web y Q3 con los pasos de su consejo (lazy)
    anuncios/PasosConsejo.jsx  Los pasos de un consejo, pintados (botón a la aplicación, enlace a Meta, «Revisar la página» o
                          cuándo volver a mirar) y «Antes de cambiar el anuncio»: el panel 3Q y la revisión
    anuncios/RecorridoWeb.jsx  El recorrido de la web en pantalla: cada paso con cuántos y qué parte pasa, y dónde se pierde más
    anuncios/RevisarDestino.jsx  El diálogo «Revisar la página / el WhatsApp»: la lista corta de arreglos del destino (lazy)
    anuncios/AvisoDesajuste.jsx  «Las campañas y la ficha no dicen lo mismo»: el aviso de arriba de la revisión y de Campañas, con
                          su botón a Marca → Números del negocio (lib/desajusteFicha.js; no cambia nada)
    anuncios/OrigenRoas.jsx  La etiqueta corta al lado de un ROAS: de Meta, ajustado o estimado (lib/origenRoas.js)
    anuncios/DialogoPausar.jsx  «Es el único anuncio encendido de este conjunto»: la única pausa que pregunta antes (lazy)
    anuncios/PanelTresQ.jsx  El panel lateral de una fila del árbol: veredicto, Q1 (30/14/7), Q2 (mide / mejorar), Q3 (lazy)
    anuncios/AgregarAnuncio.jsx  El diálogo de «Agregar un anuncio» (conjunto) y «Reemplazar por uno nuevo» (anuncio) del
                          panel de una fila: la pieza y el texto, la revisión en luces, el resumen del servidor y crear en
                          pausa (lazy, en un portal; + AgregarAnuncio.css)
    anuncios/EditorAnuncio.jsx  Las piezas de UN anuncio que comparten el editor de campañas y AgregarAnuncio: `Selector`,
                          `EditorAnuncio` (con `plegado`), `ListaDeRevision` y `VistaPrevia`
    cliente/AnunciosCliente.jsx  La pestaña Anuncios del cliente: Campañas (el árbol), Crear (con cuántos borradores), Números y
                          plan, Informes (lazy)
    anuncios/ManualCiclo.jsx  El reparto por etapa y los anuncios por conjunto en Ajustes → Manual de campañas
    anuncios/AnunciosDelPlan.jsx  Los anuncios de cada campaña del plan de campañas: la publicación sugerida o escogida («Cambiar»), cómo
                          se monta en el Ads Manager y sus textos (a mano o «Escribir los textos» con la IA)
    anuncios/ParaPautar.jsx  «Para pautar» en Resultados → Anuncios: lo que rindió, su texto como anuncio, «Marcar Va a pauta» y
                          lo que se aprende de sus anuncios (lazy, dentro de la revisión 3Q)
    calendario/enPautaPublicacion.jsx  «En pauta · Presentación · 0,80 US$ por conversación» en la pestaña Idea (sólo D1)
  pages/
    Login.jsx             Acceso
    Equipo.jsx            Quién entra en el espacio; invitar y sacar; papeles y «Puede lanzar anuncios» (0086)
    Registro.jsx          /registro (crear la cuenta uno mismo) y /olvide (otra contraseña por correo), sin sesión (0098)
    Invitacion.jsx        Lo que ve quien abre un enlace de invitación
    Plataforma.jsx        /plataforma: todas las empresas, sólo para quien lleva la plataforma (`yo.plataforma`); dar altas,
    Plataforma.css        Los estilos de /plataforma (también los usan Registro y «Tu plan y ayuda»): fuera de la carga inicial
                          el detalle de sólo lectura (queda en el registro), los créditos, «Redes» (lo que va a cada empresa
                          por el portafolio de la agencia), las altas y el registro. «Mi agencia» vuelve al panel
    Aprobar.jsx           Página pública que ve el cliente final
    aprobar/              Las piezas de esa página: comun.js (fetch, medios, fechas, estados), Piezas.jsx (etiqueta del
                          tipo, miniatura, medios: el video sólo se pide al tocarlo), Tarjeta.jsx (una publicación del feed),
                          Historias.jsx (por día, en vertical) y, lazy, Visor.jsx (una pieza a pantalla completa),
                          MesCliente.jsx (calendario y perfil), Referencias.jsx, PedirCambio.jsx, PedirNombre.jsx
    Tareas.jsx            «Mi día»: la semana (por defecto), la lista Atrasadas/Hoy/Próximas y la vista por empresa (`?empresa=`)
    Resultados.jsx        La pestaña Resultados de un cliente y /resultados (la agencia)
    Programacion.jsx      /produccion («Producción», era /programacion) como Business Suite: Por producir · Publicadas (con cifras) · Programadas · No publicadas, filtros
    Bandeja.jsx           /bandeja: comentarios y mensajes de Facebook e Instagram (lazy)
    Auditorias.jsx        /auditorias: auditar el perfil de un cliente o de un prospecto
    Biblioteca.jsx        /biblioteca (Anuncios → Biblioteca): buscar en la Biblioteca de anuncios de Meta, filtros
                          guardados (la competencia de un cliente), exportar CSV (lazy)
    AuditoriaPublica.jsx  Lo que abre el cliente o el prospecto con el enlace (sin sesión)
    ConectarClaude.jsx    /conectar-claude: el permiso que pide Claude (OAuth)
    PublicarAMano.jsx     /a-mano/…: publicar desde el teléfono (música, stickers…)
    Informe.jsx           Lo que ve el cliente al abrir su informe mensual (sin sesión)
    InformeAnuncios.jsx   Lo que ve el cliente al abrir su informe de anuncios (sin sesión)
    VentasCliente.jsx     Lo que abre el cliente con su enlace de ventas (sin sesión)
    VozCliente.jsx        Lo que abren los clientes del cliente con el enlace de la encuesta (sin sesión)
    FormularioCliente.jsx /formulario?t=…: la ficha de la marca que llena el cliente nuevo desde el celular (sin sesión), que
                          se guarda sola por campo (y espera en el navegador sin conexión) y se envía «por revisar» (con su .css)
    AccionesClaude.jsx    /claude: la galería de lo que se le pide a Claude con un toque (lazy)
    Ajustes.jsx           IA, presupuesto y consumo, integraciones, tareas, copia
    LoMejor.jsx           /lo-mejor: «Lo mejor del momento» de todos los clientes (Esta semana · Este mes · Nuevo, filtros) (lazy)
    Campanas.jsx          /campanas («Anuncios»): cuenta publicitaria, cifras, campañas, crear (lazy)
    Anuncios.jsx          «Anuncios»: Campañas, Plan de campañas y Biblioteca de anuncios como pestañas, cada una con su dirección (lazy)
    PlanCampanas.jsx      /plan-campanas (Anuncios → Plan de campañas): el ciclo con sus avisos, «Producir los anuncios que
                          faltan», la temporada, la guía de montaje con casillas, el Excel y el texto (lazy)
worker/
  index.js                Enrutado, sesión y cabeceras de /api/*
  hub.js                  Durable Object: un espacio, sus sockets y su presencia; y la ALARMA que lleva el Estudio sin pantalla
  lib/
    acceso.js             La capa que sustituye a las políticas RLS
    sesion.js             PBKDF2, cookie __Host-, espacio de trabajo e invitaciones
    almacen.js            Lo que ocupa cada empresa en R2: su cuota, el recuento y con qué tipo se guarda un archivo (0096)
    suscripciones.js      VENDER (0098), el quinto módulo con D1: el catálogo de planes, los pagos, los límites, los avisos de cobro
                          del cron, el registro abierto y la contraseña por correo
    correo.js             Mandar un correo por Resend o Brevo (sin probar con llave real)
    marcaPublica.js       La vista previa de /aprobar, /informe… con la marca de la empresa (HTMLRewriter); la agencia, tal cual
    catalogoEstilos.js    Los estilos del espacio (`fabricaDe`) y el reparto: mejoras y retiradas en las marcas de las empresas
    herramientasCatalogo.js  Las 5 herramientas MCP del catálogo (sólo quien lleva la plataforma): publicar_estilo, plantilla_de_plan…
    plataforma.js         La PLATAFORMA: el cuarto módulo con D1 (cruza espacios a propósito, sólo para leer): la lista y el
                          detalle de los espacios, las altas (el enlace con el que un emprendedor abre su cuenta y su
                          espacio), los créditos de IA de cada empresa (fijar y recargar), las redes por el portafolio
                          (`portafolio`, `asignarPortafolio`: copias en la empresa con SU capa; `conexionEfectiva`: el token de
                          la agencia para una conexión delegada), las funciones de cada empresa (`fijarFunciones`, 0092),
                          el método que HEREDA cada empresa (`sincronizarMetodo`, 0093: lo nuevo y lo mejorado, sin pisar lo
                          suyo; al alta, sola con `alDiaDelMetodo` y con el botón), el nombre de
                          la empresa para su Claude (`empresaDelEspacio`), `envDeGithub` (el token de GitHub, sólo la agencia)
                          y el registro de lo que se mira
    vivo.js               Difundir un cambio al espacio; la firma de quién lo hizo
    publico.js            El enlace de aprobación, sin sesión; la firma de la empresa en las páginas públicas (`firmaPublica`,
                          0094: nada para la agencia) y qué logo de firma se sirve sin sesión (`firmaLogoPermitido`)
    meses.js              Calendario siempre activo: obtener o crear el mes; mover una
                          publicación a otro mes (todo o nada, con las siete tablas)
    respuesta.js          Cabeceras y errores de la API
    flujoAnthropic.js     El SSE de Anthropic, reconstruido en mensaje (puro)
    anthropic.js          La llamada a Anthropic: streaming, reintento, rechazo con motivo
    marca/logo.js         EL logo de una marca: de una vez a la ficha (copia en R2), al kit y a la firma; los `data:` de antes
    planear.js            Poner el plan semanal en un rango de días: lo comparten /api/planear y preparar_mes
    clienteFila.js        La fila de un cliente al salir del Worker y las columnas de su plan semanal
    pais.js               Los datos de cada país (fechas, moneda, impuesto, español) y `adaptarPeticion`/`adaptarTexto`: lo que
                          se le dice a la IA y al Claude de una empresa, sin Panamá ni Juancito Ads (0097)
    configIA.js           Modelo y razonamiento del espacio, Opus de la cuenta, costo,
                          presupuesto (`prepararIA`, `bloqueoPorPresupuesto`; con el tope de la plataforma, `situacionPresupuesto`)
    google.js             OAuth de Drive, refresh token cifrado, llamadas a Drive,
                          «¿está dentro de la carpeta del cliente?»
    firmas.js             Cifrar y firmar con el secreto de una integración (HKDF)
    meta.js               OAuth de Meta, cliente de la Graph API, cuentas, medios firmados
    publicador.js         La cola: programar, procesar (Instagram/Facebook/TikTok/YouTube), reintentos
    borrarDeRed.js        Borrar de Instagram lo ya publicado (DELETE /<id>, `instagram_manage_contents`) y dejar la fila cancelada
    redesServidor.js      Preparar una publicación para sus redes en el Container al aprobarla (JPEG y copias), y guardarla
    historiasAuto.js      Historias automáticas: ajustes, lo que falta preparar, guardar la pieza y el paso del cron
                          que pone en la cola la del día
    avisosAMano.js        El aviso a la hora de lo que se publica A MANO (10 min antes y a la hora): las filas de `avisos_a_mano`
                          al guardar un calendario y el paso del cron (UNA consulta sin nada que avisar)
    postpeer.js           TikTok por PostPeer: perfiles y cuentas, creator-info, el cuerpo de /posts, leer su
                          estado y la firma del webhook
    youtube.js            OAuth de Google por cliente (YouTube), subida reanudable por trozos,
                          portada, cifras del canal (Data API + Analytics)
    metricas.js           La foto diaria de métricas de cada cuenta y de la competencia
    informes.js           Cifras del mes (congeladas) + análisis de la IA; el del día 1
    informeAnuncios.js    El informe de anuncios: leer el mes de Meta, incrustar las imágenes, generar, el del día 1
    auditorias.js         Leer un perfil (cuenta propia o business_discovery) y auditarlo
    herramientasFicha.js  MCP: corregir la ficha, el kit, una plantilla de diseño, el catálogo y el borrador del estudio, y
                          recuperar_version (sin `confirmado`, «antes → después»; con él, propuesto)
    versionesMarca.js     Lo que había antes de cada cambio de marca hecho por MCP (0109): guardarlo y ponerlo de vuelta
    herramientasAuditorias.js  MCP: ver_auditorias (sólo lee) y auditar_perfil (una nueva, con confirmado: gasta créditos)
    dudasAnuncios.js      Qué duda del cliente responde cada anuncio: su ángulo (el cuadro o el plan) frente al estudio (sólo D1)
    biblioteca.js         Una búsqueda en /ads_archive (una llamada, con topes) y sus errores
    scrapeCreators.js     Scrape Creators: la llamada con la llave, un reintento, la caché en D1 y traer un anuncio a la galería;
                          el TOPE semanal de créditos (lo comparten anuncios y TikTok) y TikTok: leer una cuenta, buscar una
                          palabra y traer un video a la galería (sólo de sus dominios, sin la llave, sin pagar dos veces)
    tendencias.js         Las tendencias de TikTok de cada cliente: sus palabras, leer una (los videos con más vistas) y guardarlas
    rubro.js              «Lo mejor» por RUBRO (0103): los ajustes de un cliente, proponer palabras con IA, probar los hashtags de
                          Meta, UNA vuelta (TikTok y anuncios por Scrape Creators, Instagram por hashtags de Meta o por SC), lo que
                          aprende («No me sirve», lo recreado) y la tarea del cron `rubro` (un cliente por vuelta, dentro del tope)
    negocio.js            Los números del negocio: leer y guardar (`anuncios_clientes.negocio`), lo de Meta en 30 días (una
                          llamada), la IA que propone sin guardar, y la ruta (la despacha rutas/anuncios.js)
    ventas.js             El enlace de ventas: el testigo (una vez), guardar una semana, la pauta y las conversaciones de
                          Meta por semana (una llamada) y lo que ven la agencia y el cliente
    revision3q.js         La revisión 3Q: leer la cuenta por nivel (12 llamadas), la revisión de un cliente, las etapas, Mi día,
                          lo grave del cron y lo que ve sólo la agencia en el informe de anuncios
    planCampanas.js       El plan de un cliente y un mes (lo que lee de la base, también lo aprendido de sus anuncios), el progreso
                          de la guía (planes_campana con tipo «ciclo») y plan_de_campanas para el asistente y Claude
    recorridoAnuncios.js  GET /api/anuncios/clientes/:c/recorrido: los cinco pasos de sus anuncios, sólo de D1
    revisionPrevia.js     POST /api/anuncios/clientes/:c/revision-previa: los hechos de la revisión antes de publicar (lo
                          guardado en D1 y, si se puede, la cuenta, el WhatsApp de la página, el píxel y abrir el enlace);
                          sólo lee
    anuncioEnConjunto.js  POST /api/anuncios/clientes/:c/conjuntos/:id/anuncios (y …/revisar, que sólo lee): el conjunto
                          tiene que ser de la cuenta del cliente; lo rojo, 422; sin `confirmado`, 409 con el resumen; crea
                          el creativo y el anuncio en pausa, enciende sólo quien puede lanzar y pausa el viejo sólo
                          cuando el nuevo existe (sin probar contra Meta real)
    enPauta.js            La lista de anuncios con su creativo (escalera #100), ponerlo al día desde la revisión y el cron,
                          GET …/en-pauta, GET|POST …/para-pautar y `preferenciasDelCliente` (lote, director y plan)
    cuadroPersonas.js     GET|PUT /api/anuncios/clientes/<c>/cuadro (sólo D1; escribe sólo `anuncios_clientes.cuadro`, 0104) y
                          POST …/cuadro/proponer (la IA propone a quién le habla cada anuncio sin asignar; no guarda)
    whatsapp.js           El kit de WhatsApp (leer, guardar con `actualizar`, la IA que propone) y la voz del cliente (el testigo
                          una vez, las respuestas, la encuesta pública, «Llevar al estudio» y aceptar en el borrador)
    esencial.js           Guarda `clients.esencial` (0102) y pone al día su pauta del cerebro «Lo esencial de la marca»
    formulario.js         El formulario de onboarding: el testigo (una vez), lo que ve la agencia, «revisado», la página pública
                          (guardar por campo con el updated_at como condición, enviar, avisar) y el texto de ver_formulario
    anuncios.js           Meta Ads: cuentas publicitarias, campañas e /insights, subir el medio
                          (/adimages, /advideos por file_url), crear en pausa, activar y pausar
    mcp.js                Las herramientas de Claude por MCP (consulta + escritura)
    primerosPasos.js      Lo que tiene listo un cliente, leído de D1 (la pantalla y `empezar`)
    mcpNegocio.js         El conector CORTO de una empresa en modo negocio: ~30 herramientas que llaman a las de siempre
    recetasNegocio.js     Las guías paso a paso del modo negocio (la semana, el mes, publicar ya, los tres reels)
    mcpEmpresa.js         El Claude de una empresa (0095): lo que no ve en modo negocio, sus instrucciones y sus textos
    mcpVista/             La VISTA PREVIA en el chat de Claude (MCP Apps): modelo.js (qué herramientas la llevan, el
                          `structuredContent`, cómo la página lee un resultado; puro), navegador.js (la página del iframe),
                          estilos.css y pagina.generada.js (GENERADA: `node scripts/mcp/generar-vista.mjs`)
    exportarPiezas.js     `exportar_piezas` (MCP): piezas de la galería en un ZIP por un enlace sin sesión de 15 minutos
                          (/api/exportar/<testigo>/<nombre>.zip), armado POR FLUJO desde R2; nada se guarda
    kitDescargable.js     `kit_descargable` (MCP): todo lo de la marca de un cliente en un ZIP (logo, letra, fotos de cada producto,
                          personajes, música, paleta.json con los tokens del motor, kit.json con los precios) por el mismo enlace
                          de 15 minutos que exportar_piezas (/api/exportar/kit/<testigo>/<nombre>.zip)
    medioVista.js         La dirección FIRMADA y de corta vida (12 h) de un audio o video de R2 para esa vista, con el secreto
                          que se crea solo en R2 (`firmas/vista-medios.key`); qué claves se pueden servir
    competencia.js        `business_discovery` de un competidor (sus últimas publicaciones) y «traer» su archivo del CDN de Meta
                          a la galería («Competencia»), también desde un enlace de Instagram SIN @ (memoria, cuentas fijas,
                          página pública) y la miniatura de un reel con música
    inspiracion.js        Inspiración: leer las cuentas de un cliente (Instagram, YouTube y TikTok por Scrape Creators), guardar lo
                          que publican con su «rinde», borrar lo que ya no está, avisar de lo que rinde 3×, el cron y el resumen
    loMejor.js            «Lo mejor»: reunir las cuatro fuentes sin repetir, clasificar (la IA barata, una vez), releer los anuncios de
                          las búsquedas guardadas cada semana con su tope de créditos, traer el original sin pagar dos veces,
                          recrear para un cliente (la publicación en su próximo día libre + el encargo, el guion animado o para
                          grabar) y su paso del cron
    herramientasLoMejor.js  `ver_lo_mejor` y `recrear` para Claude (MCP), con la vista previa del chat
    herramientasTextos.js Los TEXTOS y el MES por MCP: escribir_textos (el motor escribe y guarda), ficha_de_textos (el pedido del
                          motor para que Claude escriba con el método; sólo lee), preparar_mes (el plan semanal en los días libres),
                          estrategia_del_mes (leer, proponer, guardar con confirmación) y revisar_mes (las reglas); y la revisión
                          de lo que guardan crear_publicacion y editar_publicacion (`avisosAlGuardar`)
    herramientasCampanas.js  Campañas y números por MCP: numeros_del_negocio (la ficha con EL número mágico, cada dato con su
                          origen, el equilibrio, cuánto invertir y la tasa medida; con `proponer`, lo que propone la IA SIN
                          guardar), guardar_numeros_negocio (de → a y el número mágico; con confirmado), escribir_textos_anuncios
                          (los textos del plan por el motor, de 8 en 8 con «Quedan N») y ajustar_plan_campanas («¿Qué vas a
                          hacer?», un hueco de anuncio y el reparto a mano, éste con confirmado)
    herramientasPublicos.js  Por MCP: crear_publico, crear_formulario_anuncios (con confirmado) y piezas_a_borrador_anuncios
    conjuntoEnMeta.js     Crear un conjunto bajando sólo lo que Meta rechaza, y probar un borrador con validate_only
    campanaExistente.js   Leer la campaña a la que se le agregan conjuntos y lo recién creado (la parte pura, src/lib/enCampana.js)
    whatsappAnuncios.js   Los números de WhatsApp de un cliente (el de su página y los que usan sus conjuntos); sólo lee
    publicosAnuncios.js   Públicos, formularios y local de un cliente contra Meta: leer con tamaño (y guardarlo en
                          `anuncios_clientes.publicos`, 0105, para el plan), crear uno por fuente, la lista por tandas
    herramientasAnuncios.js  El Ads Manager por MCP: ver_anuncios (el árbol con los ids y las cifras de 30 días), pausar_anuncios,
                          activar_anuncios y cambiar_presupuesto_anuncios (con confirmado y quien puede lanzar), borradores_de_anuncios
                          y crear_campana_anuncios (desde un borrador de Anuncios → Crear: en pausa o lanzándola, con confirmado)
    herramientasBorradorAnuncios.js  El camino completo por MCP: plan_a_borrador_anuncios, buscar_para_anuncios, editar_borrador_anuncios,
                          revisar_borrador_anuncios y agregar_anuncio (las junta herramientasAnuncios.js; crear es de crear_campana_anuncios)
    plantillasPlan.js     Las plantillas de plan del espacio leídas de D1 (la ruta /api/plantillas-plan y preparar_mes)
    mercado.js            El estudio de mercado: catálogo (y su nota de cifras), el estudio por pasos con búsqueda
                          web, aprobar (notas del cerebro + documento en Drive), referencias de la competencia
    estudio/              El Estudio: meta.js (Muse Image: generar y editar, 0,01 $), prompt.js («Mejorar
                          idea»: la ficha del director de arte en una imagen, la mejora corta en un video), fichas.js (el
                          director de arte), plantillas.js (las plantillas del kit), trabajos.js (pedir, avanzar por pasos, cancelar; el permiso de
                          un paso a la vez y el cron), motores.js (prueba y Gemini, mismo contrato;
                          fal.js, higgsfield.js y kie.js son los otros tres), gemini.js (la llamada,
                          compartida con /api/generar-imagen), galeria.js (archivos, carpetas,
                          papelera), archivos.js (claves de R2, tipo por bytes), descarga.js (bajar un
                          resultado a R2 por flujo, con topes), herramientas.js (ver_estudio,
                          crear_en_estudio, estado_trabajo y la papelera —mover_a_papelera,
                          recuperar_de_papelera, borrar_carpeta, vaciar_papelera con su confirmación—:
                          las mismas para el asistente y el MCP),
                          miniaturas.js (la copia reducida que VE Claude, por el Container),
                          herramientasDiseno.js (el DIRECTOR por MCP: guía, diseñar, estado del encargo, corregir, poner en
                          un post), catalogoDiseno.js (el catálogo para quien diseña: chat y MCP),
                          acabado.js (el texto de la plantilla y el logo estampado por el Container, sin pantalla),
                          higgsfield-schemas.json (SU documentación: campos, valores, obligatorios), elevenlabs.js (la voz
                          directo con la llave oficial), ideas.js
                          («Dame ideas»), lote.js (la producción en lote: niveles, matriz, tipos y mes), encargos.js
                          (la cadena del lote que sigue en el servidor), bomba.js (lo avanza sin pantalla) y escuchar.js
                          (escuchar un video animado sin oídos: el mismo pedido que el render a /escuchar del Container)
    cerebro/              El cerebro de un cliente: conocimiento.js (BM25 por pasajes) y
                          memoria.js (grafo, presupuesto, sinapsis) portados de Agents
                          Office; notas.js (tipos, partir un archivo en notas);
                          cerebro.js (índice en R2, buscar, contexto); repositorio.js e
                          importar.js (llenarlo desde GitHub); preparar.js (la IA escribe
                          la ficha y las cifras); ia.js (la llamada a Anthropic que
                          comparten preparar y proponer); senales.js (qué resultado tiene
                          una respuesta, un rendimiento en redes o una corrección; puro);
                          pesos.js (los pesos que se leen en cada búsqueda); aprender.js
                          (lo que TOCA la base: usos, señales, refuerzo, notas automáticas,
                          historial, resultados y correcciones); proponer.js (la IA propone
                          reglas y una persona las decide); rubro.js y vozUgc.js (la IA propone
                          «Saber del rubro» y la «Voz UGC»; se guardan como nota); lenguaje.js (la IA propone
                          «Lenguaje del cliente» con lo pegado, la Bandeja —sólo lo de otros— y la encuesta; el código
                          descarta toda frase que no esté tal cual; no guarda); guardar.js (guardar UNA nota: lo que hacía en
                          línea el PUT de /api/cerebro/<c>/nota —ruta única, derivados, `editada`, fechas e índice—, compartido
                          con Claude; `prepararNota` comprueba sin escribir); herramientasCerebro.js (por MCP: guardar_en_cerebro
                          con su confirmación, proponer_nota_cerebro —lenguaje del cliente, saber del rubro, voz UGC—,
                          ver_estudio_mercado y proponer_angulos al borrador)
    herramientasServidor.js  Lo que el asistente consulta sin el navegador:
                          web, el cerebro (notas cortas enteras), calendarios, tareas, ideas
    equipo.js             Avisos (guardar y anunciar), historial y asignaciones
    ids.js                UUID, testigos, huellas
    estructurasGuion.js   Las estructuras de guion del espacio para quien escribe en el Worker: leerlas por `para`, qué va al
                          pedido de una voz en off (la escogida o la lista para que la IA escoja) y cuál siguió
  videosProyectos.js    Los proyectos de video animado: crear, guardar, editar UNA escena y aprobar (la ruta y las
                          herramientas van por aquí)
    estudio/reelDelMes.js  Los reels de un mes (el asistente del mes): el costo sin crear nada y, con el sí, el encargo de cada uno
    estudio/deconstructor.js  El desglose de un video de la galería (por `verVideo`, guardado en `ajustes.deconstruccion`) y
                          `secuenciaDeVideo`, lo que leen el guion del reel por planos y el del video animado
    estudio/listoAnimar.js  «¿Listo para animar?»: la IA mira las copias de 512 px de todo el storyboard en UNA llamada
    estudio/directorMusical.js  El director musical: lee el video guardado, el kit y al cliente y propone la música de Suno
                          (`proponerMusica`, guardada en R2 para la confirmación, con lo de la biblioteca que encaja); «Me gusta»
                          a la marca (`musicaALaMarca`)
    estudio/sonidos.js    La BIBLIOTECA DE SONIDO: lo de un cliente en estudio_archivos y lo de la agencia en biblioteca_sonidos (R2
                          bajo `biblioteca/<espacio>/`): listar (`musicasDe` suma la de la agencia), subir, cambiar, quitar con
                          aviso si un video la usa, copiar entre las dos, qué puede sonar en un video (`sonidoParaVideo`,
                          `claveDeSonido`) y lo que encaja con el director (`lasQueEncajan`)
    estudio/encargoReel.js  El REEL por planos como encargo (tipo «reel»): el storyboard en orden, se para a revisar y se retoma
                          (`continuarReel`), el video o los clips, el montaje (`montarReel`) y a su publicación
    estudio/montaje.js    El proyecto de video animado del montaje de un reel (`origen`: { tipo: "reel", encargoId })
    estudio/conMusica.js  «Publicar con música»: el video de una foto (crear, aprobar y renderizar, ligado a su publicación; no gasta
                          IA) y el carrusel a mano con la canción sugerida; la herramienta `publicar_con_musica` va por aquí
    estudio/ordenGaleria.js  Ordenar la galería: versión de (`deArchivo`), portada de (`portadaDe`) y PROYECTOS (con su
                          familia); lo usan subir_a_galeria / confirmar_subida y la herramienta ordenar_galeria
    estudio/ponerEnPost.js  Cambiar UNA publicación desde el servidor sin pisar a nadie (updated_at como condición, la cola, el aviso)
    estudio/cancion.js    «Video con tu canción»: sincronizar la letra con una canción ya grabada (Forced Alignment de ElevenLabs,
                          la voz aislada, Gemini o estimado; siempre con su confirmación), la sincronía en R2 (`canciones/…`),
                          crear el borrador con la canción de locución, el ajuste fino y volver a sincronizar
    estudio/ponerPiezas.js  «Poner en una publicación…» del Estudio (POST /api/estudio/<c>/poner): lo de la galería a un post
    estudio/motorVideo.js   El motor de video de un cliente leído de lo guardado (su kit, el de la agencia, lo apagado)
    estudio/mejoraVideo.js  «Mejorar mi video» en el servidor (POST /api/estudio/<c>/mejorar-video y `mejorar_video` del MCP): el
                          video de ESE cliente medido, el 409 con el costo, el encargo «mejora» y la UNIÓN con el audio original
                          (`pasoUnion` la encarga al Durable Object del render; `ejecutarUnion` es su alarma: clips, /unir por
                          versión, R2, galería), los fotogramas del original, la muestra de un color y los textos de los ganchos
    estudio/youtubeVideo.js preparar_youtube: la descripción con capítulos, la categoría, la hora y la miniatura 1280×720 (el
                          Container, /portada-youtube) en la publicación (`post.youtube`, que usa el publicador)
    estudio/fondosVideo.js  Crear las IMÁGENES DE FONDO de un video animado con el director (un encargo del servidor, con su costo) y,
                          al cerrarse, ponerlas en el guion guardado (`ponerFondosEnVideo`)
    estudio/estilosVideo.js  Los ESTILOS DE VIDEO guardados: guardar uno de un video, renombrar, quitar y aplicarlo a otro (el kit, sólo
                          por aquí: `guardarKit(…, { conEstilos: true })`)
    estudio/identidadVideo.js  La IDENTIDAD DE VIDEO: leerla, guardarla por partes comprobando lo que nombra (el kit, sólo por aquí:
                          `guardarKit(…, { conIdentidad: true })`) y la muestra de los estilos de subtítulos (cuadros del Container)
    estudio/guionVideo.js El contexto común de los guiones de video (`contextoDeGuion`): producto, cerebro, criterio, publicación
    estudio/herramientasReel.js  El video por MCP: crear_reel, estado_reel, continuar_reel, montar_reel, video_listo y
                          extraer_guion_ugc (sólo MCP: desde herramientas.js sería el ciclo de siempre)
    estudio/vistaMedios.js  Los AUDIOS y VIDEOS de la vista previa del chat de Claude: la muestra, la locución, la música, el mp4
                          de un video animado y los de un reel, con su dirección firmada; renovar una que caducó
    bandeja/              La Bandeja: webhook.js (la firma del webhook de Meta y qué dice un aviso;
                          puro), almacen.js (de quién es cada aviso y guardarlo fundiendo lo que
                          había), graph.js (suscribir la página, «Actualizar», responder, ocultar,
                          borrar y el mensaje privado)
  contenedor.js           Los Durable Objects de los CONTAINERS del video animado: el de los cuadros (lo arranca, espera a /salud,
                          lo duerme a los 2 min) y el del RENDER (uno por video, más grande: apunta el encargo y lo hace en su
                          alarma con lib/estudio/render.js)
  rutas/
    datos.js              CRUD: clientes, calendarios, chat, tareas, banco
    equipo.js             Miembros e invitaciones; la ruta pública del enlace
    registro.js           Sin sesión: /api/registro y /api/olvide, con tope de intentos (0098)
    plataforma.js         /api/plataforma: espacios, detalle, registro, altas, créditos, redes, funciones y «Copiar mi método»;
                          404 para quien no la lleva
    ia.js                 Generación del calendario (Anthropic)
    catalogo.js           /api/plataforma/catalogo (estilos, muestras, plantillas, excepciones por empresa) y /api/muestra-estilo
    iaEspacio.js          Modelos de la cuenta y consumo del mes
    chat.js               El asistente: streaming, bucle de herramientas de
                          servidor y resumen de conversaciones largas
    conversaciones.js     /api/chat/conversaciones: listar, empezar, renombrar, borrar, mensajes y el título con IA
    bancoIdeas.js         /api/banco-ideas: el banco único (listar, guardar, cambiar o asignar empresa, quitar; oEmbed)
    imagen.js             Generación de imágenes (Gemini) y las historias que complementan un post
    trozos.js             /api/media/trozos: subir un archivo grande por partes (multiparte de R2)
    video.js              Análisis de un video del banco (Gemini)
    adn.js                Lectura del ADN de marca con el token del servidor
    drive.js              Google Drive como banco: listar, miniatura, archivo,
                          subir, papelera, a-publicacion, migrar-banco
    iaEspacio.js          Modelos de la cuenta, consumo del mes y el medidor (/ia/gasto)
    redes.js              Conectar Meta, asignar cuentas, la cola (/api/publicar) y el
                          medio público firmado que descarga Meta
    youtube.js            /api/redes/youtube: conectar, la vuelta y el enlace del cliente (sin
                          sesión), elegir canal, privacidad, desconectar
    metricas.js           Resultados de un cliente, de la agencia y la miniatura de Meta
    informes.js           Informes: listar, generar, compartir; el público va en index.js
    auditorias.js         Auditorías: listar, generar, compartir; la pública va en index.js
    biblioteca.js         /api/biblioteca: buscar (GET) y los filtros guardados
    mercado.js            /api/mercado/<cliente>: catálogo, estudio por pasos, borrador, aprobar, referencias, «Proponer
                          ángulos» de un producto (POST …/estudio/angulos: al borrador)
    cerebro.js            /api/cerebro/<cliente>: notas, buscar, contexto, grafo, señales, aprender,
                          propuestas, importar, preparar, rubro, voz UGC y lenguaje del cliente
    estudio.js            /api/estudio/<cliente>: galería, trabajos (pedir, avanzar, cancelar,
                          reintentar), archivos, papelera y carpetas; el kit desde imágenes (POST …/kit/moodboard) y el
                          desglose de un video (POST …/archivos/<id>/deconstruir)
    mcp.js                El servidor MCP (/mcp), su OAuth (/oauth/*, /.well-known/*) y
                          el permiso y las conexiones (/api/mcp/*)
    vistaMedio.js         /api/vista-medio/<testigo>/<nombre>: un audio o video firmado para la vista previa del chat de
                          Claude, sin sesión y por trozos
    avisos.js             /api/avisos: la bandeja de quien pregunta y marcar leídos
    bandeja.js            /api/bandeja (comentarios y mensajes) y el webhook de Meta
                          (/api/webhooks/meta, sin sesión)
    anuncios.js           /api/anuncios: cuentas, campañas, estadísticas, crear, activar (admin + confirmado)
    plantillas.js         /api/plantillas-plan: listar, guardar (cambiar una de arranque o crear) y borrar/restaurar
    recetas.js            /api/recetas: listar, guardar (cambiar una de la casa o crear), borrar/restaurar y el handoff
    formulasUgc.js        /api/formulas-ugc (y /api/estructuras-guion, la misma): las estructuras de guion de la agencia (listar
                          con `?para=`, guardar, corregir, quitar, proponer desde un video transcrito o desde una voz en off)
    inspiracion.js        /api/inspiracion/<cliente>: el feed, actualizar, traer un archivo, el resumen
    loMejor.js            /api/lo-mejor: la ventana, clasificar, recrear (409 «confirmar» con el costo), traer, «Crear con Claude»,
                          el tope de créditos, releer los anuncios y el proxy de los videos del CDN de Meta
    historiasAuto.js      /api/historias-auto/<cliente>: ajustes, pendientes de preparar, piezas
    videos.js             /api/videos/<cliente>: los videos animados (listar, crear, guardar el guion, aprobar, borrar)
    sonidos.js            /api/sonidos/<cliente> y /api/sonidos/agencia: la biblioteca de sonido (listar, subir, cambiar, quitar,
                          «Deshacer», «Usar de la agencia», «Pasar a la agencia» y el audio de la agencia por trozos)
    ventas.js             /api/ventas/<cliente> (8 semanas, escribir, quitar, el enlace) y /api/publico-ventas/<testigo>
    whatsapp.js           /api/whatsapp/<cliente> (kit, proponer, voz, enlace, estudio, aceptar, quitar) y /api/publico-voz/<testigo>
    formulario.js         /api/formulario/<cliente> (ver, enlace, revisado) y /api/publico-formulario/<testigo> (ver, guardar, enviar)
container/                El Container del video animado (Node + @napi-rs/canvas + ffmpeg, Dockerfile): /cuadro, /hoja, /revisar y
                          /render (render.mjs) con el MISMO motor de src/lib; los clips de video (clips.mjs, PUT /clip/<id>);
                          /portada (portada.mjs: cómo se verían en el feed la portada y los cuadros de un
                          video); /golpes (golpes.mjs: el ritmo de una canción, con ffmpeg y src/lib/golpes.js); /unir (unir.mjs: la
                          imagen de «Mejorar mi video» con el AUDIO que toca por tramo, el color y el texto del gancho;
                          /muestra-color y /fotograma); efectos.mjs (los efectos del catálogo, que la imagen trae en
                          public/efectos/v1, y los de la biblioteca; el audio por pistas del render y de la escucha);
                          /escuchar (escuchar.mjs: el mismo audio medido y su HOJA en PNG, con el espectrograma de ffmpeg);
                          probar.mjs, probarAudio.mjs, probarClips.mjs y probarUnir.mjs son sus pruebas (job «contenedor»)
migraciones/d1/           Esquema de D1: una migración por cambio, numeradas (`ls migraciones/d1` las lista con su nombre)
scripts/migracion/        Volcado desde Supabase, conversión e importación
scripts/efectos/          El catálogo de efectos: renderizar-earshot.py (el banco de earshot SIN sus modelos, sólo numpy y
                          scipy) y armar-catalogo.mjs (MP3, medidas con el código del render, licencias). Se corre a mano
                          una vez; lo generado se versiona (public/efectos/v1 y src/lib/catalogoEfectos.datos.js)
tests/
  utils/                  Lector de wrangler.jsonc y _headers, fallos e informe
  despliegue/             Plantillas, secretos, migraciones, funciones, acceso,
                          tiempo real, bundle
  migracion/              Conversión, capa de acceso, enlace público, equipo
                          y enrutado (pide las rutas del Worker de verdad)
  vivo/                   Levanta workerd y comprueba que el cambio de una
                          persona LLEGA al socket de la otra
```

## Lo nuevo y lo que cambió en noviembre de 2026 (mejoras de los 9 puntos)

Las líneas de cada área tal como las escribió quien la hizo. «(cambia)» o «…» = completa la línea de arriba del mismo archivo.

### Crear a mano

```
  lib/
    piezaEnSuSitio.js     La pieza que se crea DESDE una publicación, en SU sitio: la imagen que se tocó (o al final si el post
                          estaba vacío), sin ponerla dos veces y con la marca `piezaEnCurso` mientras se hace; la misma regla en
                          el panel y en el servidor (`ponerResultados` de encargos.js) (puro)
  components/
    cliente/Crear.jsx     (cambia) Crear tiene tres sub-secciones: «A mano» (el compositor arriba, recordado), «Director» y
                          «Galería»; `/cliente/<slug>/crear/a-mano`
    EstudioCompositor.jsx (cambia) en su chunk (lazy) y en tres bloques: QUÉ (formato post/historia/carrusel/video, idea, texto
                          exacto), CON QUÉ (producto, referencias, personajes, logo) y AJUSTES plegados con su resumen de una línea
                          (con EstudioCompositor.css); `QueCrear` es el selector único de formato y tipo de video
    EstudioElegir.jsx     «De la galería» del compositor: escoger VARIAS referencias en un diálogo («2 de 3», los huecos del
                          modelo) sin que la página salte
    EstudioVisor.jsx      (cambia) barra fija con Poner en…, Corregir, Otra versión, Descargar y «Más»; UNA «Corregir» con sus
                          atajos dentro (no cobran al primer toque); la pieza que llega se abre sola (`enCamino`, `onAbrirNueva`);
                          exporta `Pieza` (la miniatura de una pieza, también para la galería)
```

### La galería

```
  hooks/useBusquedaGaleria.js  Buscar en el SERVIDOR lo que la galería aún no cargó (mientras quede una página): lo
                          que vuelve se suma a lo que se ve (galería y «De la galería»)
    galeriaVistas.js      La galería vista y buscada, lo PURO que comparten la pantalla y el Worker: buscar (escena o ficha,
                          título, texto puesto, producto, la publicación donde se usa, modelo y fecha; sin tildes), la forma
                          (vertical, 4:5, cuadrada, horizontal), la fecha (semanas de lunes a domingo y meses de Panamá), el
                          producto, las carpetas de la aplicación (`esCarpetaAutomatica`, `esCarpetaCompetencia`) y por semanas
    escenaDelPedido.js    `ideaDelPedido`, sola (kitMarca.js la reexporta): la galería la usa sin cargar el kit entero
    estudio.js            (cambia) … filtros y VISTAS de la galería (`filtrarArchivos`, `contarVistas`, `VISTAS_GALERIA`),
                          `conPagina` («Cargar más»), `idsDeLaSeleccion`, `insigniasDe` (como mucho 3), `fechaDeTarjeta`…
    EstudioGaleria.jsx    La GALERÍA del Estudio, en su chunk (lazy): vistas («Lo último», «Carruseles y reels», «Me gusta»,
                          «Marca», «Competencia», «Sin carpeta»), carpetas (las de la aplicación en un desplegable), buscar y
                          filtrar, por semanas, «Cargar más», seleccionar en grupo (Me gusta, mover, agrupar, poner, papelera),
                          la papelera y Drive
    FiltrosGaleria.jsx    El buscador, el panel «Filtros» (tipo, formato, producto, uso, modelo, fecha) y los chips de las
                          vistas: los mismos en la galería y en «De la galería» (con EstudioGaleria.css)
    GaleriaSelector.jsx   (cambia) «De la galería» del panel de una publicación (y del chat): con la barra de la galería,
                          las versiones apiladas, por semanas, «Sin usar» de partida y «Cargar más»
    Estudio.jsx           (cambia) … la galería ya no está aquí: la pinta EstudioGaleria.jsx
worker/lib/estudio/galeria.js  (cambia) … la galería POR PÁGINAS (`archivosVivos`, `paginaDeGaleria`), buscar en toda
                          la galería (`buscarEnGaleria`), los usos de verdad también para la galería
worker/rutas/estudio.js   (cambia) … GET /api/estudio/<c>?hasta= y GET /api/estudio/<c>/galeria?antes= | ?q=
```

### El motor de textos

Línea NUEVA, junto a `camposTexto.js` / `escribirTextos.js`:

```
    motorTextos.js        El motor de textos como lo haría Claude: los EJEMPLOS del propio cliente (lo aprobado y lo que más
                          rindió, para el tono), el PLANIFICADOR del mes (mira todas las casillas y decide idea, gancho, ángulo y
                          porqué con un arco; lo decidido se guarda en R2 por casilla con su firma), la VARIEDAD (vecinas que
                          escogieron lo mismo) y el REVISOR (reescribe sólo lo flojo) (puro; lo usa el Worker)
```

Líneas CAMBIADAS:

```
    loteAnuncios.js       … (añadir al final:) el contexto por BLOQUES con su tope (`repartirContexto`, TOPES_CONTEXTO, ~15.000
                          caracteres), el papel del redactor, el pedido en dos partes (`partesDeProduccion`: lo FIJO, igual en toda
                          la tanda y en caché, y lo de cada llamada) y las OPCIONES de cada casilla (2–3 tácticas, formas del gancho
                          y ángulos válidos: la IA escoge, `escogidoDe`)
    camposTexto.js        … (añadir:) el pedido en dos partes (`partesDeCampos`) y las opciones de forma y ángulo
    control.js            … (añadir:) quita lo que el revisor ANOTA dentro de lo leído («(no debía aparecer)»: `limpiarLeido`) y pide
                          un JSON compacto
```

En el párrafo de `worker/lib/estudio/` (lote.js): «lote.js (la producción en lote: niveles, matriz, tipos y mes; escribe de dos en
dos con lo fijo en caché, el planificador del mes y el revisor)».

### El cerebro y GitHub

```
  lib/
    cerebroVista.js       La pestaña Cerebro: tipos, filtros, lo que se lee siempre y los grupos por archivo, frases de
                          resultado (también lo que hizo una sincronización con GitHub), documentos (puro)
    cerebroGitHub.js      La pestaña Cerebro y GitHub: varias vueltas de una importación sumadas, «Revisado en GitHub hoy a
                          las…», lo que de la carpeta no entra (PDF, Word, enormes, hondos) y la diferencia «La tuya / La de
                          GitHub» línea a línea (puro; aparte de cerebroVista.js, que carga también el asistente)
    datosCerebro.js       «Datos que no cuadran»: teléfonos y correos de la ficha, las cifras, la ficha del cliente y las
                          memorias que ninguna nota dice, y los PRECIOS que no son los del catálogo (puro; también el Worker)
  components/
    CerebroGitHub.jsx     Marca → Cerebro: cómo va con GitHub (última revisión, lo que no entra), los conflictos con la
                          diferencia y «Quedarme con la mía» / «Usar la de GitHub» nota por nota (o «Quitar sus N notas» de un
                          archivo que se fue), y «No se traen de GitHub» con «Volver a traer»
worker/
  lib/
    cerebro/              … importar.js (la sincronización SECCIÓN A SECCIÓN con GitHub: lo nuevo, lo que cambió, lo que ya no
                          está, lo que se borró aquí, conflictos), repositorio.js (el árbol en una petición —`leerArbol`, con
                          su huella y lo que no entra— y `descargar`; «Editar en GitHub»), estadoSync.js (la fila de
                          `cerebro_sync` de cada cliente y el permiso de una sincronización a la vez), sincronizar.js (la
                          sincronización con su aviso a la campana, resolver conflictos, «no traer» y `cerebroPendiente`, el
                          paso del cron) …
migraciones/d1/           … 0079 el cerebro sincronizado con GitHub (`seccion_hash`, `cerebro_sync`, `cerebro_conflictos`,
                          `cerebro_no_traer`)
```

Rutas nuevas de `worker/rutas/cerebro.js` (para su cabecera ya están escritas): `POST /importar` admite `auto`;
`GET /conflictos/<id>`, `POST /conflictos { ids, usar }`, `DELETE /no-traer/<id>`. El `GET /<cliente>` trae además
`conflictos`, `noTraer` y `estado.sync`, `estado.repoWeb`, `estado.delRepositorio`; `GET /nota/<id>` trae `github` (el
enlace «Editar en GitHub») si la nota viene del repositorio.

### Publicar y el cliente final

```
  lib/
    enviarCliente.js      «Enviar a cliente»: el número de WhatsApp de la ficha (8 cifras = Panamá, +507), el enlace
                          wa.me con el mensaje y «Lo abrió el martes a las 9:12» (hora de Panamá) (puro; sólo lo carga el diálogo)
    limitesAnuncio.js     Los topes de un anuncio (título 40, texto 600, descripción 30), solos: los lee lib/pauta.js (el panel
                          de cada publicación) sin arrastrar el estudio de mercado; estudioMercado.js los reexporta (puro)
    programarAprobadas.js «Programar lo aprobado» de UN calendario: guarda el mes YA, el SERVIDOR crea el lote (Container +
                          cola) y la pantalla lo SIGUE; sin Container (409 `sin_container`), el camino de antes (en diferido)
    aprobacion.js         (+) `respuestasDeFilas` / `diasConRespuestas`: las filas de `approvals` aplicadas a los días, como la
                          pantalla (Claude, el informe, el Inicio); `listaSinAprobar` (cliente que no aprueba antes)
    pilares.js            (+) las COMPOSICIONES de una pieza y `composicionDe` (salieron de loteAnuncios.js, que las reexporta)
  components/
    calendario/EnviarCliente.jsx  «Enviar a cliente» (salió de dialogos.jsx, en diferido): enlace, mensaje, «Abrir en WhatsApp»,
                          «Compartir…», cuándo lo abrió el cliente, «¿Este cliente aprueba antes de publicar?»
worker/
  lib/
    reintentar.js         Volver a intentar lo que FALLÓ en la cola: `reintentarFila` (el botón de la pantalla y Claude),
                          `comprobarSalida` (¿salió de verdad?, sólo lee) y `revisarReintento` (y qué hay que corregir antes)
    telegram.js           Aprobar por Telegram: qué se manda (cambio de marca, estudio, mes) y la huella de cada versión
    programarServidor.js  Programar desde el SERVIDOR: `prepararYProgramar` (una publicación: Container + cola; Claude), el
                          LOTE (`programar_lotes`: un paso = una publicación, la bomba del espacio, el cron de respaldo y la
                          pantalla que lo sigue), su aviso al cerrarse, «Programar al aprobar» de varias, /api/publicar/lotes
    revisionInterna.js    El enlace de revisión de la agencia (0110): la página del cliente con otro testigo; crear, quitar y
                          responder sin que cuente como del cliente. Lo puro, en src/lib/revisionAgencia.js
    cuentasAnuncios.js    `conCuenta`: la capa de acceso puesta en UNA cuenta publicitaria del cliente (0111); asignar y buscar cuentas
    aprobarTodas.js       «Aprobar todas» del enlace del cliente en UNA petición: todas o ninguna, un aviso, el lote si el
                          cliente tiene «Programar al aprobar», el cerebro
    equipo.js             (+) avisos agrupados de lo que responde el cliente (`avisarRespuestaCliente`, `textoDeRespuestas`),
                          «Enviar mi revisión» en la campana (`avisarRevisionCliente`), `destinatariosDe` (quien la lleva si
                          sigue en el equipo; si no, todos) y `reasignarTrabajoDe` (al sacar a alguien)
migraciones/d1/           (+) 0081 programar desde el servidor, cuándo abrió el cliente su enlace y si aprueba antes de publicar
```

### Que nada falle en silencio

En `src/lib/`:
```
    saludApi.js           Cliente de /api/salud (la salud del sistema y los saldos que se leen gratis) y de los avisos en el
                          teléfono (/api/avisos/push: permiso, `pushManager.subscribe` con la llave VAPID, quitar, prueba);
                          sólo lo carga Ajustes → Salud y avisos
```
En `src/components/`:
```
    TelegramAprobar.jsx   Ajustes → Salud y avisos → «Aprobar por Telegram»: conectar el chat, probar y los pasos para crear el bot
    SeccionSalud.jsx      Ajustes → «Salud y avisos» (lazy, con SeccionSalud.css): «Recibir avisos en este dispositivo» (todos;
                          el aviso del iPhone sin instalar) y, para el administrador, la salud del sistema: cada tarea del cron,
                          cada proveedor con su saldo y cada integración del espacio, plegadas si van bien
```
En `worker/lib/`:
```
    salud.js              Que nada falle en silencio: la cascada del cron con la salud de cada tarea (`correrCron`: un fallo se
                          cuenta y a los 3 seguidos la tarea se salta un rato; a la media hora avisa al administrador), la salud
                          de los proveedores apuntada en memoria donde ya se llaman (`anotar`, `seguido`) y volcada a D1 sólo al
                          cambiar (`volcarSalud`), el aviso del saldo agotado una vez por proveedor y día, la fecha límite del
                          cliente vencida (`limitesVencidosPendiente`), lo que enseña Ajustes → Salud (`estadoDeSalud`) y los
                          saldos que se leen gratis (Kie, ElevenLabs)
    push.js               Web Push sin librerías: las llaves VAPID (creadas solas en R2, `firmas/push-vapid.json`), el JWT ES256
                          (RFC 8292), el cuerpo aes128gcm (RFC 8291), qué avisos van al teléfono y `pushDeAvisos` (lo llama
                          `avisar()`; borra las suscripciones que contestan 404/410)
```
En `worker/rutas/`:
```
    firma.js              /api/firma: Ajustes → Tu marca (0094): el nombre y el logo de una empresa (la agencia: 403)
    salud.js              /api/salud (sólo el administrador): el estado del cron, los proveedores y las integraciones; /saldos
    telegram.js           /api/telegram (conectar, prueba, quitar) y el webhook de los botones: decide como la pantalla, y sólo lo que se enseñó
    push.js               /api/avisos/push: la llave pública, suscribir este dispositivo, quitar y el aviso de prueba
```
En `worker/lib/estudio/render.js` (línea existente), añadir: «… y `barrerRendersVencidos` (el cron, cada 5 minutos)».
En `public/sw.js` (si figura): «el ÚNICO service worker: POST /compartir y las notificaciones (push, notificationclick)».
`tests/despliegue/infra.live.test.js` (test:infra) suma «el cron corre y ninguna tarea lleva horas fallando» (por la API de D1,
sólo lectura; sin la tabla `salud`, no mide nada).
Migraciones: `0080 la salud del sistema, los avisos que se dan una vez y los dispositivos con avisos (Web Push)`.

### Velocidad y carga

```
publico.html              La entrada de las páginas del CLIENTE FINAL; `vite.publico.config.js` la construye en el mismo
                          dist/ y la copia a aprobar.html, informe.html, informe-anuncios.html, ventas.html, voz.html y
                          auditoria.html (Cloudflare contesta /aprobar con aprobar.html antes del respaldo de la SPA)
vite.publico.config.js    El SEGUNDO build (`npm run build` hace los dos): sólo publico.html, `emptyOutDir: false`, sin public/
src/
  main.jsx                La entrada de la agencia: la barrera de errores del armazón y `vigilarDespliegue()`
  publico.js              La entrada del cliente final: decide la página por la dirección ANTES de cargar nada y la
                          descarga con React y los estilos base, todo a la vez (sin el armazón de la agencia)
  publicoMontar.js        Monta esa página (React, index.css, la barrera de errores); sin JSX a propósito
  components/
    BarreraErrores.jsx    La barrera de errores: «Algo falló en esta pantalla · Volver a cargar»; en el armazón (completa),
                          alrededor de cada pantalla (se rearma con `llave`) y del asistente, las tareas y los diálogos
                          (flotante); un trozo que no llegó tras un despliegue recarga una vez
  lib/
    recargaDespliegue.js  La pantalla en blanco tras un despliegue: reconocer un trozo que no se pudo descargar, recargar
                          UNA vez (marca en sessionStorage, 30 s) y `vite:preloadError` (puro salvo `vigilarDespliegue`)
    fusionMes.js          Juntar lo mío con lo que otra persona guardó en el mismo mes (el 409 de la versión): por campo de
                          cada publicación, lo del mes y cada clave de `opciones`; base, mío y suyo (puro)
    reducida.js           La copia reducida de una imagen de R2 (`?mini=1`): la pintan el chip del mes, la cuadrícula del
                          perfil y la página del cliente (puro, sin importaciones)
worker/
  lib/estudio/miniaturas.js  (sumar:) la COPIA REDUCIDA de 480 px de las imágenes de publicación (`reducidas/<clave>.jpg`):
                          `sirveReducida` (`?mini=1`, con el permiso del original) y `crearReducida` (al subir y la
                          primera vez que se pide, con el Container)
```

Y en las líneas que ya existen:
- `src/lib/db.js`: «Llama a /api/*; conserva todas sus firmas; `saveCalendar` con `base` guarda con la versión leída y,
  si otra persona guardó entremedias (409), junta y vuelve a guardar; `leerCalendario` relee UN mes».
- `worker/rutas/datos.js`: «CRUD: clientes, calendarios (GET de un mes, el PUT con `X-Calendario-Version`), chat, tareas, banco».

### Claridad, guía y Claude

```
  lib/
    primerosPasos.js      «Primeros pasos» de un cliente: de las filas a banderas (`estadoDePrimerosPasos`, lo usa el Worker)
                          y de las banderas a los 8 pasos con su arreglo (`pasosDelCliente`) (puro, sin importaciones)
    glosario.js           «¿Qué es cada cosa?»: cada nombre de la aplicación con lo que hace y dónde está, y su filtro (puro)
    completitud.js        (cambia) ahora también `hashtagsDe` (exportarContenido.js la reexporta)
  components/
    PrimerosPasos.jsx     La lista «Primeros pasos» bajo el resumen del cliente: plegable, desaparece al completarse, «No mostrar
                          más» (lazy, la carga ResumenCliente; con PrimerosPasos.css)
    Glosario.jsx          «¿Qué es cada cosa?» del menú de la cuenta: el glosario en un diálogo con buscador, en un portal (lazy)
worker/
  lib/
    herramientasEquipo.js Lo del equipo por MCP: enlace_del_cliente (el enlace y el mensaje de «Enviar al cliente»), ver_avisos
                          (la campana de quien conecta; marcar leídos), ver_bandeja y ver_informes (sólo leen)
  rutas/
    primerosPasos.js      GET /api/primeros-pasos/<cliente>: lo que le falta para arrancar, en cinco lecturas cortas
tests/
  vivo/navegador.test.js  La prueba de humo EN CHROMIUM: entrar, un cliente, el panel de una publicación y /aprobar, sin errores
                          en la consola (Playwright: en CI lo instala el paso «Chromium para la prueba de humo»)
```

Nombres que cambian en lo que se ve (las direcciones y los ids internos NO cambian):

- El asistente del mes: **«Preparar el mes»** (era «Planificar mes» en la cabecera del cliente y «Producir el mes» en la barra del
  calendario; su diálogo, «Preparar noviembre 2026»). En la pestaña Calendario el botón de la cabecera no sale: está en la barra.
- El lote del Estudio: **«Muchas piezas de una vez»** (era «Producir varias piezas»). La tarjeta que lo contiene sigue «Muchas de una vez».
- **«Producción»** se queda para la cola (/produccion). El encargo de «Diseñar las aprobadas» se titula «Diseñar el mes» (sale en la campana).
- La acción del buscador «Nuevo calendario de X» → «Preparar el mes de X (nuevo calendario, planificar, producir)».

Frase para la nota de las instrucciones del servidor MCP (worker/rutas/mcp.js, junto al MÉTODO):

> Para que la agencia revise el mes antes, `enlace_de_revision`. Para mandárselo al cliente, `enlace_del_cliente` da el enlace de aprobación y el mismo mensaje de «Enviar al cliente» (nunca
> crea ni cambia el enlace); `ver_avisos` es la campana de quien conecta, `ver_bandeja` lo que espera respuesta en la Bandeja de un
> cliente y `ver_informes` sus informes con su enlace. Responder, generar o compartir se hace en la aplicación.


### El editor de video grabado — Fase 1: el manual del editor

La propuesta entera, con las decisiones de la agencia del 2026-11-20: `docs/propuesta-edicion-video-grabado.md`.

```
src/
  lib/
    oficioEdicion.js      Los NÚMEROS DEL OFICIO de editar un video grabado (silencios, cámara, zonas seguras, subtítulos, música,
                          ducking, voz, máster, hoja): una sola fuente para el manual, el kit de piezas (Fase 2) y el motor
                          animado cuando lleguen las Entregas 5 y 6 de la auditoría (puro)
    manualEditor.js       El MANUAL DEL EDITOR: la base de la casa por partes (lo común y cada tipo de video), lo que cambia la
                          agencia, la huella de la base, juntar al guardar (409) y lo compacto que leerá Claude (puro)
    manualEditorApi.js    Cliente de /api/manual-editor (leer, una versión, guardar con versión, volver a una vieja)
  components/
    SeccionManualEditor.jsx  Ajustes → Manuales de la agencia → «Editor de video»: editar por partes, avisos de la casa, versiones y
                          volver a una (lazy: lo carga SeccionManualCampanas al abrirlo)
worker/
  lib/
    manualEditor.js       El manual del editor en D1 (`manual_editor_versiones`): la versión vigente, una vieja, la lista y
                          guardar con la versión leída como condición (el índice único para a dos a la vez)
  rutas/
    manualEditor.js       /api/manual-editor: GET, GET /versiones/<n>, PUT { version, partes } (409 { actual }) y POST /volver
migraciones/d1/           (+) 0082 el manual del editor con sus versiones
```

### El editor de video grabado — Fase 2a: el kit de edición (corte y sonido)

```
kit-edicion/              El KIT que corre Claude en el chat (no el Worker ni el Container): lo empaqueta el build en
                          dist/api/_kit/kit-edicion-<versión>.zip y lo entrega `kit_edicion` con un enlace firmado
  kit.mjs                 El que manda: plan.json → los pasos (preparar, transcribir, cortar, voz, compases, musica, mezcla,
                          crudo, medir, hoja, siguiente, estado), reanudables; las decisiones, con la lógica pura de lib/
  instalar.sh             UN comando, idempotente: librerías de Python, rnnoise (commit y sha256 fijos) y faster-whisper
  requisitos.txt          Las librerías de Python (rangos: el Python del chat cambia)
  LEEME.md                Cómo se usa, con un plan.json de ejemplo (el de Rofer v2)
  python/                 Lo pesado: comun.py, transcribir.py (por palabra), energia.py (voz limpia, 10 ms), voz.py, compases.py
                          (librosa), musica.py, mezcla.py (ducking, efectos al pico, dos pasadas de loudnorm), medir.py,
                          hoja.py (hoja de contactos), crudo.py (el corte en crudo con la mezcla)
scripts/kit-edicion/
  empaquetar.mjs          El ZIP del kit (con lib/ copiado de src/lib) en el build, y `npm run kit:huella`
  zip.mjs                 Un ZIP determinista con deflate y permisos de Unix (el crc32, de src/lib/zip.js)
src/lib/
  corteEdicion.js         El CORTE (puro): punto callado, tomas y exclusiones, silencios relativos a la voz, línea de tiempo,
                          origen → salida, cuadros de origen, tomas repetidas, grupos de subtítulos (solos o desde el texto)
  musicaEdicion.js        La MÚSICA por compases (puro): la rejilla y `montarCancion` (sin huecos, costuras en compás)
  planEdicion.js          El PLAN DE EDICIÓN (puro): el contrato que escribe Claude y ejecuta el kit; validarlo, instantes
                          por palabra, realces y efectos resueltos
  kitEdicionVersion.js    La versión del kit y la huella de su contenido (la escribe `npm run kit:huella`)
worker/lib/
  kitEdicion.js           `kit_edicion` (MCP): la versión, el enlace firmado de 15 minutos y el comando de instalación; y la
                          ruta sin sesión /api/exportar/kit-edicion/<testigo>/<nombre>.zip, que lo saca de ASSETS
tests/migracion/kitEdicion.test.js  La huella, el ZIP (con unzip), los imports de lib/, kit.mjs, el Python y la ruta firmada
```

### El editor de video grabado — Fase 2b: la imagen (recorte, cámara, piezas, muestras y render)

```
kit-edicion/
  python/persona.py       El recorte de la persona (RobustVideoMatting resnet50, el que ganó la prueba de segmentación) y su
                          geometría (tope REAL de la cabeza o del casco, centro, ancho, pies), por tramos y reanudable
  python/geometria.py     La geometría sola, con RVM a 1/4 de resolución: la cámara la necesita en todo el montaje y el recorte
                          bueno se hace, por defecto, sólo donde hay texto detrás (`persona.completa: true` lo hace en todo)
  python/logo.py          El logo sin márgenes (con margen salía pequeño en su tarjeta) y, con --dibujo, sólo su DIBUJO, aparte
                          del nombre y en blanco: la imagen del trío (en Rofer, la excavadora)
  python/huecos.py        HUECOS SIN VOZ: la voz montada palabra a palabra contra la transcripción; un tramo mudo donde se habla
                          para el kit (código 2) en voz, crudo y final
  python/letras.py        Los ANCHOS MEDIDOS de los textos de la escena con las letras de verdad (fontTools, también WOFF2): con
                          ellos se colocan las piezas y la revisión comprueba que nada se monte ni se salga del cuadro
  python/comparar.py      La COMPARACIÓN DE ESTILOS: los cuadros de muestra de cada estilo propuesto (kit.mjs estilos) en una
                          imagen, una fila por estilo con su letra y su nombre, para que la persona escoja
  python/cuadros.py       Los cuadros de salida etalonados y la persona en RGBA para Remotion; también sólo unos cuadros (muestras)
  remotion/               Las PIEZAS (Remotion 4.0.541, fijado con package-lock): src/Piezas.jsx (titular del cuadro 0, gigante
                          detrás, tachado, trío, cinta, logo, ficha, lista, sello, preguntas, botón de WhatsApp, modo celular),
                          src/Video.jsx (cámara + capas + subtítulos medidos en sus 4 estilos + la transición + el cierre),
                          src/base.js (la marca en colores y letras, y el estilo: ritmo `k` y esquinas `r()`; nada fijo),
                          src/Entradas.jsx (las 6 entradas de texto), src/Transiciones.jsx (las 6 transiciones: lo que mueve el
                          cuadro y lo que va encima), src/Cierres.jsx (los 4 cierres), src/catalogo.js (qué componente pinta
                          cada tipo, detrás o delante),
                          src/Raiz.jsx + src/index.jsx (la composición, con la duración desde datos.json), render.mjs (muestras
                          y tramos con el Chromium de la máquina)
src/lib/
  camaraEdicion.js        La CÁMARA VIRTUAL (puro): plano por tramo (abierto/medio alternos, la persona lejos más cerca hasta
                          2×), la cabeza seguida al 55 % y suavizada, el golpe al entrar, sin ver el borde; y dónde queda la cabeza
  escenaEdicion.js        La ESCENA (puro): las piezas del plan resueltas a segundos y colocadas con aire sobre la cabeza, los
                          subtítulos (y los que se ocultan porque un gráfico ya lo dice) y la REVISIÓN DE OFICIO (lo que tapa la
                          cara, el texto que la cabeza no deja leer, la franja segura, el subtítulo encima de un gráfico, el cuadro 0)
```

### El editor de video grabado — Fase 3: los estilos de edición por cliente

```
src/lib/
  variantesEdicion.js     El CATÁLOGO DE VARIANTES de las piezas del editor (puro; va en el kit): transición, entrada de texto,
                          subtítulos (los 4 de identidad_video), cierre, ritmo y forma; limpiar, validar, completar sobre la
                          base (el juego de Rofer v2), describir y el catálogo en texto para Claude
  personalidadEdicion.js  La PERSONALIDAD de una marca (puro): lujo, tecnología, familiar e industrial con las variantes que les
                          van y lo que no; la que sugiere el rubro, y la combinación que le va sin parecerse a otra marca ni al
                          juego de Rofer, y la PROPUESTA de 2 o 3 estilos distintos para escoger. Lo leen el manual del editor
                          y guia_de_edicion
  estilosEdicion.js       Los ESTILOS DE EDICIÓN (puro): las REGLAS con que se editan los videos grabados de un cliente (piezas y
                          cuándo, cámara, transiciones, gancho, cierre, música y las VARIANTES del kit de cada pieza); limpiarlos
                          con lo que no se entiende dicho, hasta 6 y ~2.000 caracteres, contarlos en frases y cuántas variantes
                          que se ven tienen iguales dos marcas. Lo importa kitMarca.js: pequeño y sin imports
worker/lib/estudio/
  estilosEdicion.js       Leerlos, comprobar uno antes de guardarlo (crear o reemplazar ENTERO; sus variantes, que no se parezcan
                          a las de otra marca del espacio), guardarlo y quitarlo (el kit, sólo por aquí: `guardarKit(…, {
                          conEdicion: true })`), y las variantes de las demás marcas (para la guía)
  herramientasEdicion.js  El editor de video grabado por MCP: `estilo_de_edicion` (ver, ver uno, guardar y quitar sólo con
                          confirmado)
docs/estilos-edicion/     Los estilos de SIEMBRA, escritos desde el código de Rofer v2 («Alex en obra») y Comunidad v3: se
                          guardan por el MCP con el sí de la agencia (un test comprueba que se entienden enteros)
tests/migracion/estilosEdicion.test.js  estilo_de_edicion contra D1: el sí, reemplazar, el tope, el PUT del kit y el ZIP de la marca
```

### El editor de video grabado — Fase 4: la receta premium, la guía y el acta

```
src/lib/
  guiaEdicion.js          La GUÍA DE EDICIÓN (puro): el contacto para el video desde la nota «Datos del negocio» con lo que no
                          coincide en la Ficha técnica y en la ficha del cliente, y la lista de control con los números del oficio
  aprendizajeEdicion.js   Lo que APRENDE el editor (puro): las guardas de las propuestas (cita, orden para lo general, nada dos
                          veces, tope de 10), aplicar una operación EXACTA a un texto, los campos del estilo, cómo se enseñan
  recetas.js              (+ `editar-video-grabado`, la premium; `montaje-ugc` pasa a ser la rápida)
worker/lib/estudio/
  guiaEdicion.js          `guia_de_edicion`: manual de la versión vigente + marca + contacto + estilos + lo de la vez anterior +
                          lo que espera el sí + lista de control + versión del kit, en una llamada
  actasEdicion.js         Las ACTAS y las PROPUESTAS en D1: guardar el acta y lo que pasa las guardas; aplicar (el manual, en una
                          versión nueva con la leída como condición; el estilo, campo a campo o creándolo) y descartar
  herramientasEdicion.js  (+ guia_de_edicion y acta_de_edicion)
migraciones/d1/0083_edicion_actas.sql  edicion_actas y edicion_propuestas (con dueño y cliente: la capa las acota)
migraciones/d1/0084_galeria_proyectos.sql  estudio_carpetas.proyecto_id: el proyecto donde va un carrusel o un reel
migraciones/d1/0085_anuncios_columnas.sql  anuncios_columnas: conjuntos de columnas y métricas propias de Anuncios → Campañas (de la agencia o «sólo para mí»)
migraciones/d1/0086_lanzar_y_borradores.sql  memberships.puede_lanzar (Equipo) y anuncios_borradores («Borrador en el calendario» de Anuncios → Crear)
tests/migracion/edicionGuiaActa.test.js  La guía (el contacto de Rofer y sus avisos), el acta, el sí, aplicar al manual y al estilo,
                          un colaborador y la receta
```

### El editor de video grabado — Fase 5: la pantalla

```
src/components/
  EstilosEdicion.jsx      Marca → Kit y voz → «Estilos de edición» (lazy): los estilos del cliente en frases, el formulario para
                          crear o editar uno (lo vacío sale del manual) y quitar con confirmación en la fila
  PropuestasEdicion.jsx   Las PROPUESTAS de lo que aprende el editor, con el texto exacto, la cita y «Aceptar» / «Rechazar»: las
                          generales en Ajustes → Editor de video y las de la marca junto a sus estilos
  SeccionEditorVideo.jsx  Ajustes → «Editor de video» (lazy): la versión del kit, las últimas ediciones (las actas, con lo que
                          corrigió la persona) y el manual del editor (SeccionManualEditor, en su propio chunk)
src/lib/
  edicionApi.js           Cliente de /api/edicion
worker/rutas/
  edicion.js              /api/edicion: las actas, los estilos de edición de un cliente (leer, guardar entero, quitar) y las
                          propuestas (verlas, aceptarlas y rechazarlas por las mismas funciones que acta_de_edicion)
tests/migracion/edicionPantalla.test.js  /api/edicion contra D1: lo que ve cada quien
tests/migracion/configYouTube.test.js  La «Configuración de YouTube»: lo vacío y lo propio, los huecos que no dejan programar, el
                          cuerpo de PostPeer y las listas del canal
tests/migracion/telegram.test.js  Aprobar por Telegram: sólo su chat, sólo la versión enseñada, una sola vez
tests/migracion/reintentarYBorrarMcp.test.js  Por MCP: reintentar sin publicar doble y borrar una nota que se puede recuperar
tests/migracion/reintentarPostPeer.test.js  «Reintentar» pregunta antes a PostPeer: ya salió, en camino, no está, sin
                          respuesta, fallida; yaEnPostPeer (clave, archivo, texto) y la clave de TikTok
```

### Los estilos de la marca, el candado y el manual de la pieza (docs/propuesta-estilos-de-marca.md, Fases 1–3)

```
src/lib/
  estilosMarca.js         Los ESTILOS DE LA MARCA por tipo de pieza (método, cuándo, reglas, ejemplos, archivos, lo técnico) y
                          los AJUSTES DE TEMPORADA (puro): limpiar, el catálogo completo (con lo que ya estaba en el kit como
                          «del kit»), resolver el estilo de una pieza, las temporadas activas, los textos y el bloque del chat
  marcaApi.js             Cliente de /api/marca
src/components/
  EstilosMarca.jsx        Marca → Kit y voz → «Estilos de la marca» (lazy): el catálogo (editar si aprueba, proponer si no), los
                          archivos de cada estilo, las temporadas y los CAMBIOS PROPUESTOS con Aprobar / Rechazar (#propuestas)
worker/lib/marca/
  candado.js              El CANDADO: qué llamadas cambian la marca (CANDADO), proponerlas (marca_propuestas + aviso), listarlas y
                          decidirlas (aprobar ejecuta la misma herramienta; sólo quien fundó el espacio)
  manual.js               `manual_de_pieza` (kit, pautas, temporada, el estilo que toca con ejemplos, lo publicado, lo que
                          funcionó, el camino y el CÓDIGO), la PUERTA (pidePuerta, EXENTAS_PUERTA, el código firmado con la
                          versión de la marca), `estilos_de_marca`, `guardar_estilo`, `quitar_estilo` y `temporada`
  metodos.js              EL MÉTODO de la estrategia del mes y de las campañas: qué herramienta pide cuál (METODO_DE_HERRAMIENTA) y
                          cuándo (PUERTA_SEGUN: sólo la llamada que escribe)
  estiloInicial.js        El texto de `proponer_estilo_visual`: lo que se sabe de una marca sin estilo y cómo convertirlo en uno
worker/rutas/
  marca.js                /api/marca: los estilos de un cliente (GET, PUT, proponer, archivos a R2) y las propuestas (ver, decidir)
  mcp.js                  (cambia) tools/call: el candado propone y la puerta pide codigo_manual; tools/list lo declara
  chat.js                 (cambia) el bloque de estilos y temporada en el sistema; el candado para quien no aprueba
worker/lib/kitDescargable.js  (cambia) estilos.json y los archivos de cada estilo en estilos/<estilo>/
migraciones/d1/0087_marca_propuestas.sql  marca_propuestas: los cambios de marca propuestos (con dueño y cliente)
tests/migracion/estilosMarca.test.js  Lo puro, que la puerta cubra TODA herramienta que escribe salvo las exentas, el manual y el
                          código (otro cliente, caducado) contra D1, el candado (Abri propone, Juan aprueba una vez) y /api/marca

migraciones/d1/0088_formulario_cliente.sql  formulario_cliente: el formulario de onboarding de cada cliente (con dueño y
                          cliente; uno por cliente, el testigo único)
tests/migracion/formulario.test.js  Los campos como dato (y la forma HTML), limpiar y el avance, el enlace una vez, guardar por
                          campo, enviar y revisado, los papeles y ver_formulario

public/borrar-datos.html  «Borrar tus datos»: cómo pedirlo, qué se borra y en cuánto tiempo (la URL que pide Meta); estática,
                          sin sesión, como privacidad.html y terminos.html (las dos, al día para empresas con cuenta)
tests/vivo/aislamiento.test.js  Dos empresas no se ven: Ana y Carla en espacios distintos, por la API, el socket y el MCP
                          (espacio.js siembra a Carla y da tokenMCP / mcp)

migraciones/d1/0089_plataforma.sql  plataforma_duenos (quién lleva la plataforma: sembrada con el fundador del espacio más
                          antiguo), plataforma_altas y plataforma_registro; sin owner_id: son de la plataforma, no de un espacio
tests/migracion/plataforma.test.js  La siembra de 0089, 404 para quien no la lleva, el alta que funda un espacio vacío (una
                          vez; si falla, sigue libre), el rastro, y la agencia igual antes y después
migraciones/d1/0090_plataforma_creditos.sql  plataforma_planes (los créditos de IA al mes de cada empresa y la recarga del
                          mes; con owner_id para leerla por la capa) y plataforma_altas.credito_usd
tests/migracion/plataforma.creditos.test.js  situacionPresupuesto (sin plan, lo de siempre; con plan, el más bajo y detiene),
                          el alta con créditos, recargas del mes, la agencia sin créditos y con el mismo gasto sin bloqueo
migraciones/d1/0091_plataforma_portafolio.sql  integracion_meta.delegada_de: la conexión DELEGADA de una empresa con las
                          redes del portafolio de la agencia (sin token de persona; las filas de antes, null)
tests/migracion/plataforma.portafolio.test.js  Asignar por el portafolio: copias en la empresa, la agencia idéntica, una
                          cuenta en una sola empresa, nada lista /me ni revoca el permiso de la agencia, quitar, límites
migraciones/d1/0092_plataforma_funciones.sql  plataforma_funciones: lo que la plataforma le apagó a cada empresa (funciones
                          y modelos del Estudio; sin fila, todo encendido: la agencia)
tests/migracion/plataforma.funciones.test.js  Apagar desde /plataforma (registro; la agencia, nunca), /api/yo igual en la
                          agencia, anuncios 403 salvo lo de todos, el Estudio por modelo, la música, el MCP sin lo apagado
tests/migracion/plataforma.metodo.test.js  El método de la agencia en una empresa nueva (copiado como suyo, sin pisar ni tocar
                          la agencia), su cerebro aparte, las instrucciones de su Claude con su nombre, GitHub sólo de la agencia
migraciones/d1/0093_zona_y_metodo_heredado.sql  ajustes_espacio.zona_horaria y plataforma_altas.zona_horaria (NULL =
                          Panamá) y plataforma_metodo: la huella de cada pieza del método que heredó cada empresa
tests/migracion/plataforma.herencia.test.js  El método heredado (lo nuevo y lo mejorado llegan, lo suyo no se pisa, sola al
                          usar el calendario, la agencia intacta) y la zona horaria (alta, Ajustes, /api/yo de la agencia
                          igual, programar en su zona, su Claude)
migraciones/d1/0094_firma_empresa.sql  ajustes_espacio.firma_nombre y firma_logo: cómo firma una empresa sus páginas públicas
migraciones/d1/0095_empresas_puerta.sql  El modo de cada empresa, los enlaces de contraseña, la ayuda y el portafolio, y los perfiles de PostPeer con dueño
migraciones/d1/0096_puerta_cerrada.sql  Los disparadores «cliente de otro espacio», suspender una empresa, su cuota y los intentos de contraseña
tests/migracion/plataforma.firma.test.js  La firma de cada empresa (su nombre y su logo en aprobar, informes y auditoría, y en el
                          texto de la IA de sus informes), la agencia sin firma y la ruta del logo que no abre nada más de R2
tests/vivo/plataforma.test.js  La condición de la agencia contra workerd: la foto de Ana (yo, espacio, clientes, IA, redes y
                          cuentas publicitarias) igual antes y después de que una empresa abra su cuenta y reciba sus redes por
                          el portafolio; Bruno y Carla, 404 (espacio.js siembra a Ana como dueña)
migraciones/d1/0107_whatsapp_anuncios.sql  anuncios_clientes.whatsapp_anuncios: el número de WhatsApp de los anuncios de cada cliente
migraciones/d1/0110_enlace_de_revision.sql  calendars.revision_token: el enlace para que la agencia revise el mes antes que el cliente
migraciones/d1/0112_telegram.sql  telegram_vinculos (el chat de quien aprueba) y telegram_avisos (cada mensaje, con la huella de lo que enseñó)
migraciones/d1/0111_varias_cuentas_anuncios.sql  Varias cuentas publicitarias por cliente: `clave`, anuncios_cuentas y `cuenta_id`
migraciones/d1/0109_versiones_marca.sql  versiones_marca: el valor de ANTES de cada cambio de marca hecho por Claude, para recuperarlo
migraciones/d1/0108_copias_mes.sql  calendars.copias_de: la versión del mes cuyas copias ligeras (y cuadros de video) ya están hechas
migraciones/d1/0105_publicos.sql  anuncios_clientes.publicos: el último tamaño leído de los públicos, para decidir el plan
migraciones/d1/0106_motor_video.sql  ajustes_espacio.motor_video: un motor de video para todo (nulo = el recomendado)
migraciones/d1/0104_cuadro_personas.sql  anuncios_clientes.cuadro: a qué persona y con qué mensaje habla cada anuncio, dicho a mano
tests/migracion/cuadroPersonas.test.js  El cuadro persona × mensaje contra D1: el GET sin Internet y sólo del estudio aprobado, el
                          PUT que escribe sólo su columna y avisa, la IA de mentira que propone sin guardar, y quién lo ve
tests/migracion/anuncioEnConjunto.test.js  Agregar o reemplazar un anuncio en un conjunto, con Meta de mentira: 409 sin
                          confirmar, 422 con algo en rojo, nace en pausa, 403 al encender sin permiso, 404 con un conjunto de
                          otra cuenta, y el viejo se pausa sólo después de crear el nuevo
```
