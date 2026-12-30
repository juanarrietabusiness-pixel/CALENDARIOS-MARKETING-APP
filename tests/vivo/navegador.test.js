import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { createRequire } from "node:module";
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { levantarEspacio, ANA } from "./espacio.js";
import { fechaEnZona, sumarDias } from "../../src/lib/agenda.js";
import { slugDeMes } from "../../src/lib/rutas.js";
import { revisar, q1DeCuenta } from "../../src/lib/tresQ.js";
import { planParaCrecer } from "../../src/lib/planCrecer.js";
import { alertasDeEventosDelPixel } from "../../src/lib/alertas3q.js";
import { ACCION_MENSAJE } from "../../src/lib/anuncios.js";
import { revisionDelAnuncio } from "../../src/lib/anuncioEnConjunto.js";
import { desajusteConLaFicha } from "../../src/lib/desajusteFicha.js";
import { efectosDeCambios } from "../../src/lib/efectoCambio.js";

// ============================================================
// La prueba de humo EN UN NAVEGADOR: la aplicación de verdad, abierta en Chromium
//
// POR QUÉ ESTO EXISTE
//
// Ningún test abría la aplicación: todos leen ficheros o llaman a la API. Y las roturas que más dolieron fueron de las
// que sólo se ven abriendo la pantalla —la página EN BLANCO por el `base` de Vite, «FORMAT_ICONS is not defined» en el
// panel de una publicación, «useCallback is not defined»—, con el lint, los tests y el build en verde. CLAUDE.md lo
// repite: «lo cazó Chromium, no los tests».
//
// Así que esto levanta el Worker con el dist/ recién construido (`wrangler dev`, como el resto de tests/vivo), entra
// por la pantalla de acceso, abre un cliente, abre una publicación del mes (el panel, lo que más se rompe al partir
// archivos) y abre /aprobar con el testigo del mes sin sesión. En cada pantalla exige que se pinte algo y que la consola
// no tenga errores.
//
// QUIÉN LO CORRE: `npm run test:vivo` (dentro de `verificar`), en CI y al desplegar. Necesita Playwright y su Chromium,
// que no son dependencias del proyecto: en CI los instala el paso «Chromium para la prueba de humo» (ci.yml y
// desplegar.yml). En local usa los que haya (`require("playwright")`); si no hay, la prueba LO DICE y se salta. En CI
// (`CI=true`) no se salta nunca: falla.
// ============================================================

const require = createRequire(import.meta.url);
const EN_CI = Boolean(process.env.CI);
const DIST = fileURLToPath(new URL("../../dist/index.html", import.meta.url));

/** ¿Se puede correr? → { playwright } o { motivo } (por qué no). */
function navegadorDisponible() {
  if (!existsSync(DIST)) return { motivo: "no hay dist/: construye antes con `npm run build` (o corre `npm run verificar`)" };
  let playwright;
  try {
    playwright = require("playwright");
  } catch {
    return { motivo: "no está Playwright (en CI lo instala el paso «Chromium para la prueba de humo»)" };
  }
  try {
    if (!existsSync(playwright.chromium.executablePath())) return { motivo: `no está su Chromium (${playwright.chromium.executablePath()})` };
  } catch (e) {
    return { motivo: `no se encuentra su Chromium: ${e.message}` };
  }
  return { playwright };
}

const disponible = navegadorDisponible();
if (!disponible.playwright) {
  if (EN_CI) throw new Error(`La prueba de humo en el navegador TIENE que correr en CI y no puede: ${disponible.motivo}.`);
  console.warn(`\n  ⚠ Prueba de humo en el navegador SALTADA: ${disponible.motivo}.\n`);
}

const CLIENTE = { id: "c0ffee00-0000-4000-8000-0000000000aa", nombre: "Cliente Humo", slug: "cliente-humo" };
const CALENDARIO = "c0ffee00-0000-4000-8000-0000000000bb";
const TESTIGO = "testigo-de-humo-0123456789";
const IDEA = "Sofa nuevo para la sala";
/** Lo que ve el cliente final: el texto (la idea es interna y no viaja al enlace). */
const TEXTO = "El sofa que tu sala necesita";

/**
 * Lo que la consola dice mal. Sólo se perdona lo esperado: el 401 de /api/yo ANTES de entrar (el arranque pregunta si
 * hay sesión, y sin ella contesta 401, que Chromium apunta como «Failed to load resource»).
 */
function vigilar(pagina, { perdonar = [] } = {}) {
  const errores = [];
  pagina.on("pageerror", (e) => errores.push(`excepción: ${e.message}`));
  pagina.on("console", (m) => {
    if (m.type() !== "error") return;
    const texto = m.text();
    if (/Failed to load resource: the server responded with a status of 401/.test(texto)) return;
    if (perdonar.some((re) => re.test(`${texto} ${m.location()?.url ?? ""}`))) return;
    errores.push(`consola: ${texto}${m.location()?.url ? ` (${m.location().url})` : ""}`);
  });
  return errores;
}

/** La pantalla no está en blanco: #root tiene contenido y se ve texto. */
async function noEnBlanco(pagina) {
  const texto = await pagina.evaluate(() => document.getElementById("root")?.innerText?.trim() ?? "");
  expect(texto.length, "la pantalla está EN BLANCO (el #root no pinta nada)").toBeGreaterThan(20);
}

