# Auditoría de interfaz y experiencia — diciembre de 2026

Fecha: 2026-12-27. Estado: **APROBADA entera por la agencia (2026-12-27).** Hechas: la entrega 1 (lo que está mal) y la 2
(probar como un cliente, 0099). Las demás, en curso; lo que se va haciendo se apunta en §H.

Sigue a `docs/auditoria-plataforma-2026-12.md` (el paso a plataforma, ya hecho). Aquí sólo se mira **la pantalla**: qué
sobra, qué falta, qué está mal puesto y qué se puede simplificar; más dos cosas que pidió la agencia: **dar estilos
hechos con código a las empresas** y **probar la aplicación como la ve un cliente**.

## Cómo se hizo

La aplicación abierta de verdad en Chromium, sobre el Worker local con D1, con dos cuentas: la **agencia** (dos clientes,
uno con un mes de 12 publicaciones) y un **negocio** recién dado de alta por `/plataforma`. Cada pantalla, en teléfono
(390 px) y en computadora (1366 px): 126 capturas y, de cada una, cuántas pantallas mide de alto, cuántos controles
tiene, cuántas palabras, qué controles son pequeños y qué texto baja de 11 px.

Lo que NO se probó: con datos reales de producción (la base local está casi vacía: una pantalla con 40 piezas en la
galería o 10 clientes se ve más cargada que aquí), con lector de pantalla, ni en un teléfono físico.

## Lo que está bien (y no se toca)

- **Ningún desborde horizontal** en ninguna de las 126 capturas y **ningún error de página**.
- El negocio ya tiene su versión corta: cuatro pestañas, el mes arriba, el panel de la publicación en tres pestañas.
- La barra de abajo en el teléfono, la búsqueda (Ctrl+K), el estado «en vivo» y los avisos funcionan igual en todo.
- Los estilos de fábrica dibujados con los colores de la marca se entienden sin leer.

## Los números que mandan

| Pantalla (teléfono) | Agencia | Negocio |
|---|---|---|
| Un cliente (el mes) | 3,3 pantallas · 100 controles · el mes empieza a **930 px** | 1,9 · 76 · el mes arriba |
| Crear → A mano | 4,3 pantallas · 82 controles | 2,7 · 41 |
| Marca → Kit y voz (con Estilos) | **8,6 pantallas · 5.169 palabras** | 2,5 · 206 palabras |
| Marca → Números del negocio | **12,3 pantallas** | 1,1 |
| Ajustes | **16,8 pantallas · 180 controles · 2.670 palabras** | 3,3 · 38 |
| Crear con Claude (`/claude`) | 6,4 pantallas | 2,6 |
| Panel de una publicación | 149 controles en pantalla | 110 |

La lectura es simple: **al negocio se le hizo la versión corta; a la agencia no**. Y la agencia es quien pasa el día dentro.

---

## A. Lo que está MAL (se arregla, no se discute)

**A1 · El texto del calendario baja de 11 px en el teléfono.** 31 textos en la rejilla del mes (los «+» de cada día y
marcas de las fichas) miden menos de `--fs-3xs`, que es la regla de la casa. *Arreglo:* subirlos al mínimo o cambiarlos
por un icono.

**A2 · El «+» de cada día mide 51×33 px en el teléfono** (lo mínimo es 36; lo cómodo, 44) y en computadora 137×28.
Es el botón más usado del calendario. *Arreglo:* que toda la celda vacía sea el botón.

**A3 · La fila de pestañas del cliente se corta en el teléfono de la agencia.** Seis pestañas no caben: se lee
«:alendario» y «Anuncios» queda a medias, sin señal de que se desliza. *Arreglo:* cinco visibles y «Más», o iconos con
el nombre sólo en la activa.

**A4 · «Primeros pasos» tapa el mes en la agencia.** Ocho pasos abiertos empujan el calendario a 930 px en el teléfono
y a media pantalla en computadora. Al negocio ya se le arregló (su lista vive en Inicio). *Arreglo:* cerrada por
defecto, en una línea («1 de 8 · Ver»), y abierta sólo el primer día del cliente.

