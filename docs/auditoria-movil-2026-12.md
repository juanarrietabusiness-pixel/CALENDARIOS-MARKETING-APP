# Auditoría del teléfono y propuesta (2026-12-28)

Pedido de Juan: «la versión móvil es espantosa: los botones no son los adecuados, no me sale Lo mejor, se desplaza
mucho, no cumple el propósito de crear contenido fácil y rápido». Auditoría con la aplicación abierta en un teléfono
(390 × 844, Chromium), como agencia y como negocio de prueba, pantalla por pantalla, midiendo cada una. **Propuesta:
nada de esto está implementado.**

## 1. El diagnóstico en una frase

El teléfono es la computadora apretada: las mismas pantallas, apiladas. Nada está pensado para el pulgar ni para la
tarea que se hace de pie: **ver qué toca hoy, crear una pieza, aprobarla y publicarla**.

## 2. Lo medido

| Qué | Medida |
|---|---|
| Barra de arriba + barra de abajo | 124 px de 844 (15 % de la pantalla, siempre) |
| Igual, en el negocio de prueba (con su aviso) | 233 px (28 %) |
| Dónde empieza la rejilla del mes (agencia) | A 1 pantalla entera de desplazamiento |
| Dónde está la primera publicación de la semana en curso | A 1,7 pantallas |
| Ancho de un día en la rejilla | 55 px: «Carrusel» sale partido en dos líneas |
| Panel de una publicación, pestaña «Idea» | 1.638 px de contenido en 694 visibles: 2,4 pantallas |
| Controles pulsables en el panel de una publicación | 81 |
| Textos por debajo de 11 px (la regla dice ninguno) | 13 a 31 por pantalla en el mes y en el panel |
| Niveles de navegación para llegar a «Lo mejor» de un cliente | 3 (barra → pestañas del cliente → sub-pestañas) |
| Ajustes | 3,8 pantallas |
| Botones de la barra de abajo que CREAN algo | 0 de 6 en la agencia; 1 de 5 en el negocio |

## 3. Lo que está mal, por orden de gravedad

### A. La barra de abajo no sirve a la tarea
- **Agencia:** Mi día · Inicio · Subir · Producción · Asistente · Más. Seis botones apretados y ninguno es «crear».
  **«Lo mejor» no está** (se quitó en la auditoría anterior por ser «de consulta»: fue un error, es el punto de partida
  para crear). El segundo botón se llama «Inicio» o «Calendario» según haya cliente abierto: cambia de sitio en la cabeza.
- **Negocio:** Inicio · Calendario · Claude · Subir · Más. «Crear» e «Ideas» quedan arriba, en pestañas.
- «Subir» abre un diálogo con tres caminos; «Asistente» ocupa un sitio fijo para algo que se usa poco en el teléfono.

### B. El calendario obliga a desplazarse antes de ver nada
Antes de la primera publicación hay, en este orden: cabecera, nombre del cliente, dos avisos, «Primeros pasos»,
seis pestañas (la última cortada), el mes, la tarjeta de la campaña (con su propia tira horizontal), la tarjeta de la
fecha especial, Lista/Mes, «Preparar el mes» y Filtros. Y la vista por defecto es la **rejilla de siete columnas**:
días de 55 px, etiquetas partidas, semanas vacías de 117 px de alto cada una.

### C. Una publicación es un formulario de escritorio
Cuatro pestañas (la cuarta cortada: «Equipo y cl…»), 81 controles, 2,4 pantallas sólo en «Idea», y abajo cinco botones
de icono sin nombre junto a «Guardar cambios». No hay una acción clara de «qué sigue con esta pieza».

### D. Crear no empieza creando
En «Crear» lo primero es un aviso ámbar, un título, un párrafo, «Recetas» y la tarjeta del director; **el campo para
escribir queda fuera de la primera pantalla**. En el negocio, igual. No hay cámara ni galería del teléfono a un toque.

### E. «Lo mejor» enseña formularios, no contenido
- General (`/lo-mejor`): cinco selectores apilados ocupan media pantalla antes del primer resultado.
- Del cliente: primero el formulario de cuentas y las tendencias; lo que funciona queda abajo.

### F. Navegación en tres pisos con tiras que se deslizan de lado
Pestañas del cliente (se cortan) y, debajo, sub-pestañas que también se deslizan. Lo cortado no se sabe que existe.

### G. Detalles que suman
- Texto por debajo de 11 px en el mes y en el panel (incumple la regla de la casa).
- El aviso del negocio de prueba se come 109 px fijos.
- El asistente abre con dos filas de interruptores y un selector antes de poder escribir.
- «Preparar el mes»: cinco pasos en pestañas apretadas y párrafos largos.
- Mi día: la semana es una tira donde cabe un día y un trozo del siguiente.
- Inicio del negocio: 1,3 pantallas de bienvenida antes de poder hacer algo.

