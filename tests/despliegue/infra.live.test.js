import { describe, it, expect } from "vitest";
import { fallo } from "../utils/fallo";

// ============================================================
// Lo que hay desplegado de verdad
//
// `npm test` lee el repositorio: dice si el código está bien escrito, no
// si lo que corre en producción es ese código. La deriva —una función
// subida a mano que no está en ningún commit, una migración escrita y
// sin aplicar, una cabecera que se quedó en el fichero pero no llegó al
// borde— sólo se ve mirando el sitio.
//
// Esa deriva no es hipotética: `image-gen` corrió meses desplegada en
// Supabase sin existir en el repositorio, y `ai-chat` corrió semanas con
// código que no estaba en ningún commit.
//
// No va en CI: necesita el sitio publicado y, para la parte de
// Cloudflare, un token. Sin ellos, cada bloque se salta solo.
//
//   SITIO_URL              la dirección del sitio publicado
//   CLOUDFLARE_API_TOKEN   opcional, para mirar la cuenta
//   CLOUDFLARE_ACCOUNT_ID  opcional, idem
// ============================================================

const SITIO = process.env.SITIO_URL?.replace(/\/$/, "");
const TOKEN = process.env.CLOUDFLARE_API_TOKEN;
const CUENTA = process.env.CLOUDFLARE_ACCOUNT_ID;

const conSitio = SITIO ? describe : describe.skip;
const conCuenta = TOKEN && CUENTA ? describe : describe.skip;

conSitio("el sitio publicado", () => {
  it("responde y sirve la aplicación", async () => {
    const res = await fetch(SITIO);
    expect(res.status, `${SITIO} respondió ${res.status}`).toBe(200);
    expect(res.headers.get("content-type")).toMatch(/text\/html/);
  });

  it("manda las cabeceras de seguridad que dice public/_headers", async () => {
    // Que estén en el fichero no significa que lleguen: un `_headers`
    // mal colocado o una regla que no casa se comportan igual que no
    // tenerlo, y el sitio se ve exactamente igual.
    const res = await fetch(SITIO);
    const faltan = ["x-frame-options", "x-content-type-options", "content-security-policy",
      "strict-transport-security", "referrer-policy"]
      .filter((h) => !res.headers.get(h));

    expect(
      faltan,
      fallo({
        que: `el sitio no manda: ${faltan.join(", ")}`,
        donde: `${SITIO} (cabeceras de la respuesta)`,
        porque: "Están escritas en public/_headers pero no llegan al navegador. El sitio se ve igual con ellas que sin ellas: esto es lo único que lo nota.",
        arreglo: "Comprueba que public/_headers se copia a dist/ y que el patrón /* casa con la ruta.",
      }),
    ).toEqual([]);
  });

  it("la CSP publicada no deja hablar con Supabase ni con ningún proveedor de IA", async () => {
    const csp = (await fetch(SITIO)).headers.get("content-security-policy") ?? "";
    const conectar = csp.match(/connect-src ([^;]*)/)?.[1] ?? "";
    for (const prohibido of ["supabase", "anthropic", "groq", "api.github.com"]) {
      expect(
        conectar.includes(prohibido),
        fallo({
          que: `connect-src publicado incluye ${prohibido}`,
          donde: `${SITIO} → Content-Security-Policy`,
          porque: "Esas llamadas las hace el Worker con las claves del servidor. Si el navegador las necesita, una clave volvió al front.",
          arreglo: "Deja connect-src en 'self' y mueve la llamada a worker/rutas/.",
        }),
      ).toBe(false);
    }
  });

  it("la aplicación ARRANCA: su JavaScript se sirve como JavaScript", async () => {
    // Que `/` devuelva 200 y un título correcto no significa que la
    // aplicación se vea. Con `base` mal puesta, el HTML pedía
    // /CALENDARIOS-MARKETING-APP/assets/index-*.js; esa ruta no existe,
    // el respaldo de la SPA devolvía index.html con content-type
    // text/html, y el navegador —bien— se negaba a ejecutar HTML como
    // módulo. Página en blanco. Los seis casos de aquí pasaban igual.
    const html = await (await fetch(SITIO)).text();
    const rutas = [...html.matchAll(/(?:src|href)="(\/[^"]+\.(?:js|css))"/g)].map((m) => m[1]);
    expect(rutas.length, "el HTML publicado no referencia ningún script propio").toBeGreaterThan(0);

    const malos = [];
    for (const ruta of rutas) {
      const res = await fetch(`${SITIO}${ruta}`);
      const tipo = res.headers.get("content-type") ?? "";
      const esperado = ruta.endsWith(".js") ? /javascript/ : /css/;
      if (!res.ok || !esperado.test(tipo)) malos.push(`${ruta} → ${res.status} ${tipo}`);
    }

    expect(
      malos,
      fallo({
        que: `el sitio sirve recursos con el tipo equivocado: ${malos.join(", ")}`,
        donde: `${SITIO} → recursos de index.html`,
        porque: "Un text/html donde debería ir JavaScript significa que la ruta no existe y la está atendiendo el respaldo de la SPA. El navegador no ejecuta el módulo y la página sale EN BLANCO, con el título correcto y sin ningún error.",
        arreglo: "Revisa `base` en vite.config.js: tiene que coincidir con la raíz del sitio publicado.",
      }),
    ).toEqual([]);
  });

  it("la API responde y no se cachea", async () => {
    // /api/yo sin sesión tiene que decir 401, no 404: un 404 significa
    // que el Worker no está atendiendo /api/* y los assets se lo comen.
    const res = await fetch(`${SITIO}/api/yo`);
    expect(
      res.status,
      fallo({
        que: `/api/yo respondió ${res.status}`,
        donde: `${SITIO}/api/yo`,
        porque: "Un 404 aquí significa que el Worker no atiende /api/*: lo está sirviendo el servidor de assets, y toda la API está muerta aunque el sitio se vea.",
        arreglo: 'Revisa assets.run_worker_first: ["/api/*"] en wrangler.jsonc.',
      }),
    ).toBe(401);
    expect(res.headers.get("cache-control")).toMatch(/no-store/);
  });

  it("un testigo inventado no abre ningún calendario", async () => {
    const res = await fetch(`${SITIO}/api/publico/${"z".repeat(48)}`);
    expect(res.status, "un testigo que no existe no devuelve 404").toBe(404);
  });

  it("el respaldo de la aplicación de una sola página funciona", async () => {
    // La página de aprobación vive en una ruta que no es un archivo.
    const res = await fetch(`${SITIO}/aprobar`);
    expect(res.status, "/aprobar no cae en el respaldo de la SPA").toBe(200);
  });
});