**A5 · La barra de abajo marca «Calendario» cuando el negocio está en Crear, Mi marca o Resultados.** Dice dónde no
está. *Arreglo:* que marque lo que toca, o que la barra del negocio sea Inicio · Calendario · Crear · Mi marca · Más.

**A6 · «Diséñalo por mí» y «Mis diseños» enseñan lo mismo.** En Crear, las dos sub-pestañas pintan el chat del
diseñador y debajo «Mis diseños» y la galería: cambiar de pestaña sólo mueve la pantalla. *Arreglo:* cada pestaña, lo
suyo (la primera sólo el diseñador; la tercera sólo la galería).

**A7 · Al negocio le aparecen cosas de agencia debajo del mes:** «El tema de diciembre» con cinco semanas «Sin nombre»,
«Sugerir con IA», «Elegir fechas» y el consejo de «Fin de año» que habla de «¿Qué quieres?» y «Otra versión». Son 500 px
que no pidió. *Arreglo:* en un negocio, el tema del mes va dentro de «Planear» y las fechas, como marcas en el calendario.

**A8 · En Equipo, un negocio de una persona ve «Carga de los próximos 7 días», «Cómo te ve el equipo» e «Invitar».**
Y en `/tareas` ve «Por empresa» y «Sólo las mías». *Arreglo:* con una sola persona, «Equipo» se llama «Mi cuenta» y
enseña contraseña, dónde está abierta y, al final, «Invitar a alguien».

**A9 · Los cinco botones de arriba, en el teléfono, no dicen qué son.** Buscar, el medidor de IA (una pastilla vacía),
avisos, el punto verde y la cuenta. El medidor de IA no se entiende sin tocarlo. *Arreglo:* en el teléfono, arriba sólo
buscar, avisos y cuenta; el gasto de IA, dentro de la cuenta.

**A10 · Avisos de «todavía no está encendido» repetidos.** En Crear aparece dos veces el mismo aviso ámbar (arriba y
dentro de «Mis diseños»). *Arreglo:* una vez, y con el botón que lo resuelve.

**A11 · En el panel de la publicación (agencia, computadora), 18 controles de «Plan de los lunes…» miden 18 px de
alto.** Se pulsan con ratón, pero están por debajo de `--tap-sm`.

---

## B. Lo que QUITARÍA

**B1 · La cabecera del cliente, de cuatro botones a uno.** Hoy: tareas, editar, «Enviar formulario» y «Preparar el mes»,
en dos filas en el teléfono. «Enviar formulario» sólo sirve el primer día. *Queda:* el nombre, un botón principal
(«Preparar el mes») y «···» con lo demás.

**B2 · La fila de contadores bajo el nombre** («6 de 12 aprobadas», «3 por aprobar», «3 con cambios», «12 a medias»).
Repite lo que dicen los colores del mes y se corta en el teléfono. *Queda:* una sola frase que es un botón: «3 esperan a
tu cliente · 3 con cambios».

**B3 · Dos barras de herramientas del mes.** Encima de la rejilla hay: Preparar el mes, Lista/Mes, Ver el mes, Seleccionar,
Lo mejor, Ideas, Enviar al cliente, «···» y Filtros. Nueve cosas antes de ver un día. *Queda:* Lista/Mes, un botón
principal según el estado del mes (Preparar → Enviar al cliente → Programar) y «···».

**B4 · «Lo mejor» de la barra de abajo de la agencia.** Es una pantalla de consulta, no de todos los días; ocupa uno de
los seis sitios. *Queda:* Mi día · Clientes · Subir · Producción · Más.

**B5 · La burbuja flotante del asistente en computadora** tapa la esquina del mes y del panel. Ya hay «Asistente» en el
panel y en la barra. *Queda:* un botón en la cabecera.