describe.skipIf(!disponible.playwright)("la aplicación abierta en Chromium", () => {
  let espacio;
  let navegador;

  beforeAll(async () => {
    espacio = await levantarEspacio();
    // Un cliente con una publicación HOY y su mes compartido con el cliente final.
    const hoy = fechaEnZona();
    const [ano, mes] = hoy.split("-").map(Number);
    const dias = JSON.stringify([{ date: hoy, posts: [{ id: "p-humo-1", format: "post", status: "pending", title: "Publicacion de humo", idea: IDEA, descripcion: TEXTO, publishTime: "09:00" }] }]);
    await espacio.d1(`delete from clients where id = '${CLIENTE.id}';`);
    await espacio.d1(`insert into clients (id, owner_id, name, industry) values ('${CLIENTE.id}', '${ANA.id}', '${CLIENTE.nombre}', 'Muebles');`);
    await espacio.d1(
      `insert into calendars (id, client_id, owner_id, month, year, days, share_token, share_enabled)
       values ('${CALENDARIO}', '${CLIENTE.id}', '${ANA.id}', ${mes - 1}, ${ano}, '${dias}', '${TESTIGO}', 1);`,
    );
    espacio.mesSlug = slugDeMes(ano, mes - 1);
    navegador = await disponible.playwright.chromium.launch();
  });

  afterAll(async () => {
    await navegador?.close().catch(() => {});
    await espacio?.cerrar();
  });

  it("entra, abre el cliente y el panel de una publicación sin errores", async () => {
    const contexto = await navegador.newContext({ viewport: { width: 1280, height: 900 }, locale: "es-PA" });
    const pagina = await contexto.newPage();
    const errores = vigilar(pagina);
    try {
      // 1. La pantalla de acceso, y entrar por ella (la sesión la pinta quien la abre: Login → setSession).
      await pagina.goto(`${espacio.base}/`);
      await pagina.getByLabel("Correo").fill(ANA.email);
      await pagina.getByLabel("Contraseña").fill("contrasena-de-prueba-larga");
      await pagina.getByRole("button", { name: /Entrar/ }).click();
      await pagina.getByRole("navigation", { name: "Secciones" }).first().waitFor({ timeout: 20_000 });
      await noEnBlanco(pagina);

      // 2. El cliente, en su mes: el calendario pinta la publicación.
      await pagina.goto(`${espacio.base}/cliente/${CLIENTE.slug}/${espacio.mesSlug}`);
      await pagina.getByRole("heading", { name: CLIENTE.nombre }).waitFor({ timeout: 20_000 });
      const chip = pagina.locator("button.cal-post").first();
      await chip.waitFor({ timeout: 20_000 });
      await noEnBlanco(pagina);
      // Un cliente recién creado tiene «Primeros pasos» arriba (componente en diferido, con su lectura ligera).
      await pagina.getByRole("button", { name: /Primeros pasos/ }).waitFor({ timeout: 20_000 });

      // 3. El panel de una publicación (lo que más se ha roto al partir archivos), con sus pestañas.
      await chip.click();
      const panel = pagina.getByRole("dialog").filter({ has: pagina.getByRole("tablist", { name: "Secciones de la publicación" }) });
      await panel.waitFor({ timeout: 20_000 });
      for (const nombre of ["Idea", "Pieza", "Publicar"]) await panel.getByRole("tab", { name: nombre }).waitFor();
      await panel.getByRole("tab", { name: "Pieza" }).click();
      await pagina.waitForTimeout(500);

      expect(errores, errores.join("\n")).toEqual([]);
    } finally {
      await contexto.close();
    }
  }, 120_000);

  it("Crear → «A mano» (el compositor) y la galería abren sin errores, también en el teléfono", async () => {
    // Aquí se juntaron el compositor en su chunk y la galería en el suyo (EstudioCompositor, EstudioGaleria): una
    // importación que falte sólo revienta al pintarlos.
    const contexto = await navegador.newContext({ viewport: { width: 390, height: 844 }, locale: "es-PA" });
    const pagina = await contexto.newPage();
    const errores = vigilar(pagina);
    try {
      await pagina.goto(`${espacio.base}/`);
      await pagina.getByLabel("Correo").fill(ANA.email);
      await pagina.getByLabel("Contraseña").fill("contrasena-de-prueba-larga");
      await pagina.getByRole("button", { name: /Entrar/ }).click();
      await pagina.getByRole("navigation").first().waitFor({ timeout: 20_000 });

      await pagina.goto(`${espacio.base}/cliente/${CLIENTE.slug}/crear/a-mano`);
      await pagina.getByRole("heading", { name: "Crear a mano" }).waitFor({ timeout: 30_000 });
      await pagina.getByRole("heading", { name: "Galería" }).waitFor({ timeout: 30_000 });
      await noEnBlanco(pagina);
      await pagina.waitForTimeout(500);
      expect(errores, errores.join("\n")).toEqual([]);
    } finally {
      await contexto.close();
    }
  }, 120_000);

  it("Marca → Estilos → «Estilos de la marca»: crear un estilo y una temporada sin errores (Fases 1–3)", async () => {
    const contexto = await navegador.newContext({ viewport: { width: 1280, height: 900 }, locale: "es-PA" });
    const pagina = await contexto.newPage();
    const errores = vigilar(pagina);
    try {
      await pagina.goto(`${espacio.base}/`);
      await pagina.getByLabel("Correo").fill(ANA.email);
      await pagina.getByLabel("Contraseña").fill("contrasena-de-prueba-larga");
      await pagina.getByRole("button", { name: /Entrar/ }).click();
      await pagina.getByRole("navigation").first().waitFor({ timeout: 20_000 });

      await pagina.goto(`${espacio.base}/cliente/${CLIENTE.slug}/marca/estilos`);
      const zona = pagina.getByRole("region", { name: "Estilos de la marca" });
      await zona.getByRole("heading", { name: "Estilos de la marca" }).waitFor({ timeout: 30_000 });
      // Quien fundó el espacio crea el estilo directo (sin propuesta).
      await zona.getByRole("button", { name: /Nuevo estilo/ }).click();
      await zona.getByLabel("Nombre", { exact: true }).fill("Crema y dorado");
      await zona.getByRole("button", { name: "Carrusel" }).click();
      await zona.getByLabel("Letras").fill("Playfair Display");
      await zona.getByRole("button", { name: "Guardar" }).click();
      await zona.getByText(/Crema y dorado/).first().waitFor({ timeout: 20_000 });
      // Una temporada.
      await zona.getByRole("button", { name: /Nueva temporada/ }).click();
      await zona.getByLabel("Nombre", { exact: true }).fill("Navidad");
      await zona.getByLabel("Desde").fill("2026-12-01");
      await zona.getByLabel("Hasta").fill("2026-12-31");
      await zona.getByLabel("Acentos de la época").fill("Rojo como acento");
      await zona.getByRole("button", { name: "Guardar" }).click();
      await zona.getByText(/Navidad · 2026-12-01/).waitFor({ timeout: 20_000 });
      await noEnBlanco(pagina);
      expect(errores, errores.join("\n")).toEqual([]);
    } finally {
      await contexto.close();
    }
  }, 120_000);

  it("«Enviar formulario» y el formulario de onboarding: el cliente lo llena en el teléfono, sigue después y lo envía", async () => {
    // Juan (16-dic): enviarlo desde el calendario, sin buscar dónde estaba el programa. El cliente lo abre en el celular,
    // se guarda solo (recargar no pierde nada: «que pueda seguir otro día») y al enviarlo la agencia lo ve «Por revisar».
    const contexto = await navegador.newContext({ viewport: { width: 1280, height: 900 }, locale: "es-PA" });
    await contexto.grantPermissions(["clipboard-read", "clipboard-write"], { origin: espacio.base });
    const pagina = await contexto.newPage();
    const errores = vigilar(pagina);
    const telefono = await navegador.newContext({ viewport: { width: 375, height: 740 }, locale: "es-PA", isMobile: true, hasTouch: true });
    const cel = await telefono.newPage();
    const erroresCel = vigilar(cel, { perdonar: [/status of 404/] });
    try {
      await pagina.goto(`${espacio.base}/`);
      await pagina.getByLabel("Correo").fill(ANA.email);
      await pagina.getByLabel("Contraseña").fill("contrasena-de-prueba-larga");
      await pagina.getByRole("button", { name: /Entrar/ }).click();
      await pagina.getByRole("navigation").first().waitFor({ timeout: 20_000 });

      // El botón de la cabecera del cliente copia el mensaje con el enlace.
      await pagina.goto(`${espacio.base}/cliente/${CLIENTE.slug}/marca/ficha`);
      await pagina.getByRole("heading", { name: CLIENTE.nombre }).waitFor({ timeout: 20_000 });
      // Desde la entrega 5 de interfaz vive en el «···» de la cabecera del cliente.
      await pagina.getByRole("button", { name: `Más de ${CLIENTE.nombre}` }).click();
      await pagina.getByRole("menuitem", { name: "Enviar el formulario de inicio" }).click();
      await pagina.getByText(/Mensaje del formulario copiado/).waitFor({ timeout: 20_000 });
      const copiado = await pagina.evaluate(() => navigator.clipboard.readText());
      const enlace = /https?:\/\/\S+\/formulario\?t=[0-9a-f]{48}/.exec(copiado)?.[0];
      // Con el origen de la pestaña (aquí, el de `wrangler dev`), no el del dominio de producción.
      expect(enlace?.startsWith(`${espacio.base}/formulario?t=`), copiado).toBe(true);

      // Marca → Formulario: todavía sin empezar, con el mismo enlace.
      await pagina.goto(`${espacio.base}/cliente/${CLIENTE.slug}/marca/formulario`);
      const zona = pagina.getByRole("region", { name: "Formulario de onboarding" });
      await zona.getByText("Sin empezar").waitFor({ timeout: 30_000 });
      expect(await zona.getByRole("link", { name: /Abrir el formulario/ }).getAttribute("href")).toBe(enlace);

      // El cliente, en el teléfono: escribe, escoge, y se guarda solo.
      await cel.goto(enlace);
      await cel.getByRole("heading", { name: "Ficha de tu marca" }).waitFor({ timeout: 30_000 });
      await cel.getByLabel(/Rubro o industria/).fill("Óptica de barrio");
      await cel.getByRole("radio", { name: "Mixto o parejo" }).check();
      await cel.getByText("Guardado", { exact: true }).waitFor({ timeout: 20_000 });
      await cel.getByLabel(/El problema más grande de tu público/).fill("Compran lentes baratos que les dan dolor de cabeza");
      await cel.getByLabel(/Rango de edad/).click();
      await cel.getByText("Guardado", { exact: true }).waitFor({ timeout: 20_000 });
      // Nada se sale de la pantalla del teléfono.
      expect(await cel.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);

      // «Otro día»: recargar trae lo escrito.
      await cel.reload();
      await cel.getByRole("heading", { name: "Ficha de tu marca" }).waitFor({ timeout: 30_000 });
      expect(await cel.getByLabel(/Rubro o industria/).inputValue()).toBe("Óptica de barrio");
      expect(await cel.getByRole("radio", { name: "Mixto o parejo" }).isChecked()).toBe(true);

      await cel.getByRole("button", { name: "Enviar mi ficha" }).click();
      await cel.getByText(/¡Gracias! Recibimos tu ficha/).waitFor({ timeout: 20_000 });
      await noEnBlanco(cel);

      // La agencia lo ve «Por revisar» (llega por el socket) con lo que escribió, y lo marca revisado.
      await zona.getByText("Por revisar", { exact: true }).waitFor({ timeout: 30_000 });
      await zona.getByText("Óptica de barrio").waitFor();
      await zona.getByRole("button", { name: "Marcar como revisado" }).click();
      await zona.getByText("Revisado", { exact: true }).waitFor({ timeout: 20_000 });
      await noEnBlanco(pagina);
      expect(errores, errores.join("\n")).toEqual([]);
      expect(erroresCel, erroresCel.join("\n")).toEqual([]);
    } finally {
      await contexto.close();
      await telefono.close();
    }
  }, 150_000);

  it("«Ver el mes» → Feed y el panel → Publicar: la publicación se ve ENTERA en el teléfono y en una laptop (Juan, 25-nov)", async () => {
    // La imagen iba siempre al ancho del teléfono de la vista previa y se salía de la pantalla por abajo: había que achicar
    // el navegador, y en el celular no se podía. Ahora el teléfono es tan ancho como deje caber la imagen entera.
    const CLI = "c0ffee00-0000-4000-8000-0000000000ee";
    const CAL = "c0ffee00-0000-4000-8000-0000000000ef";
    const hoy = fechaEnZona();
    const [ano, mes] = hoy.split("-").map(Number);
    await espacio.d1(`insert into clients (id, owner_id, name, industry) values ('${CLI}', '${ANA.id}', 'Cliente Feed', 'Muebles');`);
    // Una imagen 4:5 de verdad (1080×1350, un PNG pequeño de un color) subida con la sesión de la página.
    const subir = async (pagina) => pagina.evaluate(async (cli) => {
      const c = document.createElement("canvas");
      c.width = 1080; c.height = 1350;
      c.getContext("2d").fillRect(0, 0, 1080, 1350);
      const blob = await new Promise((ok) => c.toBlob(ok, "image/png"));
      const f = new FormData();
      f.append("archivo", new File([blob], "feed.png", { type: "image/png" })); f.append("clientId", cli); f.append("carpeta", "posts");
      return (await (await fetch("/api/media", { method: "POST", body: f })).json()).clave;
    }, CLI);

    const entrar = async (vista) => {
      const contexto = await navegador.newContext({ viewport: vista, locale: "es-PA", ...(vista.width < 500 ? { isMobile: true, hasTouch: true } : {}) });
      const pagina = await contexto.newPage();
      await pagina.goto(`${espacio.base}/`);
      await pagina.getByLabel("Correo").fill(ANA.email);
      await pagina.getByLabel("Contraseña").fill("contrasena-de-prueba-larga");
      await pagina.getByRole("button", { name: /Entrar/ }).click();
      await pagina.getByRole("navigation").first().waitFor({ timeout: 20_000 });
      return { contexto, pagina };
    };
    // El teléfono entero (de su cabecera al final de la imagen) dentro de lo que se ve del contenedor que se desplaza.
    const entera = (pagina) => pagina.locator(".vista-red-telefono").first().evaluate((tel) => {
      const medio = tel.querySelector(".vista-red-medio").getBoundingClientRect();
      let cont = tel.parentElement;
      while (cont && !/(auto|scroll)/.test(getComputedStyle(cont).overflowY)) cont = cont.parentElement;
      const caja = cont.getBoundingClientRect();
      return { arriba: tel.getBoundingClientRect().top - caja.top, abajo: caja.bottom - medio.bottom, alto: medio.height };
    });

    const primera = await entrar({ width: 1366, height: 768 });
    const clave = await subir(primera.pagina);
    await primera.contexto.close();
    const posts = [{ id: "pf1", format: "post", status: "approved", title: "Feed 4:5", descripcion: "Texto", publishTime: "09:00", medios: [{ src: `/api/media/${clave}`, tipo: "imagen", ancho: 1080, alto: 1350 }] }];
    await espacio.d1(`insert into calendars (id, client_id, owner_id, month, year, days) values ('${CAL}', '${CLI}', '${ANA.id}', ${mes - 1}, ${ano}, '${JSON.stringify([{ date: hoy, posts }])}');`);

    for (const vista of [{ width: 390, height: 844 }, { width: 1366, height: 768 }]) {
      const { contexto, pagina } = await entrar(vista);
      const errores = vigilar(pagina);
      try {
        await pagina.goto(`${espacio.base}/cliente/cliente-feed/${slugDeMes(ano, mes - 1)}`);
        // En el teléfono el mes abre como agenda (docs/auditoria-movil-2026-12.md): la publicación es una tarjeta del día.
        await pagina.locator("button.cal-post, .agenda-tarjeta-cuerpo").first().waitFor({ timeout: 20_000 });
        // En pantallas anchas está a la vista; en las demás, dentro de «···» (entrega 5 de interfaz).
        const verMes = pagina.getByRole("button", { name: "Ver el mes como se verá" });
        if (await verMes.isVisible()) await verMes.click();
        else {
          await pagina.getByRole("button", { name: "Más acciones" }).click();
          await pagina.getByRole("menuitem", { name: "Ver el mes como se verá" }).click();
        }
        await pagina.getByRole("tab", { name: "Feed" }).click();
        await pagina.locator(".vista-red-medio img").first().waitFor({ timeout: 20_000 });
        await pagina.waitForTimeout(500);
        const feed = await entera(pagina);
        expect(feed.abajo, `Feed a ${vista.width}px: la imagen se sale ${-feed.abajo}px por abajo`).toBeGreaterThanOrEqual(0);
        expect(feed.alto).toBeGreaterThan(200);
        await pagina.getByRole("button", { name: "Cerrar" }).last().click();

        if (vista.width > 1000) {
          await pagina.locator("button.cal-post").first().click();
          const panel = pagina.getByRole("dialog").filter({ has: pagina.getByRole("tablist", { name: "Secciones de la publicación" }) });
          await panel.getByRole("tab", { name: "Publicar" }).click();
          await panel.locator(".vista-red-medio img").first().waitFor({ timeout: 20_000 });
          await pagina.waitForTimeout(500);
          const dentro = await entera(pagina);
          expect(dentro.arriba, "el panel: la vista previa empieza arriba").toBeGreaterThanOrEqual(0);
          expect(dentro.abajo, `el panel a ${vista.width}px: la imagen se sale ${-dentro.abajo}px por abajo`).toBeGreaterThanOrEqual(0);
          // Y en Pieza, la MISMA vista previa a la derecha (Juan, 26-nov: subía el archivo e iba a Publicar a verlo).
          await panel.getByRole("tab", { name: "Pieza" }).click();
          await panel.locator(".pp-vista .vista-red-medio img").first().waitFor({ timeout: 20_000 });
          await pagina.waitForTimeout(500);
          const enPieza = await entera(pagina);
          expect(enPieza.abajo, `Pieza: la imagen se sale ${-enPieza.abajo}px por abajo`).toBeGreaterThanOrEqual(0);
        }
        expect(errores, errores.join("\n")).toEqual([]);
      } finally {
        await contexto.close();
      }
    }
  }, 180_000);

  it("«Borrar de Instagram» y «Borrar en TikTok» en lo publicado: el panel → Publicar y Producción → Publicadas (Juan, 17-dic)", async () => {
    // Instagram se borra desde la app tras confirmar en la línea; TikTok abre la red (no deja borrar desde fuera). Aquí no
    // se pulsa «Sí, borrar»: eso llamaría a Meta. El borrado de verdad lo cubre tests/migracion/borrarDeRed.test.js.
    const CLI = "c0ffee00-0000-4000-8000-0000000000d1";
    const CAL = "c0ffee00-0000-4000-8000-0000000000d2";
    const hoy = fechaEnZona();
    const [ano, mes] = hoy.split("-").map(Number);
    const posts = [{ id: "pb1", format: "post", status: "published", title: "Ya publicada", descripcion: "Texto", publishTime: "09:00", redes: ["instagram", "tiktok"] }];
    await espacio.d1(`insert into clients (id, owner_id, name, industry) values ('${CLI}', '${ANA.id}', 'Cliente Borrar', 'Muebles');`);
    await espacio.d1(`insert into calendars (id, client_id, owner_id, month, year, days) values ('${CAL}', '${CLI}', '${ANA.id}', ${mes - 1}, ${ano}, '${JSON.stringify([{ date: hoy, posts }])}');`);
    await espacio.d1(`insert into cuentas_sociales (id, owner_id, red, externo_id, client_id, usuario, token_cifrado) values ('igb', '${ANA.id}', 'instagram', 'IGB', '${CLI}', 'clienteborrar', 'x');`);
    await espacio.d1(`insert into cuentas_sociales (id, owner_id, red, externo_id, client_id, usuario, datos) values ('ttb', '${ANA.id}', 'tiktok', 'TTB', '${CLI}', 'clienteborrar.tt', '{"via":"postpeer"}');`);
    const ya = new Date().toJSON();
    await espacio.d1(`insert into publicaciones_programadas (id, owner_id, client_id, calendar_id, post_id, red, cuenta_id, programada_para, estado, externo_id, enlace, carga, publicada_at)
      values ('fb-ig', '${ANA.id}', '${CLI}', '${CAL}', 'pb1', 'instagram', 'igb', '${ya}', 'publicada', '17900000000000009', 'https://www.instagram.com/p/x/', '{"post":{"title":"Ya publicada"}}', '${ya}'),
             ('fb-tt', '${ANA.id}', '${CLI}', '${CAL}', 'pb1', 'tiktok', 'ttb', '${ya}', 'publicada', 'pp-9', '', '{"post":{"title":"Ya publicada"},"postpeer":{}}', '${ya}');`);

    const contexto = await navegador.newContext({ viewport: { width: 1366, height: 900 }, locale: "es-PA", deviceScaleFactor: 2 });
    const pagina = await contexto.newPage();
    const errores = vigilar(pagina);
    const captura = (nombre) => (process.env.CAPTURAS ? pagina.screenshot({ path: `${process.env.CAPTURAS}/${nombre}.png` }) : null);
    try {
      await pagina.goto(`${espacio.base}/`);
      await pagina.getByLabel("Correo").fill(ANA.email);
      await pagina.getByLabel("Contraseña").fill("contrasena-de-prueba-larga");
      await pagina.getByRole("button", { name: /Entrar/ }).click();
      await pagina.getByRole("navigation").first().waitFor({ timeout: 20_000 });

      // El panel de la publicación → Publicar.
      await pagina.goto(`${espacio.base}/cliente/cliente-borrar/${slugDeMes(ano, mes - 1)}`);
      await pagina.locator("button.cal-post").first().click();
      const panel = pagina.getByRole("dialog").filter({ has: pagina.getByRole("tablist", { name: "Secciones de la publicación" }) });
      await panel.getByRole("tab", { name: "Publicar" }).click();
      const boton = panel.getByRole("button", { name: "Borrar de Instagram" });
      await boton.waitFor({ timeout: 20_000 });
      const tiktok = panel.getByRole("link", { name: /Borrar en TikTok/ });
      expect(await tiktok.getAttribute("href")).toBe("https://www.tiktok.com/@clienteborrar.tt");
      await captura("borrar-panel");
      await boton.click();
      await panel.getByText("¿Borrar la publicación de Instagram? No se puede deshacer.").waitFor();
      await panel.getByRole("button", { name: "Sí, borrar" }).waitFor();
      await captura("borrar-panel-confirmar");
      await panel.getByRole("button", { name: "No", exact: true }).click();
      await boton.waitFor();
      await pagina.keyboard.press("Escape");

      // Producción → Publicadas.
      await pagina.goto(`${espacio.base}/produccion`);
      await pagina.getByRole("tab", { name: /Publicadas/ }).click();
      await pagina.getByRole("button", { name: "Borrar de Instagram" }).waitFor({ timeout: 20_000 });
      expect(await pagina.getByRole("link", { name: /Borrar en TikTok/ }).getAttribute("href")).toBe("https://www.tiktok.com/@clienteborrar.tt");
      await captura("borrar-produccion");
      expect(errores, errores.join("\n")).toEqual([]);
    } finally {
      await contexto.close();
    }
  }, 120_000);

  it("Galería en el TELÉFONO: «Descargar» baja la imagen (Juan, 24-nov: «desde el celular no puedo descargar»)", async () => {
    // Chromium no tiene hoja de compartir: aquí se ve el respaldo (el archivo ya bajado, con su nombre). La hoja de iOS
    // (Guardar imagen / video) no se puede probar sin un iPhone: lib/descargar.js y su test cubren ese camino.
    const contexto = await navegador.newContext({ viewport: { width: 390, height: 844 }, locale: "es-PA", isMobile: true, hasTouch: true, acceptDownloads: true });
    const pagina = await contexto.newPage();
    const errores = vigilar(pagina);
    try {
      await pagina.goto(`${espacio.base}/`);
      await pagina.getByLabel("Correo").fill(ANA.email);
      await pagina.getByLabel("Contraseña").fill("contrasena-de-prueba-larga");
      await pagina.getByRole("button", { name: /Entrar/ }).click();
      await pagina.getByRole("navigation").first().waitFor({ timeout: 20_000 });
      expect(await pagina.evaluate(() => matchMedia("(pointer: coarse)").matches), "el teléfono emulado tiene que ser táctil").toBe(true);

      // Una imagen de verdad en R2 (por la API, con la sesión de la página) y su fila en la galería.
      // Desde la página: la cookie de sesión es Secure y el contexto de peticiones de Playwright no la manda por http.
      const PNG = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";
      const subida = await pagina.evaluate(async ({ b64, clientId }) => {
        const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
        const form = new FormData();
        form.append("archivo", new File([bytes], "prueba.png", { type: "image/png" }));
        form.append("clientId", clientId);
        form.append("carpeta", "estudio");
        const r = await fetch("/api/media", { method: "POST", body: form, credentials: "same-origin" });
        return { estado: r.status, cuerpo: await r.json() };
      }, { b64: PNG, clientId: CLIENTE.id });
      expect(subida.estado, JSON.stringify(subida.cuerpo)).toBe(201);
      const { clave } = subida.cuerpo;
      const png = Buffer.from(PNG, "base64");
      await espacio.d1(
        `insert into estudio_archivos (id, owner_id, client_id, clave, tipo, mime, ancho, alto, bytes, prompt, origen, subido)
         values ('arch-descarga-1', '${ANA.id}', '${CLIENTE.id}', '${clave}', 'imagen', 'image/png', 1, 1, ${png.length}, 'Foto para descargar desde el telefono', 'subida', 1);`,
      );

      await pagina.goto(`${espacio.base}/cliente/${CLIENTE.slug}/crear/galeria`);
      await pagina.getByRole("button", { name: /Abrir: .*descargar desde el telefono/i }).click({ timeout: 30_000 });
      const dialogo = pagina.getByRole("dialog");
      const [descarga] = await Promise.all([
        pagina.waitForEvent("download", { timeout: 20_000 }),
        dialogo.getByRole("button", { name: "Descargar" }).click(),
      ]);
      expect(descarga.suggestedFilename()).toMatch(/^foto-para-descargar.*\.png$/);
      expect((await descarga.createReadStream()) !== null).toBe(true);
      // Con hoja de compartir (iOS, Android), es ella la que recibe el ARCHIVO (no un enlace): Guardar imagen / video.
      await pagina.evaluate(() => {
        navigator.canShare = () => true;
        navigator.share = async ({ files }) => { window.__compartido = files.map((f) => `${f.name}|${f.type}|${f.size}`); };
      });
      await dialogo.getByRole("button", { name: "Descargar" }).click();
      await pagina.waitForFunction(() => Array.isArray(window.__compartido), null, { timeout: 10_000 });
      const compartido = await pagina.evaluate(() => window.__compartido);
      expect(compartido).toHaveLength(1);
      expect(compartido[0]).toMatch(new RegExp(`^foto-para-descargar.*\\.png\\|image/png\\|${png.length}$`));
      await pagina.waitForTimeout(500);
      expect(errores, errores.join("\n")).toEqual([]);
    } finally {
      await contexto.close();
    }
  }, 120_000);

  it("Ajustes → Editor de video: las últimas ediciones y el manual abren sin errores, también en el teléfono", async () => {
    // El editor de video grabado en la pantalla (Fase 5): su sección en diferido, sus actas y el manual en otro chunk.
    await espacio.d1(`insert or replace into edicion_actas (id, owner_id, client_id, tipo, kit_version, manual_version, resumen, correcciones)
      values ('acta-humo', '${ANA.id}', '${CLIENTE.id}', 'persona-a-camara', '0.2.1', 0, '{"duracion":40.1,"lufs":-14}', '[{"cita":"más arriba"}]');`);
    const contexto = await navegador.newContext({ viewport: { width: 390, height: 844 }, locale: "es-PA" });
    const pagina = await contexto.newPage();
    // Ajustes pregunta por los modelos de IA, y aquí (wrangler dev sin llaves) el servidor contesta 503 a propósito: «no
    // hay ninguna llave de IA de texto». En producción hay llaves. Sólo eso se perdona.
    const errores = vigilar(pagina, { perdonar: [/status of 503.*\/api\/ia\/modelos/] });
    try {
      await pagina.goto(`${espacio.base}/`);
      await pagina.getByLabel("Correo").fill(ANA.email);
      await pagina.getByLabel("Contraseña").fill("contrasena-de-prueba-larga");
      await pagina.getByRole("button", { name: /Entrar/ }).click();
      await pagina.getByRole("navigation").first().waitFor({ timeout: 20_000 });

      await pagina.goto(`${espacio.base}/ajustes#editor-video`);
      const seccion = pagina.locator("#editor-video");
      await seccion.getByRole("heading", { name: "Editor de video" }).waitFor({ timeout: 30_000 });
      await seccion.getByText(/Kit de edición v\d/).waitFor({ timeout: 30_000 });
      await seccion.getByText(CLIENTE.nombre).first().waitFor({ timeout: 30_000 });
      await seccion.getByText(/1 corrección de la persona/).waitFor();
      await seccion.getByText(/El manual del editor/).click();
      await seccion.getByText("Lo común a todo video").first().waitFor({ timeout: 30_000 });
      await noEnBlanco(pagina);
      await pagina.waitForTimeout(500);
      expect(errores, errores.join("\n")).toEqual([]);
    } finally {
      await contexto.close();
    }
  }, 120_000);

  it("Marca → Kit y voz: crear, editar y quitar un estilo de edición, en el teléfono", async () => {
    const contexto = await navegador.newContext({ viewport: { width: 390, height: 844 }, locale: "es-PA" });
    const pagina = await contexto.newPage();
    const errores = vigilar(pagina);
    try {
      await pagina.goto(`${espacio.base}/`);
      await pagina.getByLabel("Correo").fill(ANA.email);
      await pagina.getByLabel("Contraseña").fill("contrasena-de-prueba-larga");
      await pagina.getByRole("button", { name: /Entrar/ }).click();
      await pagina.getByRole("navigation").first().waitFor({ timeout: 20_000 });

      await pagina.goto(`${espacio.base}/cliente/${CLIENTE.slug}/marca/estilos`);
      const zona = pagina.getByRole("region", { name: "Estilos de edición" });
      await zona.getByRole("button", { name: /Nuevo estilo de edición/ }).click({ timeout: 30_000 });
      const forma = zona.getByRole("form", { name: "Nuevo estilo de edición" });
      await forma.getByLabel("Nombre").fill("Humo en obra");
      await forma.getByLabel(/El texto gigante DETRÁS/).fill("el gancho, en el cielo");
      await forma.getByLabel("Plano abierto (×)").fill("1,13");
      // Las variantes del kit (la parte 3 de «variedad»): cómo se ve cada pieza en todos los videos de la marca.
      await forma.getByLabel("Transición", { exact: true }).selectOption("glitch");
      await forma.getByLabel("Entrada de texto", { exact: true }).selectOption("maquina");
      await forma.getByRole("button", { name: "Guardar el estilo" }).click();
      await zona.getByText("Humo en obra").waitFor({ timeout: 20_000 });
      await zona.getByText(/Cámara: abierto 1.13×/).waitFor();
      await zona.getByText(/Variantes del kit: transicion «glitch», entrada «maquina»/).waitFor();

      await zona.getByRole("button", { name: "Editar" }).click();
      await zona.getByRole("form", { name: /Editar el estilo/ }).getByLabel("El ritmo").fill("alterno en cada corte");
      await zona.getByRole("button", { name: "Guardar el estilo" }).click();
      await zona.getByText(/Ritmo: alterno en cada corte/).waitFor({ timeout: 20_000 });

      await zona.getByRole("button", { name: "Quitar el estilo Humo en obra" }).click();
      await zona.getByRole("button", { name: "Sí, quitarlo" }).click();
      await zona.getByText(/Ninguno todavía/).waitFor({ timeout: 20_000 });
      await noEnBlanco(pagina);
      expect(errores, errores.join("\n")).toEqual([]);
    } finally {
      await contexto.close();
    }
  }, 120_000);

  it("Las propuestas de lo que aprende el editor: aceptar una en Ajustes y rechazar otra en Kit y voz", async () => {
    await espacio.d1(`insert or replace into edicion_actas (id, owner_id, client_id, tipo, kit_version, resumen, correcciones)
      values ('acta-prop', '${ANA.id}', '${CLIENTE.id}', 'persona-a-camara', '0.2.1', '{}', '[]');`);
    await espacio.d1(`insert or replace into edicion_propuestas (id, owner_id, client_id, acta_id, destino, parte, operacion, antes, texto, cita)
      values ('pe-humo-general', '${ANA.id}', null, 'acta-prop', 'manual', 'tipos.persona-a-camara', 'anadir', '', 'Nunca modo celular si el video no lo tiene.', 'eso pasa en todos los videos'),
             ('pe-humo-marca', '${ANA.id}', '${CLIENTE.id}', 'acta-prop', 'estilo', 'notas', 'anadir', '', 'Los textos más arriba.', 'pudieron quedar más arriba');`);
    const contexto = await navegador.newContext({ viewport: { width: 390, height: 844 }, locale: "es-PA" });
    const pagina = await contexto.newPage();
    const errores = vigilar(pagina, { perdonar: [/status of 503.*\/api\/ia\/modelos/] });
    try {
      await pagina.goto(`${espacio.base}/`);
      await pagina.getByLabel("Correo").fill(ANA.email);
      await pagina.getByLabel("Contraseña").fill("contrasena-de-prueba-larga");
      await pagina.getByRole("button", { name: /Entrar/ }).click();
      await pagina.getByRole("navigation").first().waitFor({ timeout: 20_000 });

      await pagina.goto(`${espacio.base}/ajustes#editor-video`);
      const manual = pagina.getByRole("group", { name: /propone aprender para el manual/ });
      await manual.getByText("Nunca modo celular si el video no lo tiene.").waitFor({ timeout: 30_000 });
      await manual.getByRole("button", { name: /^Aceptar/ }).click();
      await manual.getByText(/el manual pasa a la versión \d+/).waitFor({ timeout: 20_000 });

      await pagina.goto(`${espacio.base}/cliente/${CLIENTE.slug}/marca/estilos`);
      const marca = pagina.getByRole("group", { name: /propone aprender para su estilo/ });
      await marca.getByText("Los textos más arriba.").waitFor({ timeout: 30_000 });
      await marca.getByRole("button", { name: /^Rechazar/ }).click();
      await marca.getByText(/Rechazada: no se volverá a proponer/).waitFor({ timeout: 20_000 });
      await marca.getByText("Los textos más arriba.").waitFor({ state: "detached", timeout: 20_000 });
      await noEnBlanco(pagina);
      expect(errores, errores.join("\n")).toEqual([]);
    } finally {
      await contexto.close();
    }
  }, 120_000);

  it("/aprobar en el TELÉFONO: la publicación se ve entera, sin barras que la tapen (Juan, 26-nov)", async () => {
    // Arriba iba pegada la barra de vistas, filtros y «Revisión rápida» (~110 px) y abajo, la de enviar en tres líneas
    // (~112 px): en un iPhone, con el navegador, quedaban ~300 px para la imagen.
    const CLI = "c0ffee00-0000-4000-8000-0000000000f0";
    const CAL = "c0ffee00-0000-4000-8000-0000000000f1";
    const T = "testigo-aprobar-telefono-0123456789";
    const hoy = fechaEnZona();
    const [ano, mes] = hoy.split("-").map(Number);
    await espacio.d1(`insert into clients (id, owner_id, name) values ('${CLI}', '${ANA.id}', 'Cliente Aprobar');`);
    // La imagen (4:5), subida con la sesión de la agencia.
    const agencia = await navegador.newContext();
    const pa = await agencia.newPage();
    await pa.goto(`${espacio.base}/`);
    await pa.getByLabel("Correo").fill(ANA.email);
    await pa.getByLabel("Contraseña").fill("contrasena-de-prueba-larga");
    await pa.getByRole("button", { name: /Entrar/ }).click();
    await pa.getByRole("navigation").first().waitFor({ timeout: 20_000 });
    const clave = await pa.evaluate(async (cli) => {
      const c = document.createElement("canvas");
      c.width = 1080; c.height = 1350;
      c.getContext("2d").fillRect(0, 0, 1080, 1350);
      const blob = await new Promise((ok) => c.toBlob(ok, "image/png"));
      const f = new FormData();
      f.append("archivo", new File([blob], "aprobar.png", { type: "image/png" })); f.append("clientId", cli); f.append("carpeta", "posts");
      return (await (await fetch("/api/media", { method: "POST", body: f })).json()).clave;
    }, CLI);
    await agencia.close();
    const posts = ["a1", "a2"].map((id, i) => ({ id, format: "post", status: "pending", title: id, descripcion: "Texto del post", publishTime: `0${9 + i}:00`, medios: [{ src: `/api/media/${clave}`, tipo: "imagen", ancho: 1080, alto: 1350 }] }));
    await espacio.d1(`insert into calendars (id, client_id, owner_id, month, year, days, share_token, share_enabled) values ('${CAL}', '${CLI}', '${ANA.id}', ${mes - 1}, ${ano}, '${JSON.stringify([{ date: hoy, posts }])}', '${T}', 1);`);

    // Un iPhone con el navegador: ~664 px de alto útiles.
    const contexto = await navegador.newContext({ viewport: { width: 390, height: 664 }, locale: "es-PA", isMobile: true, hasTouch: true });
    const pagina = await contexto.newPage();
    const errores = vigilar(pagina);
    try {
      await pagina.goto(`${espacio.base}/aprobar?t=${T}`);
      // Se ve sin presentarse: el nombre se pide al responder.
      await pagina.locator(".aprobar-post .aprobar-medio img").first().waitFor({ timeout: 20_000 });
      // Al llegar a la segunda publicación (como al bajar con el dedo), su imagen cabe entera entre arriba y la barra fija.
      const medida = await pagina.locator(".aprobar-post").nth(1).evaluate(async (post) => {
        post.scrollIntoView({ block: "start" });
        await new Promise((ok) => setTimeout(ok, 300));
        const medio = post.querySelector(".aprobar-medios").getBoundingClientRect();
        const pestanas = document.querySelector(".aprobar-barra").getBoundingClientRect();
        const fija = document.querySelector(".aprobar-fija").getBoundingClientRect();
        return { arriba: medio.top - pestanas.bottom, abajo: fija.top - medio.bottom, ancho: medio.width, barra: fija.height };
      });
      expect(medida.arriba, "nada pegado arriba tapa la imagen").toBeGreaterThanOrEqual(0);
      expect(medida.abajo, `la barra de abajo tapa ${-medida.abajo}px de la imagen`).toBeGreaterThanOrEqual(0);
      expect(medida.ancho, "de borde a borde").toBeGreaterThanOrEqual(388);
      expect(medida.barra, "la barra de abajo, una fila").toBeLessThanOrEqual(72);
      // Aprobar pregunta el nombre una vez, se puede deshacer y llega a la base.
      const primera = pagina.locator(".aprobar-post").first();
      await primera.getByRole("button", { name: /Me gusta, aprobar/ }).click();
      await pagina.getByLabel(/Tu nombre/i).fill("Cliente de prueba");
      await pagina.getByRole("button", { name: "Guardar mi respuesta" }).click();
      await pagina.getByRole("button", { name: "Deshacer" }).click();
      await primera.getByRole("button", { name: /Me gusta, aprobar/ }).click();
      const enviada = pagina.waitForResponse((r) => r.request().method() === "POST" && /aprobacion/.test(r.url()), { timeout: 15_000 });
      await primera.getByText("Aprobada", { exact: true }).waitFor();
      expect((await enviada).status()).toBe(200);
      expect(errores, errores.join("\n")).toEqual([]);
    } finally {
      await contexto.close();
    }
  }, 120_000);

  it("/aprobar abre el mes del cliente final sin sesión", async () => {
    const contexto = await navegador.newContext({ viewport: { width: 390, height: 844 }, locale: "es-PA" });
    const pagina = await contexto.newPage();
    const errores = vigilar(pagina);
    try {
      await pagina.goto(`${espacio.base}/aprobar?t=${TESTIGO}`);
      await pagina.getByText(CLIENTE.nombre).first().waitFor({ timeout: 20_000 });
      await pagina.getByText(TEXTO).first().waitFor({ timeout: 20_000 });
      await noEnBlanco(pagina);
      expect(errores, errores.join("\n")).toEqual([]);
    } finally {
      await contexto.close();
    }
  }, 120_000);

  it("Anuncios del cliente: crear un borrador, el árbol con su 3Q, el panel de una fila, Números y plan e Informes, también en el teléfono", async () => {
    // La cuenta de Meta no existe aquí (wrangler dev no sale a Meta): la revisión y la lista se contestan desde la página
    // con lo que devolvería el Worker, armado con la misma revisar() que corre en él.
    const fila = (gasto, conv) => ({ spend: String(gasto), impressions: "5000", reach: "2500", clicks: "150", ctr: "3", unique_inline_link_clicks: "100", actions: [{ action_type: ACCION_MENSAJE, value: String(conv) }] });
    const tres = (f) => ({ 30: f, 14: f, 7: f });
    const numeros = { conversacion: { objetivo: 1, equilibrio: 3, valor: 1 }, compra: { objetivo: 20, equilibrio: 40, valor: 20 } };
    // La campaña de la WEB (consejos que llevan a la acción): 420 clics, 300 llegan, 200 ven un producto, 27 agregan al
    // carrito, 9 empiezan a pagar y Meta no trae ni una compra. Un solo anuncio encendido en su conjunto.
    const web = { spend: "90", impressions: "9000", reach: "5000", clicks: "500", ctr: "3", unique_inline_link_clicks: "400", actions: Object.entries({ link_click: 420, landing_page_view: 300, view_content: 200, add_to_cart: 27, initiate_checkout: 9 }).map(([action_type, value]) => ({ action_type, value: String(value) })) };
    const revision = {
      numeros,
      negocio: { tipo: "productos", destino: "ambos" },
      kitWhatsApp: false,
      hoy: fechaEnZona(),
      pixel: { leido: true, pixeles: [{ id: "555", nombre: "Píxel humo", ultimo: null }] },
      // El aviso del píxel por evento: las compras cayeron de 80 a 20 con el mismo gasto (la alarma de caída pide 50 o
      // más la semana anterior: con menos, no dice nada).
      alertasDia: alertasDeEventosDelPixel({ web: true, semanas: {
        anterior: { eventos: { visita: 300, producto: 200, carrito: 90, pago: 85, compra: 80 }, gasto: 70 },
        actual: { eventos: { visita: 300, producto: 200, carrito: 90, pago: 85, compra: 20 }, gasto: 70 },
      } }),
      cuenta: { nombre: "Cuenta humo", externoId: "act_111", moneda: "USD", zona: "America/Panama" },
      ...revisar([{
        id: "800", nombre: "CH · Presentación · Dic", objetivo: "OUTCOME_ENGAGEMENT", estado: "ACTIVE", status: "ACTIVE", creada: "2026-10-01", i: tres(fila(60, 60)),
        conjuntos: [{ id: "901", nombre: "Intereses humo", estado: "ACTIVE", status: "ACTIVE", presupuestoDiario: 10, creada: "2026-10-01", i: tres(fila(60, 60)) }],
        anuncios: [
          { id: "902", nombre: "Gancho humo", conjuntoId: "901", estado: "ACTIVE", status: "ACTIVE", creada: "2026-10-01", i: tres(fila(20, 50)) },
          { id: "903", nombre: "Testimonio humo", conjuntoId: "901", estado: "ACTIVE", status: "ACTIVE", creada: "2026-10-01", i: tres(fila(40, 10)) },
        ],
      }, {
        id: "820", nombre: "CH · Venta · Web", objetivo: "OUTCOME_SALES", estado: "ACTIVE", status: "ACTIVE", creada: "2026-10-01", i: tres(web),
        conjuntos: [{ id: "921", nombre: "Compradores humo", estado: "ACTIVE", status: "ACTIVE", presupuestoDiario: 10, creada: "2026-10-01", i: tres(web) }],
        anuncios: [{ id: "922", nombre: "Carrusel humo", conjuntoId: "921", estado: "ACTIVE", status: "ACTIVE", creada: "2026-10-01", i: tres(web) }],
      }], { numeros, hoy: fechaEnZona(), cuenta: "act_111", destino: "ambos" }),
      // Lo que hacen las campañas frente a la ficha (lib/desajusteFicha.js). Aquí se fuerza con una ficha de «sólo
      // WhatsApp» (la de este fixture dice los dos canales) para ABRIR el aviso: 90 de 150 buscan compras en la web.
      desajuste: desajusteConLaFicha({ canales: ["whatsapp"], campanas: [
        { tipoResultado: "conversacion", ventanas: { 30: { gasto: 60 } } }, { tipoResultado: "compra", ventanas: { 30: { gasto: 90 } } },
      ] }),
      // ¿Funcionó el cambio? (lib/efectoCambio.js): hace 9 días se subió «Intereses humo» de 8 a 10 al día y el costo bajó.
      efectos: efectosDeCambios({
        cambios: [{ id: "901", accion: "presupuesto", fecha: sumarDias(fechaEnZona(), -9), nombre: "Intereses humo", antes: 8, despues: 10 }],
        campanas: [{ id: "800", nombre: "CH · Presentación · Dic", tipoResultado: "conversacion", conjuntos: [{ id: "901", nombre: "Intereses humo", ventanas: { 30: { gasto: 300, resultados: 150 }, 14: { gasto: 140, resultados: 90 }, 7: { gasto: 70, resultados: 50 } } }] }],
        hoy: fechaEnZona(), moneda: "USD",
      }),
      // Lo que el Worker añade a revisar() (worker/lib/revision3q.js): el Q1 de la cuenta y el plan del mes.
      q1Cuenta: q1DeCuenta(tres([{ ...fila(60, 60), objective: "OUTCOME_ENGAGEMENT" }]), { destino: "whatsapp", numeros }),
      presupuestoMes: { total: 300 },
      numero: { tasaCierre: 5 },
      // El plan para crecer (src/lib/planCrecer.js), con un conjunto que está para subir.
      crecer: planParaCrecer({
        campanas: [{ id: "800", nombre: "CH · Presentación · Dic", cbo: false, referencia: { ref: 1 }, conjuntos: [{ id: "901", nombre: "Intereses humo", presupuestoDiario: 10, veredicto: { id: "escalar" }, ventanas: { 7: { gasto: 60, costoPorResultado: 0.5, frecuencia: 1.4 } } }] }],
        hoy: fechaEnZona(),
      }),
    };
    const lista = {
      cuenta: { externoId: "act_111", moneda: "USD" },
      campanas: [
        { id: "800", nombre: "CH · Presentación · Dic", status: "ACTIVE", objetivo: "OUTCOME_ENGAGEMENT", presupuesto: {}, insights: fila(60, 60) },
        { id: "810", nombre: "CH · Temporada · Navidad", status: "PAUSED", estado: "PAUSED", objetivo: "OUTCOME_ENGAGEMENT", presupuesto: { diario: 6 }, insights: null },
        { id: "820", nombre: "CH · Venta · Web", status: "ACTIVE", objetivo: "OUTCOME_SALES", presupuesto: {}, insights: web },
      ],
    };
    const detalleWeb = { conjuntos: [{ id: "921", nombre: "Compradores humo", status: "ACTIVE" }], anuncios: [{ id: "922", nombre: "Carrusel humo", status: "ACTIVE", conjuntoId: "921" }] };
    const detalle = { conjuntos: [{ id: "901", nombre: "Intereses humo", status: "ACTIVE" }], anuncios: [{ id: "902", nombre: "Gancho humo", status: "ACTIVE", conjuntoId: "901" }, { id: "903", nombre: "Testimonio humo", status: "ACTIVE", conjuntoId: "901" }] };

    for (const vista of [{ width: 1366, height: 900 }, { width: 390, height: 844 }]) {
      const contexto = await navegador.newContext({ viewport: vista, locale: "es-PA" });
      const pagina = await contexto.newPage();
      // Ajustes de IA (503 sin llaves) y lo que el plan y los informes piden a Meta (sin cuenta, aquí) no son de esta prueba.
      const errores = vigilar(pagina, { perdonar: [/status of 503.*\/api\/ia\/modelos/, /status of (404|409|502|503).*\/api\/anuncios\//] });
      await pagina.route((u) => /\/api\/anuncios\/clientes\/[^/]+\/(revision|campanas)(\/\d+)?$/.test(u.pathname), (ruta) => {
        const ruta_ = new URL(ruta.request().url()).pathname;
        const cuerpo = ruta_.endsWith("/revision") ? revision : ruta_.endsWith("/campanas/820") ? detalleWeb : /\/campanas\/\d+$/.test(ruta_) ? detalle : lista;
        return ruta.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(cuerpo) });
      });
      // Pausar NO llega a ninguna parte (ni al Worker ni a Meta): se contesta aquí y se cuenta lo que se pidió.
      const pausados = [];
      await pagina.route((u) => /\/api\/anuncios\/clientes\/[^/]+\/objetos\/\d+\/pausar$/.test(u.pathname), (ruta) => {
        pausados.push(new URL(ruta.request().url()).pathname.match(/objetos\/(\d+)/)[1]);
        return ruta.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ ok: true }) });
      });
      // Anuncios → Crear: la cuenta asignada, los medios del cliente y subir uno a Meta (los borradores sí van al Worker).
      await pagina.route((u) => u.pathname === "/api/anuncios/estado", (ruta) => ruta.fulfill({
        status: 200, contentType: "application/json",
        body: JSON.stringify({ conectado: true, permisos: [], cuentas: [{ id: "x:act_111", externoId: "act_111", nombre: "Cuenta humo", moneda: "USD", zona: "America/Panama", minimoDiario: 100, clientId: CLIENTE.id }] }),
      }));
      await pagina.route((u) => /\/api\/anuncios\/clientes\/[^/]+\/medios$/.test(u.pathname), (ruta) => ruta.fulfill({
        status: 200, contentType: "application/json",
        body: JSON.stringify([
          { origen: "publicacion", clave: "clientes/x/posts/a.png", tipo: "imagen", nombre: "Sofá en la sala", texto: "El sofá que se vuelve cama.", fecha: "2026-12-12", publicada: false, src: "/favicon-32.png" },
          { origen: "estudio", clave: "clientes/x/estudio/b.png", tipo: "imagen", nombre: "Foto de estudio", texto: "", src: "/favicon-32.png" },
        ]),
      }));
      await pagina.route((u) => /\/api\/anuncios\/clientes\/[^/]+\/medio$/.test(u.pathname), (ruta) => ruta.fulfill({
        status: 201, contentType: "application/json", body: JSON.stringify({ clave: "clientes/x/posts/a.png", tipo: "imagen", hash: "h1" }),
      }));
      // Agregar un anuncio a un conjunto que ya corre (AgregarAnuncio.jsx): lo que contestaría el Worker tras leer el
      // conjunto en Meta. La revisión sólo lee; crear contesta 409 con el resumen hasta que llega `confirmado`.
      const pedidosDeAnuncio = [];
      await pagina.route((u) => /\/api\/anuncios\/clientes\/[^/]+\/conjuntos\/901\/anuncios(\/revisar)?$/.test(u.pathname), (ruta) => {
        const cuerpo = ruta.request().postDataJSON() ?? {};
        const responder = (estado, datos) => ruta.fulfill({ status: estado, contentType: "application/json", body: JSON.stringify(datos) });
        if (ruta.request().url().endsWith("/revisar")) {
          const hechos = { estadoCuenta: 1, pago: true, pagina: true, instagram: true, whatsapp: true, catalogo: [], enlaces: {} };
          const contextoConjunto = { conjunto: { id: "901", nombre: "Intereses humo", enPausa: false }, campana: { id: "800", nombre: "CH · Presentación · Dic", enPausa: false }, objetivo: "OUTCOME_ENGAGEMENT", destino: "whatsapp" };
          return responder(200, {
            contexto: { ...contextoConjunto, gasto: "10,00 $ al día", moneda: "USD" }, hoy: fechaEnZona(), hechos, puedeEncender: false,
            revision: revisionDelAnuncio({ anuncio: cuerpo.anuncio, contexto: contextoConjunto, revisados: cuerpo.revisados, moneda: "USD", hoy: fechaEnZona(), hechos }),
          });
        }
        pedidosDeAnuncio.push(cuerpo);
        if (cuerpo.confirmado !== true) {
          return responder(409, { error: "Confirma lo que se va a crear en Meta.", confirmar: { resumen: "Se crea 1 anuncio en el conjunto «Intereses humo» de la campaña «CH · Presentación · Dic», en pausa. No gasta hasta que lo enciendas.", encender: false, reemplazaA: null } });
        }
        return responder(201, { id: "9030", creativoId: "9020", nombre: "Anuncio nuevo", estado: "PAUSED", conjuntoId: "901", reemplazo: null, aviso: "«Anuncio nuevo» quedó creado en pausa en «Intereses humo». No gasta hasta que lo enciendas." });
      });
      try {
        await pagina.goto(`${espacio.base}/`);
        await pagina.getByLabel("Correo").fill(ANA.email);
        await pagina.getByLabel("Contraseña").fill("contrasena-de-prueba-larga");
        await pagina.getByRole("button", { name: /Entrar/ }).click();
        await pagina.getByRole("navigation").first().waitFor({ timeout: 20_000 });

        // Crear: un borrador que se guarda en D1 sin tocar Meta, con su pieza del calendario y su vista previa.
        const nombreBorrador = `Humo · Crear · ${vista.width}`;
        await pagina.goto(`${espacio.base}/cliente/${CLIENTE.slug}/anuncios/crear`);
        await pagina.getByRole("heading", { name: "Borradores" }).waitFor({ timeout: 30_000 });
        await pagina.getByRole("button", { name: "Nueva campaña" }).click();
        await pagina.getByLabel("Nombre de la campaña").fill(nombreBorrador, { timeout: 20_000 });
        await pagina.getByRole("button", { name: /^Anuncios\s*\d+ anuncio/ }).click();
        await pagina.getByRole("button", { name: "Calendario (aún sin publicar)" }).waitFor();
        await pagina.getByRole("button", { name: "Imagen: Sofá en la sala" }).click({ timeout: 20_000 });
        await pagina.getByText("Listo en Meta.").waitFor({ timeout: 10_000 });
        await pagina.getByRole("figure", { name: "Vista previa del anuncio" }).getByText("El sofá que se vuelve cama.").waitFor();
        await pagina.getByRole("radio", { name: /Lanzar ya/ }).waitFor();
        // El paso «Revisar»: la lista en verde, amarillo y rojo (sin Meta conectado, lo que depende de Meta queda
        // «revísalo tú») y el interruptor de los retoques de Meta.
        await pagina.getByRole("button", { name: /^Revisar\s*Verde/ }).click();
        const luces = pagina.getByRole("region", { name: "Revisión antes de publicar" });
        await luces.getByText("Lo que está escrito dentro de la imagen o del video").waitFor({ timeout: 20_000 });
        await luces.getByText(/Todavía no se puede subir a Meta|Se puede subir a Meta/).waitFor();
        await pagina.getByRole("switch", { name: "Dejar que Meta retoque los anuncios" }).waitFor();
        await noEnBlanco(pagina);
        await pagina.getByRole("button", { name: "Guardar el borrador" }).click();
        await pagina.getByText(/Borrador guardado/).waitFor({ timeout: 20_000 });
        await noEnBlanco(pagina);
        await pagina.getByRole("button", { name: /Cerrar el editor/ }).click();
        await pagina.getByText(nombreBorrador).waitFor({ timeout: 20_000 });
        await pagina.getByRole("tab", { name: /Crear.*borrador/ }).waitFor({ timeout: 20_000 });

        // La pestaña entra por el «Paso a paso» (los cinco pasos, de lo guardado) y su último paso lleva a las campañas.
        await pagina.goto(`${espacio.base}/cliente/${CLIENTE.slug}/anuncios`);
        await pagina.getByRole("heading", { name: /paso a paso/ }).waitFor({ timeout: 30_000 });
        await pagina.getByRole("heading", { name: /Los números del negocio/ }).waitFor();
        await pagina.getByText(/de 5$/).waitFor();
        await noEnBlanco(pagina);
        await pagina.getByRole("button", { name: /Ver las campañas/ }).click();
        await pagina.getByRole("button", { name: "CH · Presentación · Dic", exact: true }).waitFor({ timeout: 30_000 });
        await pagina.getByRole("button", { name: "CH · Temporada · Navidad", exact: true }).waitFor();
        await pagina.getByRole("list", { name: "El número mágico y el plan del mes" }).waitFor();
        // Lo que hacen las campañas no coincide con la ficha: se dice arriba, con su botón a los números del negocio.
        await pagina.getByText(/Las campañas y la ficha no dicen lo mismo\./).waitFor({ timeout: 20_000 });
        await pagina.getByRole("button", { name: "Revisar los números del negocio" }).first().waitFor();
        // El plan para crecer: cerrado dice cuántas hay; abierto, las fechas de las subidas, el techo y los frenos.
        const crecer = pagina.getByRole("region", { name: "Plan para crecer" });
        await crecer.getByText("1 lista para subir.").waitFor({ timeout: 20_000 });
        await crecer.getByRole("button", { name: "Ver el plan" }).click();
        await crecer.getByRole("list", { name: "Las subidas de «Intereses humo»" }).getByText("Hoy").waitFor();
        await crecer.getByRole("button", { name: /Subir a .* al día: revisar y aplicar/ }).waitFor();
        await crecer.getByRole("button", { name: "Dejar las fechas como tareas" }).waitFor();
        await crecer.getByText("Cuándo NO seguir subiendo").click();
        await crecer.getByText(/se vuelve al presupuesto anterior/).waitFor();
        await noEnBlanco(pagina);
        await crecer.getByRole("button", { name: "Ocultar" }).click();
        // Desplegar la campaña y su conjunto: aparecen los anuncios.
        await pagina.getByRole("button", { name: "Desplegar «CH · Presentación · Dic»" }).click();
        await pagina.getByRole("button", { name: "Desplegar «Intereses humo»" }).click({ timeout: 20_000 });
        await pagina.getByRole("button", { name: "Testimonio humo", exact: true }).click({ timeout: 20_000 });
        // El panel 3Q de la fila: Q1, Q2 y Q3, y se cierra.
        const panel = pagina.getByRole("dialog").filter({ has: pagina.getByRole("heading", { name: "Testimonio humo" }) });
        await panel.waitFor({ timeout: 20_000 });
        for (const q of [/Q1/, /Q2/, /Q3/]) await panel.getByRole("heading", { name: q }).waitFor();
        // En un anuncio la puerta es «Reemplazar por uno nuevo»: abre el diálogo con el viejo nombrado, y se cierra.
        await panel.getByRole("button", { name: "Reemplazar por uno nuevo" }).click();
        const reemplazar = pagina.getByRole("dialog").filter({ has: pagina.getByRole("heading", { name: "Reemplazar «Testimonio humo» por uno nuevo" }) });
        await reemplazar.getByText(/queda en pausa \(no se borra\) sólo cuando el nuevo ya existe/).waitFor({ timeout: 20_000 });
        await reemplazar.getByRole("button", { name: "Cancelar" }).click();
        await reemplazar.waitFor({ state: "detached" });
        await panel.getByRole("button", { name: "Cerrar" }).click();
        await noEnBlanco(pagina);

        // En un conjunto, «Agregar un anuncio»: la pieza, el texto, las luces, el resumen y crear EN PAUSA.
        await pagina.getByRole("button", { name: "Intereses humo", exact: true }).click();
        const panelConjunto = pagina.getByRole("dialog").filter({ has: pagina.getByRole("heading", { name: "Intereses humo", exact: true }) });
        await panelConjunto.getByRole("button", { name: "Agregar un anuncio" }).click({ timeout: 20_000 });
        const agregar = pagina.getByRole("dialog").filter({ has: pagina.getByRole("heading", { name: "Agregar un anuncio a «Intereses humo»" }) });
        await agregar.getByText(/lleva a WhatsApp/).waitFor({ timeout: 20_000 });
        await agregar.getByText(/El anuncio nace en pausa/).waitFor();
        // Vacío, la revisión lo dice en rojo y no deja crear.
        const lucesAnuncio = agregar.getByRole("region", { name: "Revisión antes de publicar" });
        await lucesAnuncio.getByText("Todavía no se puede subir a Meta.").waitFor();
        expect(await agregar.getByRole("button", { name: "Crear en pausa" }).isDisabled()).toBe(true);
        // Quien no puede lanzar no ve «Crear y encender».
        expect(await agregar.getByRole("button", { name: /Crear y encender/ }).count()).toBe(0);
        // La pieza del calendario trae su texto; a WhatsApp no se pide enlace.
        await agregar.getByRole("button", { name: "Imagen: Sofá en la sala" }).click();
        await agregar.getByText("Listo en Meta.").waitFor({ timeout: 10_000 });
        expect(await agregar.getByLabel("Texto principal").inputValue()).toBe("El sofá que se vuelve cama.");
        expect(await agregar.getByLabel("Enlace", { exact: true }).count()).toBe(0);
        await lucesAnuncio.getByText("Se puede subir a Meta.").waitFor();
        await noEnBlanco(pagina);
        await agregar.getByRole("button", { name: "Crear en pausa" }).click();
        // El resumen del servidor, antes de crear nada.
        await agregar.getByText(/Se crea 1 anuncio en el conjunto «Intereses humo».*en pausa\. No gasta hasta que lo enciendas\./).waitFor({ timeout: 10_000 });
        expect(pedidosDeAnuncio.at(-1).confirmado).toBeUndefined();
        await agregar.getByRole("button", { name: "Sí, crear en pausa" }).click();
        await agregar.getByRole("status").filter({ hasText: "quedó creado en pausa" }).waitFor({ timeout: 10_000 });
        expect(pedidosDeAnuncio.at(-1)).toMatchObject({ confirmado: true, anuncio: { texto: "El sofá que se vuelve cama.", medio: { hash: "h1" } } });
        expect(pedidosDeAnuncio.at(-1).encender).toBeUndefined();
        await agregar.getByRole("button", { name: "Listo" }).click();
        await agregar.waitFor({ state: "detached" });
        // El panel se queda con el aviso de lo creado.
        await panelConjunto.getByRole("status").filter({ hasText: "quedó creado en pausa" }).waitFor();
        await panelConjunto.getByRole("button", { name: "Cerrar" }).click();
        await noEnBlanco(pagina);

        // «Comparar anuncios»: la otra vista, una fila por anuncio encendido con dónde pierde y qué hacer. Abrir una fila
        // abre el MISMO panel 3Q, y volver al árbol lo deja como estaba.
        await pagina.getByRole("button", { name: "Comparar anuncios", exact: true }).click();
        const comparar = pagina.getByRole("region", { name: "Comparar anuncios" });
        // Tres anuncios encendidos: los dos de WhatsApp y el de la campaña de la web.
        await comparar.getByText(/^De 3 anuncios, /).waitFor({ timeout: 20_000 });
        await comparar.getByRole("table").getByRole("button", { name: "Gancho humo", exact: true }).waitFor();
        // Por qué ganó el mejor: una frase con el costo, sin inventar la duda si no se conoce su ángulo.
        const gano = comparar.getByRole("region", { name: "Por qué ganó el mejor anuncio" });
        await gano.getByText(/cada resultado|va(n)? parejo|todavía/i).first().waitFor();
        await comparar.getByLabel("Formato").selectOption("imagen");
        await comparar.getByText(/anuncios · últimos 30 días/).waitFor();
        await comparar.getByRole("table").getByRole("button", { name: "Testimonio humo", exact: true }).click();
        await panel.waitFor({ timeout: 20_000 });
        await panel.getByRole("heading", { name: /Q1/ }).waitFor();
        await panel.getByRole("button", { name: "Cerrar" }).click();
        await noEnBlanco(pagina);
        await pagina.getByRole("button", { name: "Árbol", exact: true }).click();
        await pagina.getByRole("button", { name: "Desplegar «CH · Temporada · Navidad»" }).waitFor({ timeout: 10_000 });

        // CONSEJOS QUE LLEVAN A LA ACCIÓN. La campaña de la web: su panel trae el recorrido (clic → … → compra), con el
        // paso donde se pierde más gente, y ANTES de tocar el anuncio ofrece «Revisar la página».
        await pagina.getByRole("button", { name: "Desplegar «CH · Venta · Web»" }).click();
        await pagina.getByRole("button", { name: "Desplegar «Compradores humo»" }).click({ timeout: 20_000 });
        await pagina.getByRole("button", { name: "Carrusel humo", exact: true }).click({ timeout: 20_000 });
        const panelWeb = pagina.getByRole("dialog").filter({ has: pagina.getByRole("heading", { name: "Carrusel humo" }) });
        await panelWeb.getByRole("heading", { name: "El recorrido en la web" }).waitFor({ timeout: 20_000 });
        const recorrido = panelWeb.getByRole("list", { name: /El recorrido en la web/ }).first();
        await recorrido.getByText("aquí se pierde más gente").waitFor();
        expect(await recorrido.getByRole("listitem").count()).toBe(6);
        await recorrido.getByText("sin dato").waitFor(); // la compra: Meta no la trae, y no se inventa un cero
        // Cada paso por debajo de su referencia, con SU arreglo; y las referencias son de partida, no medidas del negocio.
        const cortes = panelWeb.getByRole("list", { name: "Qué arreglar en cada paso que queda por debajo de su referencia" }).first();
        expect(await cortes.getByRole("listitem").count()).toBeGreaterThanOrEqual(2);
        await cortes.getByText(/De «.*» a «.*»: pasa el .* %, la referencia es .* %\./).first().waitFor();
        await noEnBlanco(pagina);
        await panelWeb.getByText(/De cada 100 que llegan a la página, 3 inician el pago y no hay registro de que alguno compre/).first().waitFor();
        // Ningún consejo sin paso: el de este anuncio acaba en un botón y en el enlace al Administrador de anuncios.
        await panelWeb.getByRole("link", { name: /Abrir en el Administrador de anuncios/ }).waitFor();
        await panelWeb.getByRole("button", { name: "Revisar la página" }).first().click();
        const revisarPagina = pagina.getByRole("dialog", { name: "Revisar la página antes de cambiar el anuncio" });
        await revisarPagina.waitFor({ timeout: 20_000 });
        const arreglos = revisarPagina.getByRole("list", { name: "Qué arreglar, de lo más urgente a lo menos" });
        expect(await arreglos.getByRole("listitem").count()).toBeGreaterThanOrEqual(4);
        // Lo que los datos ya señalan va arriba: el píxel registra menos compras (el aviso del día a día) y el pago es
        // donde se pierde más gente.
        await arreglos.getByRole("listitem").nth(0).getByText("El píxel registra menos compras que la semana anterior.").waitFor();
        await arreglos.getByRole("listitem").nth(0).getByRole("link", { name: /Abrir el Administrador de eventos/ }).waitFor();
        await arreglos.getByRole("listitem").nth(1).getByText("Los datos lo señalan: aquí es donde se pierde más gente.").waitFor();
        await noEnBlanco(pagina);
        await revisarPagina.getByRole("button", { name: "Listo" }).click();
        await revisarPagina.waitFor({ state: "detached" });
        await panelWeb.getByRole("button", { name: "Cerrar" }).click();
        await panelWeb.waitFor({ state: "detached" });

        // ANTES DE PAUSAR: «Carrusel humo» es el único anuncio encendido de su conjunto → pregunta; «Cancelar» no pausa.
        await pagina.getByRole("switch", { name: "Pausar anuncio «Carrusel humo»" }).click();
        const antesDePausar = pagina.getByRole("dialog", { name: "¿Pausar «Carrusel humo»?" });
        await antesDePausar.getByText("Es el único anuncio encendido de «Compradores humo»: al pausarlo, ese conjunto deja de mostrar anuncios.").waitFor({ timeout: 20_000 });
        await antesDePausar.getByRole("button", { name: "Cancelar" }).click();
        await antesDePausar.waitFor({ state: "detached" });
        expect(pausados).toEqual([]);
        expect(await pagina.getByRole("switch", { name: "Pausar anuncio «Carrusel humo»" }).getAttribute("aria-checked")).toBe("true");
        // Con «Pausarlo», sí (la petición se contesta aquí: nada llega a Meta).
        await pagina.getByRole("switch", { name: "Pausar anuncio «Carrusel humo»" }).click();
        await antesDePausar.getByRole("button", { name: "Pausarlo" }).click();
        await pagina.getByText("«Carrusel humo» quedó en pausa en Meta.").waitFor({ timeout: 20_000 });
        await antesDePausar.waitFor({ state: "detached" });
        expect(pausados).toEqual(["922"]);
        await pagina.getByRole("switch", { name: "Encender anuncio «Carrusel humo»" }).waitFor();
        // El que tiene un compañero encendido en su conjunto se pausa al momento, sin preguntar.
        await pagina.getByRole("switch", { name: "Pausar anuncio «Testimonio humo»" }).click();
        await pagina.getByText("«Testimonio humo» quedó en pausa en Meta.").waitFor({ timeout: 20_000 });
        expect(pausados).toEqual(["922", "903"]);
        expect(await pagina.getByRole("dialog").count()).toBe(0);
        // … y ahora «Gancho humo» se quedó solo en su conjunto: ése sí pregunta.
        await pagina.getByRole("switch", { name: "Pausar anuncio «Gancho humo»" }).click();
        await pagina.getByRole("dialog", { name: "¿Pausar «Gancho humo»?" }).getByRole("button", { name: "Cancelar" }).click({ timeout: 20_000 });
        expect(pausados).toEqual(["922", "903"]);
        await noEnBlanco(pagina);

        if (vista.width > 1000) {
          // «Columnas»: otro conjunto de la casa y una métrica propia con su fórmula, que llega a la tabla.
          // Hay campañas de WhatsApp y de la web a la vez: el conjunto inicial es el de todos los canales.
          await pagina.getByRole("button", { name: /Columnas: 3Q · Todos los canales/ }).click();
          let dialogo = pagina.getByRole("dialog", { name: "Columnas" });
          await dialogo.getByRole("button", { name: "Rendimiento", exact: true }).click();
          await dialogo.getByRole("button", { name: "Aplicar" }).click();
          await pagina.getByRole("columnheader", { name: "Alcance" }).waitFor({ timeout: 10_000 });
          await pagina.getByRole("button", { name: /Columnas: Rendimiento/ }).click();
          dialogo = pagina.getByRole("dialog", { name: "Columnas" });
          await dialogo.getByRole("button", { name: /Nueva métrica/ }).click();
          await dialogo.getByLabel("Nombre", { exact: true }).fill("Costo por venta real");
          await dialogo.getByLabel("Fórmula").fill("[Importe gastado] ÷ ([Conversaciones iniciadas] × [Tasa de cierre])");
          // La muestra es la primera campaña revisada, y la peor va arriba: la de la web, que no tiene conversaciones.
          await dialogo.getByText(/Así daría en «CH · Venta · Web»: .*\(le falta alguna cifra\)/).waitFor({ timeout: 10_000 });
          await dialogo.getByRole("button", { name: "Crear la métrica" }).click();
          await dialogo.getByText(/Costo por venta real» guardada/).waitFor({ timeout: 20_000 });
          await dialogo.getByRole("button", { name: "Aplicar" }).click();
          await pagina.getByRole("columnheader", { name: "Costo por venta real" }).waitFor({ timeout: 10_000 });
          // En la tabla, la de WhatsApp: 60 $ ÷ (60 conversaciones × 0,05) = 20 $ por venta.
          await pagina.getByRole("row").filter({ has: pagina.getByRole("button", { name: "CH · Presentación · Dic", exact: true }) }).getByText(/20,00/).first().waitFor({ timeout: 10_000 });
          await pagina.getByRole("button", { name: /Columnas: Rendimiento \(cambiado\)/ }).waitFor();
        }

        // La REVISIÓN 3Q (Resultados → Anuncios) con lo mismo: el aviso del píxel por evento con su paso, el recorrido de
        // la web en la campaña, «Revisar la página» antes del anuncio y la pausa que pregunta.
        const pausadosAntes = pausados.length;
        // Las ventas apuntadas (sólo para esta pantalla): 60 conversaciones y 2 ventas, con cuentas que esperan el 10 %.
        const esVentas = (u) => /\/api\/ventas\/[^/]+$/.test(u.pathname);
        await pagina.route(esVentas, (ruta) => ruta.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({
          meta: { moneda: "USD" }, semanas: [], resumen: { tasa: { tasa: 2 / 60, ventas: 2, conversaciones: 60 }, roas: 1.2, porDefecto: 0.1, costoPorVenta: 30 },
        }) }));
        await pagina.goto(`${espacio.base}/cliente/${CLIENTE.slug}/resultados/anuncios`);
        await pagina.getByRole("heading", { name: "CH · Venta · Web", exact: true }).waitFor({ timeout: 30_000 });
        await pagina.getByText(/Las campañas y la ficha no dicen lo mismo\./).waitFor();
        // ¿Funcionó el cambio de hace 9 días? Con el dato de antes y el de ahora.
        const efectos = pagina.getByRole("region", { name: /Lo que cambiaste hace una o dos semanas/ });
        await efectos.getByText(/Cambiaste el presupuesto de «Intereses humo» hace 9 días .*: va mejor\./).waitFor();
        await efectos.getByText(/antes del cambio costaba/).waitFor();
        // Muchas conversaciones y pocas ventas: el botón abre el proceso de venta por WhatsApp, no el anuncio.
        const ventas = pagina.getByRole("region", { name: "Las ventas de las últimas semanas" });
        await ventas.getByText(/Llegan conversaciones y se cierran pocas ventas\./).waitFor({ timeout: 20_000 });
        await ventas.getByRole("button", { name: /Abrir el proceso de venta por WhatsApp/ }).waitFor();
        await ventas.getByText("ajustado con tus ventas").first().waitFor();
        await noEnBlanco(pagina);
        const diaADia = pagina.getByRole("region", { name: "Lo que se ve día a día" });
        await diaADia.getByRole("heading", { name: "El píxel registró un 75 % menos de compras que la semana anterior" }).waitFor();
        await diaADia.getByRole("link", { name: /Abrir el Administrador de eventos/ }).waitFor();
        const campanaWeb = pagina.getByRole("listitem").filter({ has: pagina.getByRole("heading", { name: "CH · Venta · Web", exact: true }) }).first();
        await campanaWeb.getByText("El recorrido en la web").first().waitFor();
        await campanaWeb.getByText("aquí se pierde más gente").first().waitFor();
        await campanaWeb.getByRole("button", { name: "Revisar la página" }).first().click();
        const revisarEnRevision = pagina.getByRole("dialog", { name: "Revisar la página antes de cambiar el anuncio" });
        // Lo que el día a día ya sabe del píxel va marcado en la lista.
        await revisarEnRevision.getByText("El píxel registra menos compras que la semana anterior.").waitFor({ timeout: 20_000 });
        await revisarEnRevision.getByRole("button", { name: "Listo" }).click();
        await revisarEnRevision.waitFor({ state: "detached" });
        const carrusel = pagina.getByRole("listitem").filter({ has: pagina.getByText("Carrusel humo", { exact: true }) }).last();
        await carrusel.getByRole("button", { name: /Apagarlo desde aquí/ }).click();
        const pausarEnRevision = pagina.getByRole("dialog", { name: "¿Pausar «Carrusel humo»?" });
        await pausarEnRevision.getByText(/Es el único anuncio encendido de «Compradores humo»/).waitFor({ timeout: 20_000 });
        await pausarEnRevision.getByRole("button", { name: "Cancelar" }).click();
        await pausarEnRevision.waitFor({ state: "detached" });
        expect(pausados.length).toBe(pausadosAntes);
        await noEnBlanco(pagina);
        await ventas.getByRole("button", { name: /Abrir el proceso de venta por WhatsApp/ }).click();
        await pagina.waitForURL(new RegExp(`/cliente/${CLIENTE.slug}/marca/whatsapp$`), { timeout: 20_000 });
        await noEnBlanco(pagina);
        await pagina.unroute(esVentas);

        // «Revisar la oferta del mes» lleva al mes con `?oferta=1`: abre «Editar el mes» en Ofertas y limpia la dirección.
        await pagina.goto(`${espacio.base}/cliente/${CLIENTE.slug}/${espacio.mesSlug}?oferta=1`);
        const editarMes = pagina.getByRole("dialog", { name: "Editar el mes" });
        await editarMes.getByText(/Vienes de la revisión de anuncios/).waitFor({ timeout: 30_000 });
        expect(await editarMes.getByRole("button", { name: /Ofertas/ }).getAttribute("aria-pressed")).toBe("true");
        expect(new URL(pagina.url()).search).toBe("");
        await editarMes.getByRole("button", { name: "Cerrar" }).click();

        await pagina.goto(`${espacio.base}/cliente/${CLIENTE.slug}/anuncios/numeros`);
        await pagina.getByRole("tab", { name: /Números y plan/ }).waitFor({ timeout: 30_000 });
        // El simulador dentro del plan: se abre a demanda y dice qué falta o qué daría (sin cuenta, sin lo de Meta).
        await pagina.getByText(/Simular este presupuesto/).click({ timeout: 30_000 });
        await pagina.getByText(/Es una estimación: nada se guarda/).waitFor({ timeout: 20_000 });
        await noEnBlanco(pagina);
        await pagina.goto(`${espacio.base}/cliente/${CLIENTE.slug}/anuncios/informes`);
        await pagina.getByRole("tab", { name: /Informes/ }).waitFor({ timeout: 30_000 });
        await pagina.waitForTimeout(800);
        await noEnBlanco(pagina);

        // «Anuncios» de la agencia (la barra lateral): el resumen de todos los clientes, que lleva a la pestaña de cada uno.
        await pagina.goto(`${espacio.base}/anuncios`);
        await pagina.getByRole("tab", { name: "Resumen" }).waitFor({ timeout: 30_000 });
        await pagina.getByText(/Ningún cliente tiene cuenta publicitaria|Lo de cada uno, del repaso diario/).waitFor({ timeout: 20_000 });
        await noEnBlanco(pagina);
        expect(errores, errores.join("\n")).toEqual([]);
      } finally {
        await contexto.close();
      }
    }
  }, 180_000);

  it("Anuncios → Crear → «¿A quién no le estás hablando?»: si rinde, cuánto pesa cada persona, «para todos», las cuentas y la próxima tanda, también en el teléfono", async () => {
    // Todo sale de D1 (el Worker de verdad arma el cuadro): un estudio aprobado con dos personas, la foto de los anuncios
    // con sus resultados, los días que llevan y cuánto se leyó, 36 respuestas de la encuesta y una nota de lenguaje con
    // la duda de quien todavía no compra. Ni Meta ni la IA.
    const cuadro = { id: "c0ffee00-0000-4000-8000-0000000000cc", nombre: "Cliente Cuadro", slug: "cliente-cuadro" };
    const sql = (x) => (typeof x === "string" ? x : JSON.stringify(x)).replaceAll("'", "''");
    const hace = (dias) => fechaEnZona(new Date(Date.now() - dias * 86_400_000));
    const maletas = { publico: "Familias en apartamento", problema: "No hay donde duerman las visitas", solucion: "Se abre en un gesto" };
    const estudio = {
      aprobadoAt: "2026-11-01T00:00:00Z",
      general: {
        resumen: "Muebles en Panama.",
        perfiles: [
          { nombre: "Mamá práctica", quien: "Mamás con niños pequeños en apartamento", probo: "Un colchón inflable que amanece desinflado", dolor: "Las visitas no tienen dónde dormir", aspiracion: "Una sala ordenada que rinda" },
          { nombre: "Recién mudado", quien: "Jóvenes que alquilan su primer apartamento", dolor: "Poco presupuesto y poco espacio" },
        ],
        // Un hallazgo con la frase de un cliente, ya comprobada (lleva su fuente).
        evidencia: [{ hallazgo: "Les da pena no tener cama para las visitas", frase: "me da pena cuando llegan visitas a la casa", fuente: "material", tipo: "resena" }],
      },
      productos: { sofa: { nombre: "Sofá cama", elementos: maletas, angulos: [
        { id: "visitas", nombre: "Las visitas", problemaExterno: "No hay dónde duerman las visitas", ganchos: ["¿Dónde duermen tus visitas?"], publico: "frio" },
        { id: "espacio", nombre: "El espacio", diferencial: "Ocupa lo de un sofá normal", publico: "tibio" },
      ] } },
    };
    const enPauta = {
      v: 1, leidoAt: new Date().toISOString(), cuenta: "act_111", moneda: "USD", referencia: 4,
      publicaciones: { "cal1|p1": {
        calendarId: "cal1", postId: "p1", red: "instagram", activo: true, visto: fechaEnZona(),
        anuncios: [{ id: "9011", nombre: "Sofá · visitas", campana: "Presentación", creado: hace(20), d30: { gasto: 120, resultados: 40, costo: 3 } }],
        post: { fecha: hace(25), titulo: "¿Dónde duermen?", angulo: "visitas", productoId: "sofa", perfil: "Mamá práctica" },
      } },
      externos: [],
      sinPublicacion: { nuevo: 1, otra: 0, sinDato: 0, lista: [{ id: "9021", nombre: "Oferta de fin de año", campana: "Evaluación", tipo: "nuevo", gasto30: 30, resultados30: 6, creado: hace(10) }] },
      leidos: { anuncios: 2, gasto30: 150 },
    };
    const respuestas = [
      ...Array.from({ length: 24 }, (_, i) => ({ problema: `Las visitas dormían en el piso de la sala con los niños, caso ${i}` })),
      ...Array.from({ length: 12 }, (_, i) => ({ problema: `Con poco presupuesto alquilé mi primer apartamento, caso ${i}` })),
    ];
    const nota = "## Sus dudas y objeciones · 4 menciones\n- «no sé si el presupuesto me alcanza para alquilar el primer apartamento» (4)\n";
    for (const tabla of ["voz_cliente", "cerebro_notas", "anuncios_clientes", "mercado_clientes"]) await espacio.d1(`delete from ${tabla} where client_id = '${cuadro.id}';`);
    await espacio.d1(`delete from clients where id = '${cuadro.id}';`);
    await espacio.d1(`insert into clients (id, owner_id, name, industry) values ('${cuadro.id}', '${ANA.id}', '${cuadro.nombre}', 'Muebles');`);
    await espacio.d1(`insert into mercado_clientes (id, client_id, owner_id, catalogo, estudio) values ('m-cuadro', '${cuadro.id}', '${ANA.id}', '${sql([{ id: "sofa", nombre: "Sofá cama", precio: "$450", activo: true }])}', '${sql(estudio)}');`);
    await espacio.d1(`insert into anuncios_clientes (id, owner_id, client_id, en_pauta) values ('ac-cuadro', '${ANA.id}', '${cuadro.id}', '${sql(enPauta)}');`);
    await espacio.d1(`insert into voz_cliente (id, owner_id, client_id, respuestas, nombre, permiso, producto) values ${respuestas.map((r, i) => `('vz-${i}', '${ANA.id}', '${cuadro.id}', '${sql(r)}', '', 0, '')`).join(", ")};`);
    await espacio.d1(`insert into cerebro_notas (id, owner_id, client_id, ruta, titulo, texto, tipo) values ('n-cuadro', '${ANA.id}', '${cuadro.id}', 'lenguaje-del-cliente', 'Lenguaje del cliente', '${sql(nota)}', 'nota');`);

    for (const vista of [{ width: 1366, height: 900 }, { width: 390, height: 844 }]) {
      const ancha = vista.width >= 720;
      const contexto = await navegador.newContext({ viewport: vista, locale: "es-PA" });
      const pagina = await contexto.newPage();
      // Sin cuenta publicitaria ni llaves de IA aquí: lo que la pantalla pide a Meta por otros bloques no es de esta prueba.
      const errores = vigilar(pagina, { perdonar: [/status of 503.*\/api\/ia\/modelos/, /status of (404|409|502|503).*\/api\/anuncios\//] });
      try {
        await pagina.goto(`${espacio.base}/`);
        await pagina.getByLabel("Correo").fill(ANA.email);
        await pagina.getByLabel("Contraseña").fill("contrasena-de-prueba-larga");
        await pagina.getByRole("button", { name: /Entrar/ }).click();
        await pagina.getByRole("navigation").first().waitFor({ timeout: 20_000 });
        await pagina.goto(`${espacio.base}/cliente/${cuadro.slug}/anuncios/crear`);
        const bloque = pagina.getByRole("region", { name: "¿A quién no le estás hablando?" });
        await bloque.getByRole("heading", { name: /A quién no le estás hablando \(\d+ huecos?\)/ }).waitFor({ timeout: 30_000 });

        // La casilla con 40 resultados en 20 días, por debajo del número mágico: rinde (y sólo ésa va en verde).
        const casillas = ancha ? bloque.getByRole("table") : bloque.locator(".cuadro-movil");
        await casillas.getByText(/^Rinde: .*3[.,]00.* por resultado$/).waitFor();
        // Cuánto pesa cada persona, como estimación; y la diferencia con su parte del gasto.
        await bloque.getByText(/El peso de cada una es una estimación por las palabras que comparten/).waitFor();

        // El anuncio que no dice a quién le habla: se marca «para todos» a mano. Pasa a su fila y deja de estar sin asignar.
        if (ancha) {
          await bloque.getByRole("heading", { name: "Sin asignar (1)" }).waitFor();
          await bloque.getByLabel("Persona").selectOption({ label: "Para todos (a nadie en particular)" });
          await bloque.getByText("Guardado.").waitFor({ timeout: 20_000 });
        }
        await bloque.getByRole("heading", { name: "Sin asignar (0)" }).waitFor({ timeout: 20_000 });
        if (ancha) await bloque.getByRole("rowheader", { name: /^Para todos/ }).getByText(/1 anuncio · .*30[.,]00.* · 20 % del gasto/).waitFor();
        else await bloque.getByRole("region", { name: "Para todos" }).getByText(/1 anuncio · .*30[.,]00.* · 20 % del gasto/).waitFor();
        // Las cuentas: casillas + para todos + sin asignar = lo leído.
        await bloque.getByText(/^Gasto leído en 30 días: .*150[.,]00.* = .*120[.,]00.* en las casillas, .*30[.,]00.* para todos y .*0[.,]00.* sin asignar\.$/).waitFor();

        // «Recién mudado»: pesa un tercio y no recibe nada. Desatendida, con las tres cosas descartadas (plegadas).
        const mudado = bloque.locator(".cuadro-persona").filter({ has: pagina.getByRole("heading", { name: "Recién mudado" }) });
        await mudado.getByText(/Desatendida: no le habla ningún anuncio\./).waitFor({ timeout: 20_000 });
        await mudado.getByText("Las tres cosas que se descartan antes").click();
        await mudado.getByText(/No consta que ya se haya probado/).last().waitFor();
        await mudado.getByText(/Hay datos de sobra/).last().waitFor();
        const mama = bloque.locator(".cuadro-persona").filter({ has: pagina.getByRole("heading", { name: "Mamá práctica" }) });
        await mama.getByText(/^Rinde: 40 resultados a /).waitFor();

        // La próxima tanda, en piezas: 4 para la desatendida, 4 para la que rinde y 2 de prueba.
        const tanda = bloque.getByRole("region", { name: /Cómo repartir la próxima tanda \(de cada 10 piezas nuevas\)/ });
        await tanda.getByText(/4 piezas para «Recién mudado», la desatendida/).waitFor();
        await tanda.getByText(/4 piezas para «Mamá práctica», la que rinde/).waitFor();
        await tanda.getByText(/2 piezas de prueba/).waitFor();

        // El estudio de donde salen las personas (Marca → Cerebro): lo que probó antes cada una y en qué frase se apoya.
        if (ancha) {
          await pagina.goto(`${espacio.base}/cliente/${cuadro.slug}/marca/cerebro`);
          await pagina.getByRole("button", { name: "Realizar estudio de mercado" }).first().click({ timeout: 30_000 });
          const estudioAbierto = pagina.getByRole("dialog");
          await estudioAbierto.getByText("Qué probó antes").first().waitFor({ timeout: 20_000 });
          await estudioAbierto.getByText("Un colchón inflable que amanece desinflado").waitFor();
          await estudioAbierto.getByText("En qué se apoya (1 frase de sus clientes)").click();
          await estudioAbierto.getByText(/«me da pena cuando llegan visitas a la casa»/).waitFor();
          await estudioAbierto.getByText(/reseña · material que aportó la agencia/).waitFor();
        }

        // Nada se sale de la pantalla en el teléfono.
        if (!ancha) {
          const sobra = await pagina.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
          expect(sobra, "el cuadro desborda el ancho del teléfono").toBeLessThanOrEqual(1);
        }
        await noEnBlanco(pagina);
        expect(errores, errores.join("\n")).toEqual([]);
      } finally {
        await contexto.close();
      }
    }
  }, 180_000);

  it("un NEGOCIO en el teléfono: el mes arriba, sus cuatro pestañas, el panel corto y nada vacío guardado (entrega 6)", async () => {
    // La empresa la da de alta Ana (lleva la plataforma) y el dueño abre su cuenta por el enlace.
    await espacio.entrar(ANA);
    const { testigo } = await (await espacio.api(ANA, "/api/plataforma/altas", { method: "POST", body: JSON.stringify({ empresa: "Tacos Humo", credito: 5 }) })).json();
    const alta = await fetch(`${espacio.base}/api/invitacion/${testigo}`, {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ email: "tacos-humo@prueba.local", password: "una-clave-larga-9", nombre: "Memo" }),
    });
    expect(alta.status).toBe(201);
    const contexto = await navegador.newContext({ viewport: { width: 390, height: 844 }, locale: "es-PA", isMobile: true, hasTouch: true });
    const pagina = await contexto.newPage();
    pagina.setDefaultTimeout(20_000);
    const errores = vigilar(pagina);
    const mios = async () => {
      // Desde la página: la galleta es segura y fuera de ella no viaja por http.
      const j = await pagina.evaluate(async () => (await fetch("/api/espacio")).json());
      return j.calendars.flatMap((c) => c.days ?? []).flatMap((d) => d.posts ?? []).length;
    };
    try {
      const casa = `${espacio.base}/cliente/tacos-humo`;
      await pagina.goto(`${espacio.base}/`);
      await pagina.getByLabel("Correo").fill("tacos-humo@prueba.local");
      await pagina.getByLabel("Contraseña").fill("una-clave-larga-9");
      await pagina.getByRole("button", { name: /Entrar/ }).click();
      await pagina.getByRole("navigation").first().waitFor();
      await pagina.goto(casa);
      // En el teléfono el mes es una AGENDA (docs/auditoria-movil-2026-12.md): el día de hoy con su «Añadir publicación».
      const mas = pagina.locator(".agenda-anadir").first();
      await mas.waitFor();
      const tarjeta = pagina.locator(".agenda-tarjeta-cuerpo").first();
      // «Eliminar» va, con su nombre, en el «···» del pie del panel.
      const eliminar = async () => {
        await panel.getByRole("button", { name: "Más de esta publicación" }).click();
        await pagina.getByRole("menuitem", { name: /Eliminar/ }).click();
      };
      // El día se ve sin bajar: antes el mes empezaba a dos pantallas (1.963 px).
      expect((await mas.boundingBox()).y).toBeLessThan(600);
      for (const t of ["Calendario", "Crear", "Mi marca", "Resultados"]) await pagina.getByRole("button", { name: t, exact: true }).or(pagina.getByRole("tab", { name: t, exact: true })).or(pagina.getByRole("link", { name: t, exact: true })).first().waitFor();
      expect(await pagina.getByRole("button", { name: /Enviar al cliente|Preparar el mes/ }).count()).toBe(0);

      const panel = pagina.getByRole("dialog").filter({ has: pagina.getByRole("tablist", { name: "Secciones de la publicación" }) });
      const nueva = async () => {
        await mas.click();
        await pagina.getByRole("button", { name: /Tengo una idea/ }).click();
        await panel.waitFor();
      };
      // La primera crea el mes (hace falta dónde escribir); con el mes creado, una abierta y abandonada no se guarda.
      await nueva();
      await panel.getByRole("textbox", { name: "¿De qué va?" }).fill("Los tacos del viernes");
      expect(await panel.getByText("¿Qué aprueba el cliente?").count()).toBe(0);
      // En el teléfono el botón del pie es «lo que sigue»: con la idea escrita lleva a la pieza, y ahí es «Guardar cambios».
      await panel.getByRole("button", { name: /^Sigue:/ }).click();
      await panel.getByRole("button", { name: "Guardar cambios" }).click();
      await pagina.waitForTimeout(2500);
      const antes = await mios();
      expect(antes).toBe(1);
      await nueva();
      await pagina.goto(casa);
      await tarjeta.waitFor();
      await pagina.waitForTimeout(1200);
      expect(await mios()).toBe(antes);

      // Eliminar ya no pregunta (sin nada programado): la quita y ofrece «Deshacer», que la devuelve.
      await tarjeta.click();
      await panel.waitFor();
      expect(await pagina.getByRole("alertdialog").count()).toBe(0);
      await eliminar();
      await pagina.getByRole("button", { name: "Deshacer" }).click();
      await tarjeta.waitFor();
      await pagina.waitForTimeout(2500);
      expect(await mios()).toBe(1);
      await tarjeta.click();
      await panel.waitFor();
      await eliminar();
      await pagina.waitForTimeout(2500);
      expect(await mios()).toBe(0);

      // Sus pantallas: ninguna se sale por los lados ni habla como la agencia.
      for (const ruta of ["/marca", "/marca/estilos", "/marca/sonido", "/marca/negocio", "/marca/cerebro", "/crear", "/crear/a-mano", "/resultados"]) {
        await pagina.goto(casa + ruta);
        await pagina.waitForTimeout(1200);
        await noEnBlanco(pagina);
        const { ancho, texto } = await pagina.evaluate(() => ({ ancho: document.documentElement.scrollWidth, texto: document.body.innerText }));
        expect(ancho, ruta).toBeLessThanOrEqual(390);
        expect(texto, ruta).not.toMatch(/[Ee]ste cliente|_API_KEY|GitHub|Ajustes → Integraciones|7 maletas|Número mágico/);
      }
      expect(errores, errores.join("\n")).toEqual([]);
    } finally {
      await contexto.close();
    }
  }, 180_000);
});
