# La experiencia de una empresa nueva: auditoría y propuesta

Pedida por Juan el 2026-12-24: el calendario se va a vender a otros negocios; qué simplificar y qué corregir para que sea
práctico y fácil, aunque trabajen con su propio Claude por MCP. **Propuesta; nada implementado.** Se recorrió el Worker en
local como una empresa recién creada (1280 px y 390 px) y se leyó el código. Al escribirla no había ninguna empresa dada de
alta en producción (0 altas, 1 espacio).

**Conclusión:** el motor sirve; falla la entrada. La interfaz sigue siendo la de una agencia con muchos clientes. Se propone
cerrar siete cosas antes de la primera cuenta y un «modo negocio» para las empresas. La agencia se queda igual.

## 1. Antes de la primera cuenta

| # | Qué pasa | Evidencia | Arreglo |
|---|---|---|---|
| 1 | Crear la cuenta por invitación se queda en «Entrando…» para siempre; al recargar, «Este enlace ya se usó» | Reproducido dos veces (20 s). `App.jsx` `Panel` devuelve `<Invitacion>` mientras la ruta sea `/invitacion/…` y `setSession` no cambia la ruta | Ir a `/` al aceptar. Vale también para las invitaciones de equipo. Con prueba |
| 2 | Una empresa puede listar y vincularse cuentas de PostPeer de la agencia | Leído, no explotado: `worker/rutas/redes.js`, `postpeer/conectar` y `vincular` usan la llave común sin mirar de quién es el perfil; el error enumera nombres e ids | Guardar qué espacio creó cada perfil, aceptar sólo los suyos, no enumerar nunca; ocultar la sección hasta entonces |
| 3 | El fundador que olvida la contraseña no puede recuperarla | `Login.jsx` sin enlace; `restablecerContrasena` rechaza al fundador. Hoy sólo queda el workflow del administrador | «Enlace de contraseña nueva» en /plataforma, de un uso y en el registro |
| 4 | «Conectar con Facebook» a una empresa sin portafolio | `SeccionMeta.jsx`. Que Meta lo rechace a alguien ajeno a la app es una deducción | Los pasos de socio y «Avisar a Juancito Ads»; con una sola marca, asignar la cuenta sola (`asignarPortafolio` deja `client_id` a null) |
| 5 | Avisos del servidor (cron, saldos) a los administradores de TODOS los espacios, y saldos de Kie y ElevenLabs visibles | `avisarAdministradores` en `worker/lib/salud.js`; `worker/rutas/salud.js` sólo mira el papel | Sólo a `plataforma_duenos` |
| 6 | Enlace caducado sin salida | `Invitacion.jsx` | Contacto y renovar desde /plataforma |
| 7 | Las propuestas de marca sin cliente (estructuras) avisan hacia /ajustes, donde no se muestran | `candado.js` y `EstilosMarca.jsx` (filtra por cliente) | Lista en Ajustes |

## 2. Lo que estorba cada día

- **Lenguaje de agencia:** «clientes», «la agencia», «Enviar al cliente»; el asistente dice «Soy el agente general de Juancito
  Ads» (`ChatPanel.jsx`); el MCP contesta que la marca la aprueba «quien lleva la agencia» (`candado.js`), cuando es el fundador.
- **Claude, escondido:** cuarta sección de Ajustes, fuera de Primeros pasos, con un ejemplo de Baby Caleb. No dice que hacen
  falta la ejecución de código y el dominio permitido, ni lo comprueba.
- **Espacio vacío:** `listar_clientes` contesta «Todavía no hay clientes.» y no hay siguiente paso.
- **Cantidad:** 10 secciones, 6 pestañas y 10 apartados en Marca; en 390 px la rejilla del mes empieza hacia los 1.980 px, Números
  del negocio mide 10.300 y Ajustes 14.600 (en local, con las instrucciones de las llaves abiertas). «Primeros pasos» se repite
  encima de todas las pestañas. En 390 px se enciman «Resultados» y «Anuncios».
- **Aprobarse a sí misma:** `aprueba_antes` nace en 1 y sólo se cambia dentro de «Enviar al cliente».
- **Fallos al publicar:** campana y push (que hay que activar); no hay correo.
- **Sin ayuda:** ni contacto, ni botón de recarga, ni forma de darse de baja en la aplicación.
- **Su Claude:** hasta 124 herramientas para el modelo (unos 192.000 caracteres con las 5 de vistas); 68 con todo apagado. Las
  instrucciones no se recortan y nombran herramientas ocultas.