**B6 · Las explicaciones largas de cada sección.** Kit y voz tiene 5.169 palabras; Ajustes, 2.670. Cada bloque abre
con un párrafo de cómo funciona por dentro («el director musical lo respeta por encima de todo…»). *Queda:* una línea, y
«¿Cómo funciona?» que abre el resto.

**B7 · En el alta del negocio, «Vuelve a salir este calendario / No te deja, o no se abrió escrito»** está repetido en
Inicio, en Ajustes y en `/claude`. *Queda:* en un sitio (Inicio, mientras no esté conectado) y un enlace en los otros dos.

---

## C. Lo que REUBICARÍA

**C1 · Ajustes de la agencia, de una página de 17 pantallas a secciones.** Hoy son 13 bloques uno debajo de otro, con
una fila de pastillas que sólo baja la pantalla. *Propuesta:* un menú a la izquierda (arriba en el teléfono) y **una
sección por vez**, en cuatro grupos:
- **IA** — modelo, razonamiento, presupuesto y consumo.
- **Conexiones** — Drive, Instagram y Facebook, TikTok, YouTube, Claude.
- **Cómo trabajamos** — plantillas de plan, manuales, editor de video, tareas, zona horaria.
- **Cuenta y datos** — avisos, copia de seguridad, salud.

**C2 · Marca, de 11 sub-pestañas en una fila a tres grupos.** Hoy: Ficha, Formulario, Kit y voz, Música y efectos,
Números, WhatsApp, Cerebro, Plan semanal, Fechas, Drive, Estilos (la fila se desliza y la mitad no se ve).
*Propuesta:* **Identidad** (ficha, logo y colores, estilos, voz y música) · **Negocio** (números, WhatsApp, fechas,
formulario) · **Memoria** (cerebro, plan semanal, Drive). Tres pestañas, y dentro cada cosa en su tarjeta plegada.

**C3 · «Kit y voz» y «Estilos» son la misma pantalla** (las dos direcciones abren las mismas 8,6 pantallas).
*Propuesta:* separarlas de verdad: Estilos sólo estilos; la voz y la música, en «Voz y música» (como ya ve el negocio).

**C4 · Los Números del negocio (12 pantallas) en pasos.** Número mágico, el negocio, por dónde vende, los números,
ventas de la semana, cuánto invertir, el equilibrio y simular, todo abierto. *Propuesta:* arriba el resultado (el
número mágico y si falta algo) y cada bloque plegado con su resumen en una línea.

**C5 · «Crear» de la agencia abre con un aviso ámbar y dos párrafos antes del primer campo.** *Propuesta:* el campo
«¿Qué quieres crear?» lo primero; el aviso del kit, una línea con su botón.

**C6 · El panel de la publicación de la agencia en computadora** reparte la aprobación, la etapa, quién la lleva, si se
repite, las imágenes y la conversación en una columna derecha larga. *Propuesta:* las mismas tres pestañas del negocio
(Idea · Pieza · Publicar) y una cuarta, **Equipo y cliente**, con etapa, responsable, aprobación y conversación.

**C7 · `/plataforma`: las empresas primero.** Hoy, antes de la lista de empresas hay Planes y cobro, Dar de alta, Para
que te encuentren y Gasto de IA (3,9 pantallas). *Propuesta:* pestañas **Empresas** (lo primero) · **Planes y cobro** ·
**Estilos y método** (lo nuevo, §E) · **Ajustes de la plataforma** · **Registro**.

---

## D. Lo que SIMPLIFICARÍA

**D1 · Un botón principal por pantalla.** Hoy conviven el azul («Enviar al cliente»), el degradado rosa («Preparar el
mes», «Planear», «IA») y el azul claro. Regla: un solo botón relleno por pantalla; lo de IA, con su icono, no con otro
color de fondo.

**D2 · Tres «IA» rosas en el panel** (idea, texto en la pieza, texto de la publicación) → un solo «Escribir con IA» que
rellena lo que esté vacío, y el de cada campo como icono pequeño.