### Lo que SÍ está bien (no se toca)
Sin desborde horizontal de página en ninguna pantalla, sin errores, los botones grandes miden lo debido, los diálogos
de «Planear» y «Campaña de un producto» se usan bien con el pulgar, y la aplicación **ya se instala** como app y ya
recibe «Compartir» desde la galería del teléfono (`manifest.webmanifest`, `share_target`) — sólo que nadie lo sabe.

## 4. La propuesta: el teléfono con su propio diseño

Principios: **una tarea por pantalla · la acción principal al alcance del pulgar · el contenido antes que los controles
· lo que no cabe, en una hoja que sube desde abajo**. La computadora no cambia. Vale igual para agencia y negocio.

### 4.1 La barra de abajo: cinco botones, con «Crear» en el centro

| | Agencia | Negocio |
|---|---|---|
| 1 | **Hoy** (Mi día + lo que falta de cada cliente) | **Hoy** |
| 2 | **Calendario** (del último cliente abierto; arriba, cambiar de cliente) | **Calendario** |
| 3 | **＋ Crear** (botón grande central) | **＋ Crear** |
| 4 | **Lo mejor** | **Ideas** (lo que funciona en su rubro) |
| 5 | **Más** (Producción con su número rojo, Bandeja, Anuncios, Resultados, Marca, Ajustes) | **Más** |

**＋ Crear** abre una hoja con seis botones grandes: *Una idea rápida* · *Foto o video del teléfono* · *Diseñar con IA*
· *Recrear algo que funciona* · *Planear la semana* · *Campaña de un producto*. El asistente pasa a un botón dentro
de esa hoja y a la cabecera. El número rojo de lo que falló se ve en «Más» y en «Hoy».

### 4.2 Cabecera corta
Una fila de 48 px que se esconde al bajar y vuelve al subir. El aviso del negocio de prueba, una franja de una línea.
Se recupera cerca del 10 % de la pantalla (20 % en el negocio de prueba).

### 4.3 El calendario del teléfono es una agenda
- Arriba, **la semana en una fila** (siete días con un punto por publicación; se desliza a la semana siguiente).
- Debajo, **las publicaciones del día como tarjetas**: miniatura, formato, estado en palabras y **un botón con lo
  que sigue** («Escribir», «Diseñar», «Enviar a aprobar», «Programar»).
- La rejilla del mes queda como vista aparte, compacta (sólo puntos), para ubicarse.
- Campaña del mes, fecha especial, primeros pasos y filtros: **una sola fila «Este mes»** que abre una hoja.
- «Preparar el mes» / «Planear»: botón fijo abajo sólo cuando el periodo está vacío.

### 4.4 Una publicación, a pantalla completa y por lo que sigue
- Arriba la pieza (imagen o video) y su texto, como se verá.
- Abajo, **un solo botón principal según su estado**, y «Más» para lo demás (mover, duplicar, borrar, equipo).
- Editar es por bloques que se abren de uno en uno: Idea · Texto · Pieza · Cuándo sale. Sin pestañas cortadas.
- Deslizar a los lados pasa a la publicación siguiente o anterior.

### 4.5 Crear en dos toques
- La pantalla abre **con el campo y el teclado listos**, y debajo cuatro o cinco pedidos de un toque (los de la marca).
- «Foto o video del teléfono» abre directo la cámara o la galería; al terminar pregunta sólo «¿para qué día?».
- Los avisos (kit incompleto, motor de prueba) pasan a una línea con «Arreglar».

### 4.6 «Lo mejor» como se consume en el teléfono
- Abre **con el contenido**: tarjetas grandes una debajo de otra, con «Recrear con mi marca» y «Guardar» en cada una.
- Filtros en un solo botón que abre una hoja; arriba, tres chips (Esta semana · Este mes · Nuevo).
- Cuentas y tendencias, detrás de «Mis cuentas», no delante.

### 4.7 Limpieza
- Pestañas del cliente: cuatro visibles y completas; el resto, en «Más de este cliente». Sub-pestañas como selector.
- Ningún texto por debajo de 11 px, con una prueba automática que lo vigile en el teléfono.
- Ajustes y Marca como lista → detalle (una pantalla por apartado), no una página de cuatro pantallas.
- Asistente: abre directo a escribir; cliente y modo, en un solo selector.
- Enseñar una vez «Instálala en tu teléfono» y «Comparte desde tu galería».

## 5. El plan, en seis entregas

