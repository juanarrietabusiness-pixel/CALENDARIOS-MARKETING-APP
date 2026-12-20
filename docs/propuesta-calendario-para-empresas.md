# El calendario para otras empresas

Propuesta y plan para que emprendedores, microempresarios y, más adelante, agencias usen el calendario con su
propia cuenta y su propio Claude, con Juancito Ads como espacio principal. El análisis completo (salud del código,
redes, Google, costos y fases) está en el documento compartido «El Calendario como producto para emprendedores y
agencias» (Claude Docs, 2026-12-18). Aquí van las decisiones, el estado y la lista para Meta, que es lo que se
consulta trabajando.

## Decisiones de la agencia (2026-12-18)

| Tema | Decisión |
|---|---|
| Con quién empezar | Emprendedores y microempresarios que Juan conoce, YA. Juan los da de alta y conecta sus redes desde su portafolio (como socio) hasta que Meta verifique. Las agencias, después, cuando todo esté muy probado |
| Quién pide la verificación de Meta | Juancito Ads, persona natural con aviso de operación |
| Plantillas | Se definen más adelante, analizando lo que más se usa y se repite (planes mensuales de contenido, el sistema y el método de marketing del calendario) |
| Créditos o llaves propias | Lo más fácil para el cliente; si las dos son factibles, las dos (créditos incluidos por defecto) |
| Dominio | `calendario.juancitoads.com` (el que ya sirve el Worker) |

## Fases