**D3 · Las palabras.** Para un negocio: «publicación» y «pieza» se usan para lo mismo; «Mis diseños» y «Galería»
también; «Planear» abre tres caminos. Un glosario corto y fijo: **publicación** (lo que sale), **diseño** (la imagen o
el video), **Planear** (un solo botón que pregunta «¿la semana o el mes?»).

**D4 · Inicio del negocio: una cosa a la vez.** «Para empezar» enseña seis pasos, dos botones de planear y las tareas.
*Propuesta:* mientras falte algo, **sólo el paso que toca**, grande, con «2 de 6»; lo demás aparece al terminar.

**D5 · Inicio de la agencia: que sirva para decidir.** Hoy es una lista de clientes con «6/12 aprobadas». *Propuesta:*
ordenada por urgencia y con una sola frase por cliente («Falta enviar enero», «3 con cambios pedidos», «Al día»), y
arriba «Lo de hoy»: lo que sale, lo que falló y lo que espera respuesta.

**D6 · Estados vacíos que enseñan el siguiente paso.** «Nada para hoy», «Todavía no hay nada de…», «Sin estilos
todavía» → cada uno con **un** botón que lo llena.

**D7 · «Crear con Claude» de la agencia (6,4 pantallas):** las acciones agrupadas y plegadas como en el negocio, con
las tres que más usa arriba.

---

## E. Lo que AGREGARÍA

### E1 · Estilos de la agencia para las empresas (lo que pidió Juan)

**Cómo está hoy.** Hay 18 estilos «de fábrica» escritos dentro del código de la aplicación (`src/lib/estilosFabrica.js`):
para añadir uno hay que programar y desplegar. Los estilos que Juan crea para sus clientes (con su código, sus ejemplos
y sus reglas) se quedan en ese cliente: **no hay forma de pasárselos a las empresas**. Lo que sí se hereda solo hoy es
el método (estructuras de guion, recetas, plantillas y manuales).

**Propuesta: «Catálogo de la plataforma».** Una pantalla en `/plataforma → Estilos y método` donde Juan:

1. **Publica un estilo** desde cero o desde uno que ya tiene en un cliente («Publicar para las empresas»). Lleva: nombre,
   para qué pieza (post, carrusel, historia, reel animado, video grabado, anuncio), una frase, cuándo usarlo, las
   reglas, **los ejemplos** (imágenes o un video corto) y, si lo tiene, **su código** (los archivos del motor, los que
   hoy viajan en `kit_descargable`).
2. **Se guarda sin la marca del cliente de origen**: sin su logo, sus colores ni sus letras. La empresa lo ve teñido con
   los suyos, igual que los de fábrica.
3. **Decide quién lo ve**: todas las empresas, las de un plan, o empresas sueltas. Y si viene escogido por defecto.
4. **Lo mejora y les llega**, como el método: lo que la empresa no cambió se actualiza; lo que cambió, se respeta.

**Cómo lo ve la empresa.** En Mi marca → Estilos, junto a los de fábrica, con una etiqueta «De Juancito Ads», su
ejemplo real (no un dibujo) y un toque para escogerlo. Su Claude lo recibe en `manual_de_pieza` con el código, igual que
hoy recibe los de la agencia.

**Lo que cuida.** Un estilo publicado nunca lleva fotos, precios ni textos del cliente de origen; los ejemplos se suben
aparte y Juan los ve antes de publicar. Se puede retirar: a quien ya lo escogió le queda su copia.

### E2 · Probar como un cliente (lo que pidió Juan)

**Cómo está hoy.** En `/plataforma` hay «Ver la aplicación como…», pero es **sólo para mirar**: no deja crear, guardar
ni probar un flujo, y sólo existe para empresas ya dadas de alta.

**Propuesta, en dos piezas:**