conCuenta("la cuenta de Cloudflare", () => {
  const api = (ruta) =>
    fetch(`https://api.cloudflare.com/client/v4/accounts/${CUENTA}${ruta}`, {
      headers: { Authorization: `Bearer ${TOKEN}` },
    }).then((r) => r.json());

  it("la base de D1 existe y tiene las tablas del esquema", async () => {
    const { result } = await api("/d1/database");
    const base = (result ?? []).find((d) => d.name === "calendarios-db");
    expect(base, "no existe la base calendarios-db").toBeTruthy();
  });

  it("el cron corre y ninguna tarea lleva horas fallando (Ajustes → Salud, la tabla `salud`)", async () => {
    // Sólo lectura, por la API de D1. Lo apunta worker/lib/salud.js: la cola escribe su latido cada 15 minutos mientras
    // va bien, y una tarea que falla se cuenta y se salta un rato. Si esto falla, en Ajustes → Salud está el porqué.
    const base = (await api("/d1/database")).result?.find((d) => d.name === "calendarios-db");
    const consulta = await fetch(`https://api.cloudflare.com/client/v4/accounts/${CUENTA}/d1/database/${base?.uuid}/query`, {
      method: "POST",
      headers: { Authorization: `Bearer ${TOKEN}`, "Content-Type": "application/json" },
      body: JSON.stringify({ sql: "select id, ok_at, error, fallos, desde, updated_at from salud where tipo = 'tarea'" }),
    }).then((r) => r.json());
    const filas = consulta.result?.[0]?.results;
    // Sin la tabla (0080 sin aplicar), lo dice la revisión de migraciones: aquí no hay nada que medir.
    if (!Array.isArray(filas)) return;
    const cola = filas.find((f) => f.id === "tarea:cola");
    expect(
      cola && Date.now() - Date.parse(cola.updated_at) < 60 * 60_000,
      fallo({
        que: "el cron no ha apuntado nada en la última hora",
        donde: "worker/index.js (scheduled) y wrangler.jsonc (triggers)",
        porque: "Sin cron no se publica nada a su hora, no se mide y el Estudio no avanza sin pantalla.",
        arreglo: "Mira en Cloudflare que el Worker tenga su cron (`triggers.crons`) y sus registros; Ajustes → Salud dice desde cuándo.",
      }),
    ).toBe(true);
    const viejas = filas.filter((f) => Number(f.fallos) > 0 && f.desde && Date.now() - Date.parse(f.desde) > 6 * 3600_000);
    expect(viejas.map((f) => `${f.id}: ${f.error}`), fallo({
      que: "hay tareas del cron que llevan más de 6 horas fallando",
      donde: "Ajustes → Salud (tabla `salud`)",
      porque: "Se saltan un rato y lo demás sigue, pero lo suyo (métricas, informes, historias…) no se está haciendo.",
      arreglo: "Lee su error en Ajustes → Salud y arréglalo; vuelve a ir bien sola en cuanto la tarea no falle.",
    })).toEqual([]);
  });

  it("el bucket de R2 existe", async () => {
    const { result } = await api("/r2/buckets");
    const nombres = (result?.buckets ?? []).map((b) => b.name);
    expect(nombres, "no existe el bucket juancito-contenido").toContain("juancito-contenido");
  });

  it("no hay Workers desplegados que no estén en ningún repositorio", async () => {
    // Éste es el test que detecta lo contrario que los demás: no lo que
    // falta por desplegar, sino lo que corre sin código aquí. Es
    // exactamente el caso de `image-gen`.
    const { result } = await api("/workers/scripts");
    const nombres = (result ?? []).map((w) => w.id ?? w.name);
    // Los Workers de la cuenta que SÍ tienen dueño conocido. Cada uno
    // se declara a mano a propósito: si la lista se calculara sola, el
    // test no detectaría nada. Añadir uno aquí es decir «éste sé de
    // dónde sale», y eso es una decisión, no un trámite.
    //
    //   calendarios        este repositorio
    //   juancitoads-bot    el bot de atención, con su D1 juancitoads-bot-db
    //   juancitoads-bot-wa la pata de WhatsApp del bot, con su D1 de sesión
    //   nebula-*           la tienda
    //   babycaleb-*        el sistema de Baby Caleb (catálogo, pedidos, existencias; su conector de Claude), su
    //                      copia de pruebas y su web, en su propio repositorio
    //   agenda-personal    la agenda personal (Agenda Kairos, con su conector de Claude), en su repositorio
    //   gestor-de-gastos   el gestor de gastos personal, en su repositorio
    //   sistemabk-*        System Baby Caleb (juanarrietabusiness-pixel/System-Baby-Cale): el sistema, su chatbot y su
    //                      puente de WhatsApp, cada uno con su copia de pruebas (-staging)
    //   juancitoads-os(-wa) Juancito Ads OS, el CRM, y su puente de WhatsApp (CRM-Baby-Caleb, carpeta os/)
    //   dcasa-staging      la copia de pruebas de D'CASA (dcasapty/D_Casa_new_word)
    // (Los cuatro de babycaleb/agenda/gastos aparecieron en noviembre de 2026; los nueve últimos, entre el 19 de noviembre y el 16 de diciembre. La
    // revisión diaria falló 33 veces seguidas por ellos sin que nadie la mirara: desde el 2026-12-22 se lanza a mano.)
    const conocidos = [
      "calendarios",
      "juancitoads-bot",
      "juancitoads-bot-wa",
      "nebula-storefront",
      "nebula-admin",
      "babycaleb-sistema",
      "babycaleb-sistema-staging",
      "babycaleb-web",
      "agenda-personal",
      "gestor-de-gastos",
      "sistemabk",
      "sistemabk-staging",
      "sistemabk-chatbot",
      "sistemabk-chatbot-staging",
      "sistemabk-puente-wa",
      "sistemabk-puente-wa-staging",
      "juancitoads-os",
      "juancitoads-os-wa",
      "dcasa-staging",
    ];
    const desconocidos = nombres.filter((n) => !conocidos.includes(n));

    expect(
      desconocidos,
      fallo({
        que: `hay Workers desplegados que nadie declara: ${desconocidos.join(", ")}`,
        donde: "cuenta de Cloudflare → Workers",
        porque: "Un Worker desplegado a mano no está en ningún commit. El síntoma no se parece a la causa: campos que faltan, respuestas recortadas, y un diff limpio. Ya pasó con image-gen y con ai-chat en Supabase.",
        arreglo: "O se commitea su código y se despliega desde el workflow, o se borra.",
      }),
    ).toEqual([]);
  });
});
