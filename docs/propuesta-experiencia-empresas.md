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

## 5. Decisiones de Juan (pendientes)

1. ¿Crear la primera marca con el alta? Recomendado: sí (el resto, a mano, como decidió el 2026-12-18).
2. Si el Claude de una empresa no puede ejecutar código, ¿usar el motor del calendario con su precio y su sí? Recomendado: sí,
   sólo en empresas.
3. ¿Todas empiezan en modo negocio, con el completo desde /plataforma? Recomendado: sí.
4. Qué WhatsApp va en «Ayuda».

## 6. Sin probar

Un Claude ajeno en claude.ai (y qué plan necesita), Meta con alguien de fuera del portafolio, publicar de verdad y la IA.