1. **«Mi negocio de prueba».** Un espacio de práctica que es de Juan, creado con un botón, con una marca de ejemplo y un
   mes sembrado. Se entra con **un interruptor en el menú de la cuenta: «Mi agencia ⇄ Negocio de prueba»**, sin cerrar
   sesión, y ahí **todo funciona de verdad** (crear, planear, escoger estilos, el Claude corto). Una franja arriba dice
   «Estás en tu negocio de prueba» con «Volver a mi agencia». Lleva «Empezar de cero» para repetir el primer día cuantas
   veces haga falta, y se le puede poner cualquier plan para ver sus límites. No gasta de la IA de ninguna empresa real
   y no puede publicar en redes.
2. **«Ver como ella» mejorado** (el de hoy, para empresas reales): sigue siendo sólo de lectura, pero con dos botones
   en la franja: **Teléfono / Computadora** (la pantalla se encoge al ancho de un teléfono, sin abrir otra cosa) y
   «Empezar por su primer día» (enseña su Inicio como lo vio al entrar).

Por qué dos: probar a fondo en una empresa real sería tocar sus datos; mirar la de verdad sigue haciendo falta para dar
soporte.

### E3 · Otras cosas que faltan

- **Un recorrido de primer día para el negocio** (cuatro pantallas: qué es esto, conecta tu Claude, tu marca, tu primera
  semana) en lugar de la lista de seis pasos.
- **Deshacer** tras borrar una publicación o moverla (un aviso de 8 segundos con «Deshacer»), en vez de preguntar antes.
- **Arrastrar una publicación a otro día** también en el teléfono (mantener pulsado), o «Mover a…» en el panel.
- **Vista de semana** en el teléfono: el mes en 390 px enseña fichas de 40 px donde no cabe el título.
- **Ver la pieza en la rejilla**: miniatura de la imagen en el día cuando ya existe (hoy sólo el título).
- **Un «¿Qué hay de nuevo?»** para las empresas, que Juan escribe en `/plataforma` (avisar de un estilo nuevo, por ejemplo).
- **Modo claro.** Toda la aplicación es oscura; a pleno sol en un teléfono se lee peor. Opcional, por persona.

---

## F. Plan por entregas

| # | Entrega | Qué incluye | A quién le cambia |
|---|---|---|---|
| 1 | **Lo que está mal** | A1–A11 | Los dos |
| 2 | **Probar como un cliente** | E2: negocio de prueba con interruptor y «Ver como ella» con teléfono/computadora | Sólo Juan |
| 3 | **Estilos para las empresas** | E1: catálogo de la plataforma, publicar con código y ejemplos, por plan o por empresa, herencia | Juan publica; las empresas escogen |
| 4 | **El negocio, más simple** | A5–A8, B7, D3, D4, D6, recorrido del primer día, vista de semana | Empresas |
| 5 | **El cliente de la agencia, corto** | A3, A4, B1–B3, C5, C6, D1, D2 | Agencia |
| 6 | **Marca y Ajustes ordenados** | C1–C4, B6, C7, D7 | Agencia |
| 7 | **Lo que se agrega** | Deshacer, mover en el teléfono, miniaturas, «¿Qué hay de nuevo?», D5, B4, B5; modo claro al final | Los dos |

Orden pensado así: primero lo roto; después lo que Juan necesita para **probar** todo lo demás (2) y para **vender
mejor** (3); luego la experiencia de las empresas, que es lo que se cobra; y al final el orden de la agencia, que es
comodidad.

Cada entrega se prueba como las anteriores: abierta en Chromium en teléfono y computadora, con `npm run verificar` y la
prueba viva, y no se da por hecha hasta estar desplegada. En todas, **la regla de siempre: a la agencia no se le pierde
nada**; lo que se quita de una pantalla queda a un toque en «···» o plegado.

## H. Lo hecho