| Fase | Qué | Depende de Meta | Estado |
|---|---|---|---|
| 0 | Preparar: términos, privacidad y borrado de datos; prueba de dos espacios; verificación del negocio y configuración de la app en Meta | No | Hecha y desplegada (PR #323); lo de Meta lo hace Juan con la lista de abajo |
| 1 | Cuentas y vista de dueño: alta de un emprendedor con su propio espacio (primero la da Juan; registro libre después), el papel de dueño de la plataforma que ve todos los espacios con rastro, y que la capa compruebe el `client_id` (ver trampas) | No | Hecha: /plataforma, altas por enlace y el registro. El registro libre y el inicio con Google, aplazados; el `client_id`, antes de la Fase 4 |
| 2 | Créditos y cobro: créditos por plan, topes, recargas, pago | No | Créditos, topes y recargas hechos (los pone Juan a mano); el cobro (Stripe u otro) y los precios de los planes esperan a Juan |
| 3 | Piloto con los primeros emprendedores: Juan conecta sus redes como socio; medir gasto y preguntas | No | Hecha la conexión por el portafolio (0091): Juan asigna desde /plataforma la página, el Instagram y la cuenta publicitaria de cada empresa. Sin probar contra Meta real; el piloto (medir gasto y preguntas), con el primer emprendedor. 3b: las funciones y los motores de cada empresa (0092), el método de la agencia copiado al alta y su Claude con su nombre. 3c: el método heredado y la zona horaria por empresa (0093) |
| 4 | Registro libre: cada cliente conecta Facebook, Instagram y anuncios solo | Sí: app aprobada | Pendiente |
| 5 | Escalar: cron por espacio en cola, marca propia para agencias, tienda de plantillas | No | Pendiente |

**«Conectar como socio»** quiere decir: el emprendedor entra en su Meta Business Suite → Configuración → Socios y
añade el portafolio comercial de Juancito Ads, compartiendo su página, su Instagram y su cuenta publicitaria. Juan
conecta desde el calendario con su propio usuario, que ya tiene papel en la app, y el calendario publica en esas
cuentas sin que Meta tenga que aprobar nada nuevo (`business_management` está en `PERMISOS_META` justo para eso).

## Lo que hizo la Fase 0 en el código

- `public/privacidad.html` y `public/terminos.html`, al día: el responsable (persona natural con aviso de operación),
  las empresas con cuenta, la bandeja, los anuncios, todos los proveedores de IA, Claude conectado por MCP, cuánto se
  guardan los datos y el enlace a borrarlos.
- `public/borrar-datos.html`: la «URL de instrucciones para eliminar datos» de Meta.
- `tests/vivo/aislamiento.test.js`: Ana y Carla en espacios distintos; ni la API, ni el socket, ni el MCP dejan ver,
  cambiar o borrar lo del otro. Encontró un fallo menor ya corregido (guardar con el id de otro espacio contestaba 200
  y avisaba en vacío) y uno a corregir antes del registro libre (`client_id` ajeno en una fila propia).

## La cuenta de Juan: todo sigue igual

Juan sigue entrando con su correo y su contraseña de siempre, en **su espacio de agencia de siempre**: los mismos
clientes, calendarios, Bandeja, anuncios, equipo y Claude. Nada se movió ni se copió; la migración 0089 sólo añade tres
tablas nuevas y apunta a Juan (el fundador del espacio más antiguo) como quien lleva la plataforma.

- **«Mi agencia»** es el panel de siempre. **«Plataforma»** es una pantalla aparte (`/plataforma`, en el menú de la
  cuenta: «Plataforma (todas las empresas)») con dos botones arriba para ir y volver. Desde la plataforma no se edita
  nada de otra empresa: se mira, y cada vez que se abre una queda en el registro.
- La socia de la agencia (la otra admin) sigue igual y no ve la plataforma: es de Juan, no del espacio.
- Lo que lo asegura: `tests/vivo/plataforma.test.js` saca una foto de la cuenta de la agencia (quién es, de qué espacio,
  qué clientes y calendarios ve) antes de dar un alta y después de que la empresa abra su cuenta, contra el Worker de
  verdad, y tienen que ser iguales; `tests/migracion/plataforma.test.js` lo repite contra D1 y comprueba que una
  invitación de equipo de siempre sigue entrando en la agencia. Si falla, CI no deja desplegar.

## Lo que hizo la Fase 1 en el código

- `migraciones/d1/0089_plataforma.sql`: `plataforma_duenos`, `plataforma_altas` y `plataforma_registro`, sin `owner_id`
  (son de la plataforma, no de un espacio).
- `worker/lib/plataforma.js`: el cuarto módulo que habla con D1, declarado en `tests/despliegue/acceso.test.js`. Cruza
  espacios a propósito y sólo para LEER; lo que escribe son sus tablas y, al aceptar un alta, la cuenta nueva (por
  `crearCuentaConEspacio` de `sesion.js`).
- El alta: Juan escribe el nombre de la empresa (y, si quiere, el correo), copia el enlace o lo manda por WhatsApp. Es el
  mismo `/invitacion/<testigo>` del equipo; el servidor distingue que es un alta, y quien lo abre pone su nombre, correo
  y contraseña y entra en SU espacio vacío. Vale una semana y una sola vez; si crear la cuenta falla, sigue libre.
- `/api/yo` dice `plataforma: true` sólo a Juan; `/api/plataforma/*` contesta 404 a cualquier otra persona.

**Cómo se conectan las redes de cada emprendedor (Fase 3): por el portafolio de la agencia.** Juan escogió ese camino
(2026-12-18) frente a hacer a cada emprendedor evaluador de la app. Está abajo, en «Lo que hizo la Fase 3».

## Lo que hizo la Fase 2 en el código

- `migraciones/d1/0090_plataforma_creditos.sql`: `plataforma_planes`, un plan por espacio con lo que incluye al mes
  (`credito_usd`) y las recargas del mes en curso (`extra_usd` + `extra_mes`). Lleva `owner_id` para que el espacio
  lo LEA por la capa; sólo lo escribe `worker/lib/plataforma.js`.
- Toda empresa nace con sus créditos al aceptar el alta (el formulario propone 10 $ al mes; Juan pone lo que quiera).
- `worker/lib/configIA.js`: `situacionPresupuesto` junta el presupuesto propio (Ajustes → IA) con el de la plataforma.
  Manda el más bajo; el de la plataforma siempre DETIENE al agotarse (aunque la empresa haya elegido «avisar» o
  «bajar») y la empresa no puede subirlo. Sin plan —la agencia— es exactamente lo de antes: lo comprueban
  `tests/migracion/plataforma.creditos.test.js` (con el mismo gasto, la empresa se detiene y la agencia no) y la foto de
  `tests/vivo/plataforma.test.js`, que ahora incluye lo que contestan Ajustes y el medidor de gasto.
- En /plataforma, cada empresa con lo gastado este mes de lo que tiene, «Guardar al mes» y «Recargar» (sólo este
  mes; el mes que viene vuelve a lo del plan). Todo queda en el registro. A la agencia no se le pueden poner.
- En Ajustes → Presupuesto, la empresa ve «Tu plan incluye … de IA al mes» y que, para seguir antes, pida una recarga.

**Lo que espera a Juan:** la cuenta de cobro (Stripe u otra) y sus claves, y los precios de cada plan. Con eso, la
recarga y el cambio de plan pasan de hacerse a mano a cobrarse solos.

## Lo que hizo la Fase 3 en el código

- `migraciones/d1/0091_plataforma_portafolio.sql`: `integracion_meta.delegada_de`. Una empresa con las redes del
  portafolio tiene una conexión DELEGADA: su fila no guarda ningún token de persona, sólo de qué agencia viene.
- `worker/lib/plataforma.js`: `portafolio` (lo que ve el Meta de la agencia —sus `cuentas_sociales` de Facebook e
  Instagram y sus `cuentas_anuncios`—, qué tiene esa empresa, qué está en otra y de qué cliente de la agencia es cada
  una) y `asignarPortafolio` (deja en la empresa EXACTAMENTE lo escogido). Las cuentas llegan como COPIAS escritas con la
  capa de acceso de esa empresa: la página y su Instagram con el token de la página (el mismo que ya usa la agencia para
  publicar), la cuenta publicitaria con su fila. En la agencia no se mueve ni se quita nada, y una cuenta va a una sola
  empresa. Queda en el registro.
- `conexionEfectiva`: lo que necesita el token de la PERSONA (los anuncios por `conexionMeta`, la biblioteca) lo pide
  en el momento a la fila de la agencia, sólo si `delegada_de` es de verdad el espacio de quien lleva la plataforma. Los
  anuncios ya leían sólo la cuenta asignada al cliente y comprueban que cada campaña, conjunto o anuncio sea de ella.
- Lo que lista TODO lo que ve el token de la agencia se niega en un espacio delegado: «Actualizar cuentas» de Meta
  (`/me/accounts`) y de Anuncios (`/me/adaccounts`), con 409 en la ruta y una segunda puerta en la función. Desconectar
  desde la empresa quita su conexión y sus copias sin revocar el permiso de la agencia en Meta. Si la empresa conecta un
  día su PROPIO Meta, el OAuth pone `delegada_de` a null y desde ahí las lleva ella.
- /plataforma: «Redes» en la fila de cada empresa, con los pasos para el emprendedor, casillas para sus páginas,
  Instagram y cuentas publicitarias, y «Guardar redes» (guardar otra vez renueva los tokens copiados). En Ajustes de la
  empresa: «Conectado por el portafolio de la agencia», sin «Actualizar cuentas» ni «Volver a conectar».
- Pruebas: `tests/migracion/plataforma.portafolio.test.js` (la agencia idéntica fila a fila, la empresa sólo ve lo suyo,
  Meta no recibe ni una llamada) y la foto de `tests/vivo/plataforma.test.js`, que ahora incluye las cuentas de Meta y las
  publicitarias de la agencia.

**Sin probar contra Meta real.** Publicar con el token de la página copiado es lo mismo que hace la agencia hoy; lo que
falta comprobar con el primer emprendedor es que su página compartida al portafolio aparece en «Actualizar cuentas» de
Juan (si no aparece, «Volver a conectar» y marcarla en la ventana de Meta) y que su cuenta publicitaria se lee con el
usuario de Juan (Juan tiene que tener papel en esa cuenta dentro de su portafolio).

## Lo que hizo la Fase 3b en el código: crear como la agencia, con su cerebro y con lo que Juan le dé

Pedidos de Juan (2026-12-18): «¿el crearía con toda estrategia y seguiría todo mi sistema verdad?», «que tenga su
cerebro independiente y todo tal cual como yo» y «me gustaría escoger qué podemos asignar y todo».

**Lo que una empresa tiene igual que la agencia, desde el primer día** (porque vive en el código, no en filas de la
agencia): manual_de_pieza y la puerta del código, ficha_de_textos y el motor de textos (formas de gancho, ángulos, la
regla del anuncio, la revisión), las 19 recetas de la casa, el manual de diseño y el del editor de base, el kit de
edición, las plantillas de video, el plan de campañas y el número mágico, la estrategia del mes, preparar y revisar el
mes, y las mismas herramientas de su Claude. El candado de la marca lo aprueba quien fundó SU espacio (el emprendedor),
no Juan. Comprobado en producción (solo lectura, 18-12): aparte del código, la agencia tenía guardada UNA estructura de
guion («Montaña Rusa»), ninguna receta cambiada, ninguna plantilla del plan, ninguna versión del manual del editor y el
manual de campañas vacío.

**Lo que es de cada espacio y empieza vacío** (como un cliente nuevo de la agencia): el cerebro de cada cliente (notas,
índice en R2), el estudio de mercado y las 7 maletas, el lenguaje del cliente, la ficha, el kit, los estilos de marca,
de video y de edición, y la biblioteca de sonido. Cada herramienta dice qué llenar cuando está vacío, y cada cliente
tiene sus «Primeros pasos». Va acotado por espacio y por cliente en la capa de acceso: una empresa no ve el cerebro de la
agencia ni al revés (`tests/migracion/plataforma.metodo.test.js`).

Lo hecho:

- `copiarMetodo` (worker/lib/plataforma.js): al aceptar el alta, la empresa recibe como SUYO lo que la agencia guardó
  aparte: sus estructuras de guion, sus recetas cambiadas, sus plantillas del plan semanal, la última versión de su manual
  del editor y su manual de campañas (las reglas y el de diseño). Nunca pisa ni repite, y lo que la empresa cambie no
  toca a la agencia. «Copiar mi método» en /plataforma lo repite para lo que Juan añada después. Queda en el registro.
- Las FUNCIONES y los MOTORES de cada empresa (`migraciones/d1/0092_plataforma_funciones.sql`,
  `src/lib/funcionesPlataforma.js`): en /plataforma → «Funciones», Juan apaga video, voz, música o anuncios, y modelo a
  modelo los del Estudio (con «Apagar los caros», desde 0,50 $ por pieza). Lo apagado: (1) no aparece —la sesión lo trae
  en `usuario.apagadas` y la barra, la pestaña Anuncios, las listas de modelos y el «Video» del compositor lo esconden—;
  (2) su Claude no lo ve —`tools/list` lo quita y `tools/call` lo niega—; (3) el servidor se niega donde se gasta:
  `crearTrabajo` (el modelo, o todo el video), la voz, la música, el render, los encargos de reel y de mejora, y las áreas
  enteras de anuncios en worker/index.js (salvo el estado, el manual, los números del negocio y leer lo que va en pauta,
  que usan pantallas de todos). Sin fila, todo encendido: la agencia sigue igual y su /api/yo no cambia.
- Las instrucciones de su Claude: el mismo método palabra por palabra, con el nombre de su empresa en vez de «la agencia
  Juancito Ads», y los cambios de marca los aprueba «quien administra este espacio».
- El token de GitHub del servidor es de la agencia: una empresa ya no puede usarlo para importar un repositorio privado
  de Juan (`envDeGithub`); lee repositorios públicos.

**Lo que decidió Juan:** el 2026-12-18 (Fase 3c, abajo), que el método se hereda, que los clientes se crean a mano en la
pantalla (su Claude no los crea) y que la zona horaria es Panamá por defecto con una por empresa; el 2026-12-19, que las
páginas del cliente final salen con el nombre y el logo de cada empresa («La firma de cada empresa», abajo).

## Lo que hizo la Fase 3c en el código: el método heredado y la zona de cada empresa

Juan, al leer la 3b: «mi intención es que si yo actualizo cosas y agrego cosas que funcionan los clientes las puedan
tener a disposición también» y «Panamá para todos pero sería bueno habilitar desde ya ubicación por lugar (ya que alguien
de afuera podría tomar el servicio)». Crear clientes desde su Claude: no, a mano.

- **El método se HEREDA** (`sincronizarMetodo` en worker/lib/plataforma.js, `plataforma_metodo` en 0093). Cada pieza que
  la agencia guarda aparte —estructuras de guion, recetas cambiadas, plantillas del plan, el manual del editor (como una
  versión nueva de la empresa) y el de campañas— queda en la empresa como copia SUYA con la huella de lo que se le copió.
  Lo nuevo le llega; lo que Juan mejora le llega si la empresa no lo tocó; lo que ella cambió es suyo y no se pisa nunca;
  lo que Juan borra no se le borra. Corre al dar el alta, sola cuando la empresa usa el calendario o abre su Claude (como
  mucho cada diez minutos, en segundo plano: `alDiaDelMetodo`) y con «Pasarle mi método ahora» en /plataforma. Lo que
  vive en el código (manual de pieza, ficha de textos, el motor, las recetas de la casa, los manuales base, preparar,
  revisar y diseñar el mes) les llega a todas con cada despliegue. Su cerebro, su marca y sus clientes no pasan por aquí.
- **La zona horaria** (`ajustes_espacio.zona_horaria`, `src/lib/zona.js`): Panamá para todos por defecto, y cada espacio
  la suya. Juan la escoge al dar el alta; el administrador de la empresa la cambia en Ajustes → Zona horaria. La usan: la
  hora a la que se programa cada publicación (`momentoPublicacion` en la pantalla y en el servidor —programar, la
  re-sincronización, lo que se publica a mano, las historias automáticas, mover de mes—), el «hoy» del calendario y de Mi
  día, las horas que ve la empresa y las instrucciones y la cola de su Claude. La agencia sigue en Panamá y su /api/yo no
  cambia (la prueba). Quedan en Panamá, a propósito: los informes y los repasos del cron (su «día» es el de la agencia),
  las páginas públicas del cliente final y los anuncios (que van con la zona de la cuenta publicitaria, como antes).

## La firma de cada empresa (0094)

Juan, el 2026-12-19: «en las páginas de aprobar y en los informes, cada empresa sale con su propio nombre y su logo, en
lugar de "Preparado por Juancito Ads". Así una agencia se lo manda a sus marcas bajo su marca. Su agencia sigue saliendo
como Juancito Ads». La firma pequeña de abajo («Hecho con Calendario Juancito Ads») no está decidida: no se puso.

- **Dónde:** la página de aprobar (el pie y el título de la pestaña), el informe mensual, el informe de anuncios y la
  auditoría compartida (su pie y su título), y las vistas previas «así lo verá el cliente» de la empresa. El texto que la
  IA escribe en esos informes, en su nombre («el estratega de redes sociales de <empresa>») y no en el de la agencia.
- **De dónde sale:** Ajustes → Tu marca (`ajustes_espacio.firma_nombre` y `firma_logo`, 0094). Sin nombre propio, el de
  su alta; sin logo, sólo el nombre. Sólo el administrador de la empresa la cambia. El logo va a R2 (`firma/<uuid>`) y se
  sirve sin sesión por /api/firma-logo, sólo si alguna empresa lo tiene puesto (`firmaLogoPermitido`).
- **La agencia, igual:** no tiene «Tu marca» (la API contesta 403) y sus páginas públicas no llevan la clave `firma`:
  contestan lo mismo de antes y pintan «Juancito Ads» (la prueba, `tests/migracion/plataforma.firma.test.js`).
- **Lo que todavía dice Juancito Ads:** la vista previa del enlace en WhatsApp (el título y la imagen salen del HTML fijo de
  las páginas públicas, el mismo para todos; cambiarlo por empresa obliga a que el Worker reescriba ese HTML en cada
  apertura) y el icono de la pestaña. Pendiente de decidir.

## La lista para Meta, paso a paso

Escrita con lo que pide Meta según lo que se sabía a diciembre de 2026, **sin consultar sus páginas hoy**: confirmar
cada paso en el panel antes de enviar.

### Lo que hay que tener a mano

1. El **aviso de operación** de Panamá Emprende, en PDF, con el nombre legal tal como aparecerá en Meta (el de Juan como
   persona natural, y el nombre comercial Juancito Ads si figura).
2. Un **segundo documento con la misma dirección o teléfono**: recibo de servicios, estado de cuenta bancario o el RUC.
   Meta compara nombre, dirección y teléfono entre documentos y con lo que se escribe en el formulario: deben coincidir
   letra por letra.
3. **Cédula** de Juan, por si pide confirmar identidad.
4. Un **teléfono** que conteste llamadas o SMS y un **correo con el dominio** (`…@juancitoads.com`): la verificación por
   correo del dominio es la más rápida. Si no hay buzón en el dominio, crearlo antes.
5. El **dominio verificado** en el portafolio: Configuración del negocio → Seguridad de la marca → Dominios →
   `juancitoads.com`, con el registro TXT de DNS (en Cloudflare, donde ya está el dominio).
6. Un **sitio web público** con el nombre del negocio, qué hace y un contacto (la página de la agencia sirve).

### Paso 1: verificar el negocio

1. business.facebook.com → Configuración del negocio → Centro de seguridad → «Iniciar verificación».
2. Elegir Panamá, escribir el nombre legal, la dirección y el teléfono exactamente como en el aviso de operación.
3. Subir el aviso de operación y el segundo documento.
4. Elegir cómo confirmar: correo del dominio (lo mejor), teléfono o SMS.
5. Esperar: de unos días a unas dos semanas. Si lo rechazan, el motivo suele ser que algo no coincide entre documentos.

Riesgo: a una persona natural a veces le cuesta más que a una sociedad. Si lo rechazan por eso, la salida es un
documento oficial donde el nombre comercial y el de Juan aparezcan juntos.

### Paso 2: la ficha de la app

En developers.facebook.com → la app del calendario → Configuración → Básica:

| Campo | Valor |
|---|---|
| Dominios de la app | `calendario.juancitoads.com` |
| URL de la política de privacidad | `https://calendario.juancitoads.com/privacidad` |
| URL de las condiciones del servicio | `https://calendario.juancitoads.com/terminos` |
| Instrucciones para eliminar datos | `https://calendario.juancitoads.com/borrar-datos` |
| Icono | 1024 × 1024, el monograma de la agencia |
| Categoría | Negocios y páginas |
| Correo de contacto | El de la agencia |
| Portafolio comercial | El de Juancito Ads, ya verificado |

Y en «Inicio de sesión para empresas» → URI de redirección válidos, la de `calendario.juancitoads.com` que ya usa
«Conectar».

### Paso 3: la revisión de la app (acceso avanzado)

Sólo hace falta para el registro libre (Fase 4); para los emprendedores conectados como socio, no. Se pide por
permiso, con un video por cada uno que muestre, en la app de verdad, el inicio de sesión y para qué se usa:

| Grupo | Permisos (los que pide el código) | Qué enseñar en el video |
|---|---|---|
| Publicar | `pages_show_list`, `pages_manage_posts`, `instagram_basic`, `instagram_content_publish`, `business_management` | Conectar, elegir la página y la cuenta, programar una publicación aprobada y verla salir |
| Métricas | `pages_read_engagement`, `read_insights`, `instagram_manage_insights` | Resultados de un cliente y el informe mensual |
| Comentarios | `pages_read_user_content`, `instagram_manage_comments`, `instagram_manage_contents` | El primer comentario y borrar de la red lo publicado |
| Bandeja | `pages_manage_metadata`, `pages_manage_engagement`, `pages_messaging`, `instagram_manage_messages` | Contestar un comentario y un mensaje desde la Bandeja |
| Anuncios | `ads_read`, `ads_management` | Ver el árbol de campañas con el 3Q y pausar una campaña (con su confirmación) |

Consejos que suelen decidir la revisión: videos en inglés o con subtítulos en inglés, una cuenta de prueba con datos
reales para la revisora, explicar en una frase por qué cada permiso es imprescindible, y pedir primero sólo «Publicar»
y «Métricas»: lo demás después, cuando esos estén aprobados. Para anuncios de terceros, además, el nivel de la API de
Marketing por encima del de desarrollo.

### Paso 4: pasar la app a modo público

Cuando la revisión apruebe al menos «Publicar», cambiar la app de «Desarrollo» a «Público». A partir de ahí cualquier
persona puede conectar con los permisos aprobados.