## 3. El modo negocio

Una bandera `esEmpresa` + `modo` (negocio | completo) en la sesión; la agencia, sin fila, igual que hoy (con su prueba).

| Parte | Hoy | Modo negocio |
|---|---|---|
| Menú | 10 secciones y clientes | Inicio, Calendario, Crear, Mi marca, Resultados + «Ver todo» |
| Primeros pasos | 8 | 4: tu negocio, tus fotos, tu Claude, tus redes; sólo en Inicio |
| Marca | 10 apartados | 4: datos, logo y estilo, productos, lo que sabe Claude |
| Ajustes | 11 secciones | 5: mi negocio, Claude, redes, plan, ayuda |
| Aprobar | Enlace al cliente | Un toque en la pieza |

## 4. Entregas

1. **Puerta segura** (pequeña): la tabla 1.
2. **Primer día** (mediana): la marca creada con el alta, los cuatro pasos, conectar Claude con prueba, ayuda y recarga.
3. **Modo negocio** (grande): menú, textos, Ajustes, `aprueba_antes = 0`, avisos al programar por primera vez.
4. **Su Claude** (mediana): unas 30 herramientas esenciales, instrucciones según lo encendido, textos sin «agencia», y el
   siguiente paso con enlace.
5. **Vender a muchos** (grande): correos, recuperar la contraseña sola, plan, cobro, exportar y darse de baja.

## 5. Decisiones de Juan (2026-12-24: aprobado todo)

1. La primera marca nace con el alta, con el nombre de la empresa. **Hecho.**
2. Si el Claude de una empresa no puede ejecutar código, le ofrece activarlo o el motor del calendario, con su precio y su
   «sí». Sólo en empresas. **Hecho** (`tratoDeEmpresa`).
3. Todas empiezan en modo negocio; el completo, desde /plataforma → Cuenta. **Hecho.**
4. El WhatsApp de «Ayuda» y el identificador del portafolio de Meta: se ponen en /plataforma → «Para que te encuentren».
   **Falta que Juan diga el número.**
5. Que todo se pueda mandar a Claude con un clic, como las plantillas de Higgsfield (§7). **Hecho el terreno**; los métodos
   definitivos los define Juan.

## 6. Sin probar

Un Claude ajeno en claude.ai (que el enlace abra el conector escrito y qué plan necesita), que `claude.ai/new?q=` traiga el
mensaje escrito (Claude no lo documenta: por eso además se copia), Meta con alguien de fuera del portafolio, conectar TikTok
o YouTube de una empresa por PostPeer, publicar de verdad y la IA.

## 7. Todo a Claude con un clic

**Conectar.** «Conectar mi Claude» abre Claude con el conector ya escrito (el enlace oficial de conectores): la persona pulsa
Añadir, Conectar y Permitir. Al volver, la pantalla dice sola que quedó conectado.

**La galería** (`/claude`, «Crear con Claude»). Cada tarjeta abre Claude con el pedido hecho. Por dentro es una RECETA con
`salida: "plan"`: el método viaja por un código de un día y no se ve en el mensaje, así que se mejora sin que nadie cambie
nada. Las empresas heredan lo que la agencia edite en Ajustes → Cómo trabajamos → Recetas.

| Grupo | Acciones |
|---|---|
| Empieza aquí | Que Claude conozca mi marca |
| Planear | Mi plan del mes · El contenido de esta semana · Ideas de contenido |
| Campañas | Cuánto puedo pagar por una venta · Crea mis primeras campañas · El contenido para mi campaña |
| Crear una pieza | Las recetas de piezas de siempre |
| Ver cómo vas | Cómo voy · Revisar mis anuncios |

**Lo que se añadió a la idea de Juan** (la auditoría): que se conecte antes de ofrecer nada; que lo apagado a una empresa no
salga; que ningún método pida una herramienta que esa empresa no ve (hay un test); que publicar, programar y gastar pidan
siempre su «sí»; y que cada trabajo termine con el siguiente paso y su enlace.

**Falta:** los métodos definitivos con Juan, los planes de contenido y de campañas ligados a cada plan de pago, y portadas
con ejemplos reales en las tarjetas.

## 8. Dónde va

Entregas 1, 2, 3 y 4: hechas. Del modo negocio quedan por reducir las pestañas de Marca y del mes en el teléfono. La 5
(correos, recuperar la contraseña sola, cobro, exportar y darse de baja) espera el proveedor de correo y de cobro.