**Entrega 1 (lo que está mal).** A3: con seis pestañas la barra desliza y el borde se desvanece. A4: «Primeros pasos» abre
plegada salvo que no haya nada hecho. A5: la barra de abajo del negocio marca «Calendario» sólo en el calendario. A6:
cada sub-pestaña de Crear enseña lo suyo (la otra queda montada y oculta: no se pierde lo escrito); con eso desaparece
A10, que era el mismo aviso visto dos veces. A7: en un negocio, el tema y las fechas del mes van plegados bajo el mes.
A8: un negocio de una persona ve «Mi cuenta» (sin carga del equipo) y Mi día sin «Por empresa». A9: en el teléfono el
gasto de IA sale de la cabecera mientras va bien y aparece, con su texto, en el menú de la cuenta. A11 y el «+» en
computadora: 36 px.
**Corrección de la auditoría:** A1 y la parte de teléfono de A2 eran una lectura mala de la medición. En el teléfono el
«+» es a propósito invisible (letra de tamaño 0) y es el hueco libre del día entero: no hay texto pequeño ni botón corto.

**Entrega 2 (probar como un cliente, 0099).** «Verlo como un cliente (negocio de prueba)» en el menú de la cuenta de quien
lleva la plataforma: crea (la primera vez) una empresa de práctica por el mismo camino que una de verdad y entra. Ahí
escribe como el dueño; no se conectan redes. La franja de arriba lleva «Ver en teléfono» (abre la misma pantalla en una
ventana de 390 px), «Empezar de cero» y «Volver a mi agencia». «Ver como ella» (empresas reales) sigue siendo de sólo
lectura y gana «Ver en teléfono». Sin hacer: sembrarle un mes de ejemplo, y conectar un Claude al negocio de prueba (la
conexión de Claude va con la cuenta, que es la de la agencia).

**Entrega 3 (estilos y planes para las empresas, 0100).** El catálogo de la plataforma: los estilos de fábrica y los que
Juan publica (de cualquier tipo de pieza), cada uno encendido o apagado, para todas las empresas, para unos planes o
para una empresa a mano; lo mismo con las plantillas de plan. Sin etiquetas de nivel: la empresa sólo ve los suyos. Lo
que una empresa escogió es una copia en su marca con la huella del original: si Juan lo mejora y ella no lo tocó, le
llega; si deja de dársele, sale de su marca. Se lleva desde /plataforma → «Estilos y planes para las empresas» y por
Claude (`catalogo_plataforma`, `publicar_estilo`, `quitar_estilo_publicado`, `catalogo_de_empresa`, `plantilla_de_plan`),
que sólo ve quien lleva la plataforma. «Mensual» es la plantilla semanal repetida: no hay otra forma de plan. Sin hacer:
subir la imagen de muestra por Claude (va por la pantalla) y probarlo con un Claude de verdad en claude.ai.

**Entrega 4 (el negocio, más simple).** D4 y el recorrido: el inicio de un negocio enseña SÓLO el paso que toca, grande,
con su barra («2 de 6») y «Lo hago después»; los seis quedan plegados en «Ver los 6 pasos»; las tareas aparecen cuando ya
planeó o no queda nada por montar. D3: un solo «Planear mis publicaciones» (el diálogo pregunta semana, quincena o mes).
B7: los pasos de conectar Claude, enteros sólo en Inicio; en Ajustes y en /claude, el botón y «¿Cómo se hace?» plegado.
La semana en el teléfono: se probó abrir a un negocio por semanas y se dejó el mes (añadir a mano pasaba de un toque a
tres); la lista sigue a un toque. D6: un mes vacío en
la vista por semanas ya no es una pantalla en blanco (dice qué hacer y trae el botón). Sin hacer: el glosario
publicación/diseño repasado texto por texto, y el resto de estados vacíos.

