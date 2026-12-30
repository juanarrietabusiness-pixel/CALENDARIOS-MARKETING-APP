# Auditoría de lo que ve el cliente, y de historia y feed en el calendario (2026-12-30)

PROPUESTA: nada implementado. Medida con el Worker en local y un mes parecido al de enero de Baby Caleb (78 piezas, 62
historias en video), en Chromium como iPhone 13 a 10 Mbps y a 1280 px, y con los datos de producción (sólo lectura).
Sin probar en un iPhone real.

## A. Lo que está mal

| # | Hallazgo | Evidencia | Dónde |
|---|---|---|---|
| A1 | Un video sin portada se ve como un rectángulo NEGRO hasta darle a reproducir | Enero: 126 videos así (64 historias de Baby Caleb, 26 historias y 9 reels de Feria del Lente, 27 historias de Rofer). Rofer escribió tres veces que no aparece video ni foto | `Medios`, Aprobar.jsx |
| A2 | Se pinta el mes entero de una vez | 81 pantallas de alto y 70 videos a la vez; 11,6 MB en 10 s sin tocar nada y subiendo | feed de Aprobar.jsx |
| A3 | Imágenes a tamaño completo; la copia reducida sólo se usa en «Calendario» | `srcPublico(m.src)` | `Medios`, historias |
| A4 | Cada archivo (y cada trozo de video) lee y analiza el JSON del mes entero (hasta 303 kB) para dar permiso | lectura del código | `mediaPermitida`, publico.js |
| A5 | Revisión rápida: un doble toque salta una pieza sin verla ni responderla | reproducido: de la 1 a la 3; en D1 sólo quedó la 1 | `RevisionRapida` |
| A6 | Revisión rápida: si falla al guardar no se ve ningún aviso (sale detrás) | reproducido | `RevisionRapida` |
| A7 | Sin internet dice que el enlace «no es válido, se desactivó o caducó» | reproducido | `cargar`, Aprobar.jsx |
| A8 | «Este me gusta» enviado como PEDIDO DE CAMBIO, 7–8 veces, por la clienta de Baby Caleb (17-dic) | comentarios en D1 | botones |
| A9 | El tipo (post, reel, historia) va en letra gris pequeña; la Revisión rápida no lo dice; no hay filtro por tipo | capturas | tarjeta |
| A10 | Las historias van una por una mezcladas con el feed, siendo la mayoría (64 de 96) | D1 | feed |
| A11 | Obliga a dar el nombre antes de ver nada | captura | bienvenida |
| A12 | En computadora, una columna estrecha con bandas negras | captura | Aprobar.css |
| B1 | Calendario de la agencia: un video sin portada es un icono ▷, así que todas las historias se ven iguales | captura | `miniaturaDe` |
| B2 | Las historias pesan lo mismo que el feed en el día y lo tapan | captura | MonthGrid.jsx |
| B3 | Agenda: una historia con su video listo dice «Sin idea todavía» y ofrece «Escribir» | captura; `conTexto` sin mirar los medios | loQueSigue.js |
| B4 | Agenda: sobran 90 px a la derecha en el teléfono | medido: 276 de 366 px; `align-items: flex-start` en columna | index.css, `.cal-layout` |

## B. Entregas

1. **Que cargue y se vea.** Portada automática de todo video sin portada (un cuadro nítido, en el Container, sin IA; las
   de ahora también), copias ligeras (una de pantalla además de la de 480 px), cada video se baja sólo al tocarlo y suena
   uno a la vez, las piezas se pintan al acercarse, permiso de archivos sin releer el mes. A5, A6, A7, B3, B4.
2. **Historia y feed, separados.** Cliente: Feed · Historias · El mes; las historias por día, en vertical, y al tocarlas se
   ven a pantalla completa una tras otra. Agencia: cada día con el feed arriba (miniatura grande y etiqueta de color) y las
   historias abajo en círculos; botones Todo / Sólo feed / Sólo historias. Los mismos colores y nombres en los dos lados.
3. **Aprobar fácil.** «Me gusta, aprobar» y «Pedir un cambio», separados y claros; comentar sin rechazar; deshacer; aprobar
   las historias de un día o todas; si el pedido suena a «me gusta», pregunta antes de enviarlo; guarda aunque se vaya la
   señal y reintenta. El nombre se pide en la primera respuesta.
4. **Que se vea bonito.** Portada con la marca y tres piezas del mes, avance del mes, vista de computadora aprovechada
   (varias por fila), la pieza sin bandas negras y un cierre que dice qué pasa después.

Se quita: las pestañas y filtros de estado en cero, y «Aprobar todas» siempre a la vista (pasa a cada sección, con
confirmación).

## C. Hecho (2026-12-30, las cuatro entregas, migración 0108)

Medido con el mismo montaje (iPhone 13 simulado, 10 Mbps, CPU 4×, 16 publicaciones y 62 historias):

| | Antes | Después |
|---|---|---|
| Bajado a los 10 s sin tocar nada | 11,6 MB | 1,6 MB (en local, con las imágenes originales; con las copias ligeras, menos) |
| `<video>` montados | 70 | 0 hasta tocar uno |
| Nodos | 2617 | 478 |
| Alto al abrir | 81 pantallas | 11 (se pinta más al acercarse) |
| Doble toque al aprobar | saltaba una pieza sin guardarla | aprueba sólo la que se ve |
| Agenda de la agencia en el teléfono | 276 de 366 px | 366 |

- Las portadas de los videos que ya estaban salen solas con la tarea «copias» del cron (4 archivos por vuelta, un mes a la vez)
  o la primera vez que alguien los pide; mientras, se ve el icono.
- «Deshacer» retiene el envío 5 segundos en el teléfono; después, para cambiar de idea, se responde otra vez.

**Sin probar:** en un iPhone o un Android reales, y el cuadro de los videos contra el Container de producción antes de desplegar
(en local no hay Container: se probó con uno falso).