| # | Entrega | Qué cambia para ti |
|---|---|---|
| 1 | La barra nueva, «＋ Crear» y la cabecera corta | Los botones correctos, «Lo mejor» de vuelta, más pantalla |
| 2 | El calendario como agenda | Ves lo de hoy sin desplazarte, con el botón de lo que sigue |
| 3 | La publicación a pantalla completa | Aprobar, escribir y programar con el pulgar |
| 4 | Crear en dos toques (campo listo, cámara, galería) | Crear rápido de verdad |
| 5 | «Lo mejor» e «Ideas» como contenido | Ver y recrear sin formularios delante |
| 6 | Limpieza (pestañas, letra, Ajustes, Marca, asistente, instalar) | Todo lo demás, parejo |

Cada entrega: sólo por debajo de 1024 px (la computadora queda igual), probada en Chromium a 390 px y a 360 px como
agencia y como negocio, y desplegada. Las medidas de arriba se repiten al final para compararlas.

## 6. Lo que decides tú

1. **La barra de abajo** de §4.1: ¿esos cinco botones, o cambias alguno?
2. **Agenda por defecto en el teléfono** (§4.3), con el mes como vista aparte: ¿sí?
3. ¿Empiezo por el orden de §5, o prefieres primero «Crear» (4) y «Lo mejor» (5)?

## 7. Cómo se midió
Chromium a 390 × 844 con pantalla táctil, sobre el servidor real en local (`tests/vivo/espacio.js`), con un cliente y
un mes con publicaciones. No se midió en un iPhone ni en un Android reales: el teclado, la barra del navegador y las
zonas seguras (la muesca, la barra de gestos) pueden mover estas cifras, y se comprobarán al implementar.

## 7. Lo hecho (2026-12-28)

Juan aprobó la propuesta entera («Dale, procede») con las tres decisiones tal cual: barra de cinco botones, agenda por
defecto en el teléfono y el orden de la tabla. Todo vale sólo por debajo de 1024 px; la computadora no cambió.

| # | Entrega | Qué quedó |
|---|---|---|
| 1 | Barra y «＋ Crear» | `BarraInferior.jsx` (Hoy · Calendario · ＋ Crear · Lo mejor/Ideas · Más), `HojaCrear.jsx`, la cabecera de 52 px que se esconde al bajar (`useCabeceraQueSeEsconde`), el aviso de prueba en una línea |
| 2 | Agenda | `calendario/AgendaMovil.jsx` y `lib/loQueSigue.js`: la semana en una fila, las tarjetas del día con un botón («lo que sigue»), «Lo próximo», «Este mes» plegado, «Primeros pasos» al pie. «Agenda \| Mes» arriba |
| 3 | La publicación | Pestañas que caben, un botón principal en el pie (lo que sigue, o «Guardar cambios»), «···» con nombre y ‹ › para pasar a la anterior o la siguiente sin cerrar |
| 4 | Crear en dos toques | «Foto o video» de la hoja abre la galería o la cámara del teléfono y llega a «Subir» con el archivo puesto; en «Crear», el campo para pedir queda a la vista (sin título ni párrafo, aviso del kit en una línea) |
| 5 | «Lo mejor» e «Ideas» | Las tarjetas primero: los filtros detrás de «Filtros (n)», las cuentas y tendencias detrás de «Mis cuentas» (vacío: «Añadir mis cuentas») |
| 6 | Limpieza | Las seis pestañas del cliente caben sin deslizar desde 380 px (en un teléfono de 360 siguen deslizando, con el borde desvanecido), el asistente sin descripción antes del campo, el selector de modelo sin cortar, y el truco de instalarla y compartir desde la galería al pie de «＋ Crear» |

**Lo que se simplificó respecto a la propuesta:**

- La publicación sigue por pestañas (ahora completas), no por bloques con la vista previa arriba; se pasa de una a otra con
  botones, no deslizando el dedo.
- Tras escoger la foto se abre «Subir» con el archivo ya puesto y todos sus campos, no una pregunta única «¿para qué día?».
- El asistente conserva sus dos selectores (cliente y modo); sólo se le quitó el texto de más.
- «Instálala» y «comparte desde tu galería» se enseñan siempre al pie de «＋ Crear», no una sola vez.
- Ajustes y Marca ya iban por apartados desde la auditoría de interfaz: se midieron y no se tocaron.
- Ningún texto visible baja de 11 px en las diez pantallas medidas en Chromium; no quedó como prueba automática de CI.

**Probado** en Chromium a 390 y 360 px (agencia y negocio de prueba) y a 1280 px (sin cambios). **No probado** en un iPhone
ni un Android reales: el campo de archivo que abre la cámara, la cabecera que se esconde con el rebote de Safari y
«Compartir» hacia la aplicación instalada son justo lo que un teléfono de verdad puede hacer distinto.