**Entrega 5 (el cliente de la agencia, corto).** B1: la cabecera del cliente queda en el nombre, «···» (sus tareas, editar,
enviar el formulario) y el botón principal. B2: las cifras dicen «3 esperan a tu cliente · 3 con cambios»; el total sólo
donde cabe. B3: la barra del mes es Lista/Mes, UN botón principal según el estado del mes (Preparar → Enviar al cliente →
Programar lo aprobado; `principal` en CalendarView.jsx) y «···» con lo demás; en pantallas de 1280 px o más, «Ver el mes»
e «Ideas» siguen a la vista. C6: el panel de la publicación gana la pestaña «Equipo y cliente» (quién la lleva, etapa, se
repite, lo que dice el cliente, hilo, tareas e historial); **la aprobación se queda en Idea** (es de todos los días: aquí
no se siguió la propuesta al pie de la letra). D1 y D2: lo de IA ya no lleva fondo rosa, y hay un solo «Escribir con IA
lo que falta» arriba; el botón de cada campo queda para rehacer ese campo. C5: el arranque de «Crear», una línea.

**Entrega 6 (Marca y Ajustes ordenados).** C1: Ajustes de la agencia, por GRUPOS y uno a la vez (IA · Conexiones · Cómo
trabajamos · Cuenta y datos); un enlace a una sección (`/ajustes#integraciones`) abre su grupo (`GRUPO_DE`, Ajustes.jsx).
C2 y C3: Marca de la agencia en tres grupos (Identidad · Negocio · Memoria) con sus apartados debajo; «Logo, colores y
kit», «Estilos» y «Voz y música» son ya tres pantallas (`/marca/kit`, `/marca/estilos`, `/marca/sonido`), no una de ocho.
OJO: los estilos de la marca y los de edición se mudaron de `/marca/kit` a `/marca/estilos`. C4: los Números del negocio,
con cada bloque plegado (abiertos «El negocio» y «Los números» mientras no hay número mágico). C7: `/plataforma` por
pestañas, con las empresas primero. D7: «Crear con Claude» de la agencia, con los grupos plegados. De paso: el semáforo
de anuncios deformaba el de Marca (misma clase `.semaforo`). Sin hacer: B6 entero (acortar cada explicación larga, texto
por texto); lo plegado ya quita la mayor parte de la altura.

**Entrega 7 (lo que se agrega).** B4: en la barra de abajo de la agencia, Producción (con el número de lo que falló) en
lugar de «Lo mejor», que sigue en «Más». B5: el asistente, un botón en la cabecera; ya no hay burbuja flotante.
**Deshacer:** borrar una publicación ya no pregunta (salvo que esté programada o publicada): la quita y ofrece
«Deshacer» 8 segundos; mover de día, igual. **Novedades** (0101): quien lleva la plataforma escribe un aviso en
/plataforma → Ajustes y cada empresa lo ve en su inicio hasta que lo cierra. **D5:** el inicio de la agencia enseña
primero lo de hoy y después los clientes por urgencia, con una frase («2 con cambios pedidos», «Falta enviar enero al
cliente», «Al día»; `fraseDelCliente`). **Modo claro:** en el menú de la cuenta; por persona y por equipo (lo recuerda
el navegador; `src/lib/tema.js`), sólo cambia tokens. Revisado en las pantallas principales, no en todas. **Ya
existían** y no se rehicieron: la miniatura de la pieza en el día y «Mover a fecha» en el panel (arrastrar con el dedo
sigue sin hacerse).

## G. Preguntas para Juan (contestadas el 2026-12-27)

Estilos: los ven todas; Juan decide cuáles se activan por plan o por empresa, **sin etiquetas de «básico» o «premium»**, y
los agrega y edita por MCP (todos los formatos), igual que los planes semanales o mensuales. Barra de abajo: Producción
en lugar de Lo mejor. Modo claro: sí.

### Las preguntas, como se hicieron

1. **Estilos:** ¿por defecto los ve **toda** empresa o sólo las de ciertos planes? (Propuesta: todos ven los básicos y
   los «premium» van por plan.)
2. **Negocio de prueba:** ¿uno solo o varios (por ejemplo, uno por rubro: comida, ropa, servicios)? (Propuesta: uno, con
   «Empezar de cero» que deja escoger el rubro.)
3. **Barra de abajo de la agencia:** ¿quitar «Lo mejor» y poner «Producción»?
4. **Modo claro:** ¿lo quieres o se queda fuera?
