import { describe, it, expect, beforeAll } from "vitest";
import { readdirSync, readFileSync, statSync, existsSync } from "node:fs";
import { gzipSync } from "node:zlib";
import { join } from "node:path";
import { RAIZ } from "../utils/repo";
import { fallo } from "../utils/fallo";

// ============================================================
// Lo que de verdad descarga el navegador
//
// Este archivo NO se ejecuta con `npm test`: necesita un dist/ recién
// construido. Corre con `npm run test:bundle`, y las dos cosas juntas
// son `npm run verificar`.
//
// Aquí vivía un canario: con Supabase, `npm run build` a secas compilaba
// MEDIA aplicación —sin las VITE_*, Vite plegaba `isSupabaseEnabled` a
// false y rollup borraba el panel entero—, el build pasaba, el hash del
// chunk ni cambiaba, y no se había verificado nada.
//
// Ese canario ya no hace falta: la API vive en el mismo origen y no hay
// ninguna variable de la que dependa QUÉ se compila. Se queda la
// comprobación de contenido —que el panel esté dentro—, porque avisa de
// lo mismo sin depender de un número.
// ============================================================

const DIST = join(RAIZ, "dist");
const ASSETS = join(DIST, "assets");

// Presupuestos, en kB de transferencia (gzip) salvo donde se diga.
// Se fijan con holgura sobre la medida de hoy: la idea no es congelar el
// tamaño, es que doblarlo tenga que ser una decisión y no un descuido.
// Bajados tras la migración: quitar @supabase/supabase-js —que arrastraba
// PostgREST, GoTrue, Storage y Realtime con su WebSocket— se llevó 54 kB
// comprimidos del chunk principal, de 150 a 96. Los presupuestos bajan
// con él: dejarlos donde estaban sería regalar el margen que acabamos de
// ganar.
const PRESUPUESTO = {
  jsTotalGz: 170,    // hoy ~155
  cssGz: 12,         // hoy ~6
  chunkMayorGz: 110, // hoy ~96
  htmlGz: 2,
  totalInicialGz: 180,
};

let archivos = [];
const kb = (n) => Math.round(n / 1024);
const gz = (buf) => gzipSync(buf, { level: 9 }).length;

beforeAll(() => {
  if (!existsSync(ASSETS)) {
    throw new Error(
      "\n\n  No hay dist/ que medir.\n" +
      "  Construye antes:\n\n    npm run build\n\n" +
      "  O ejecuta `npm run verificar`, que hace las dos cosas.\n",
    );
  }
  archivos = readdirSync(ASSETS).map((n) => {
    const buf = readFileSync(join(ASSETS, n));
    return { nombre: n, bytes: buf.length, gzip: gz(buf), buf };
  });
});

const js = () => archivos.filter((a) => a.nombre.endsWith(".js"));
const css = () => archivos.filter((a) => a.nombre.endsWith(".css"));

/**
 * Lo que se descarga ANTES de pintar: lo que `index.html` pide o precarga.
 * Un chunk de `import()` —el asistente— no entra hasta que se abre, así
 * que contarlo aquí castigaba justo el arreglo que el presupuesto pide.
 * Los diferidos siguen vigilados, cada uno, por «ningún chunk se desmadra».
 */
/**
 * El CSS que se descarga antes de pintar, igual que `jsInicial`: el de
 * la página del cliente y el de Ajustes van en su chunk y sólo bajan al
 * abrir esas páginas.
 */
const cssInicial = () => {
  const html = readFileSync(join(DIST, "index.html"), "utf8");
  return css().filter((a) => html.includes(`/assets/${a.nombre}`));
};

const jsInicial = () => {
  const html = readFileSync(join(DIST, "index.html"), "utf8");
  return js().filter((a) => html.includes(`/assets/${a.nombre}`));
};

describe("el dist que se mide es la aplicación entera", () => {
  it("el panel está dentro del bundle", () => {
    // Una comprobación de CONTENIDO, no de tamaño: el tope de kB avisa
    // de que falta bulto, pero no de QUÉ falta.
    //
    // Las marcas son rutas y textos que sólo existen dentro del panel.
    // «Calendario» no valdría: aparece en sitios que se compilan
    // siempre. Antes una de las marcas era «share_calendar», el nombre
    // de la RPC de Supabase; ahora es la ruta que la sustituyó.
    const todo = js().map((a) => a.buf.toString("utf8")).join("");
    const marcas = ["/enlace", "Banco de contenido", "/espacio"];
    const ausentes = marcas.filter((m) => !todo.includes(m));
    expect(
      ausentes,
      fallo({
        que: `el bundle no contiene ${ausentes.join(", ")}`,
        donde: "dist/assets/",
        porque: "Es código que sólo existe dentro del panel. Si no está, rollup lo eliminó y lo que se está midiendo no es la aplicación entera.",
        arreglo: "Revisa que el build no esté tirando el panel por una rama muerta, y que las marcas sigan existiendo en el código.",
      }),
    ).toEqual([]);
  });
});

describe("el HTML publicado encuentra sus recursos", () => {
  it("cada ruta que referencia index.html existe en dist/", () => {
    // ESTE ES EL TEST QUE FALTABA. `base` estaba condicionado a
    // GITHUB_ACTIONS por la época de GitHub Pages, así que el build de
    // CI —el que se publica— salía pidiendo
    // /CALENDARIOS-MARKETING-APP/assets/index-*.js. Esa ruta no existe,
    // el respaldo de la SPA devuelve index.html en su lugar, y el
    // navegador se niega a ejecutar HTML como módulo: página en blanco,
    // con el título correcto en la pestaña y sin nada que mirar.
    //
    // Los pesos no lo detectaban: el bundle pesaba lo de siempre. Sólo
    // lo detecta comprobar que las rutas resuelven.
    const html = readFileSync(join(DIST, "index.html"), "utf8");
    const rutas = [...html.matchAll(/(?:src|href)="(\/[^"]+\.(?:js|css|png|svg|ico))"/g)]
      .map((m) => m[1]);

    expect(rutas.length, "index.html no referencia ningún recurso propio").toBeGreaterThan(0);

    const rotas = rutas.filter((r) => !existsSync(join(DIST, r.replace(/^\//, ""))));
    expect(
      rotas,
      fallo({
        que: `index.html pide recursos que no están en dist/: ${rotas.join(", ")}`,
        donde: "dist/index.html — y casi seguro `base` en vite.config.js",
        porque: "La ruta no existe, el respaldo de la SPA devuelve index.html en su lugar, y el navegador rechaza ejecutar HTML como módulo. La página sale EN BLANCO, con el título correcto y sin ningún error en el registro.",
        arreglo: "Comprueba que `base` en vite.config.js sea la del sitio publicado. No la condiciones a una variable de CI: el build de CI es el que se publica.",
      }),
    ).toEqual([]);
  });
});

describe("presupuesto de descarga", () => {
  it("el JavaScript total cabe en el presupuesto", () => {
    const total = Math.round(jsInicial().reduce((s, a) => s + a.gzip, 0) / 1024);
    expect(
      total,
      fallo({
        que: `el JavaScript pesa ${total} kB comprimidos, por encima de ${PRESUPUESTO.jsTotalGz}`,
        donde: jsInicial().map((a) => `${a.nombre} (${kb(a.gzip)} kB gz)`).join(", "),
        porque: "Es lo que se descarga antes de ver nada. En una conexión móvil cada 50 kB son casi un segundo de pantalla en blanco.",
        arreglo: "Mira qué entró nuevo en el chunk grande y sepáralo con import() dinámico, o sube el presupuesto a conciencia en tests/despliegue/rendimiento.bundle.test.js.",
      }),
    ).toBeLessThanOrEqual(PRESUPUESTO.jsTotalGz);
  });

  it("ningún chunk se desmadra por su cuenta", () => {
    const mayor = js().sort((a, b) => b.gzip - a.gzip)[0];
    expect(
      Math.round(mayor.gzip / 1024),
      fallo({
        que: `${mayor.nombre} pesa ${kb(mayor.gzip)} kB comprimidos`,
        donde: `dist/assets/${mayor.nombre}`,
        porque: "Un único chunk gigante se descarga y se analiza entero antes de pintar, aunque la mitad sea de pantallas que no se han abierto.",
        arreglo: "Carga con import() lo que no hace falta en el primer pintado (el asistente, los paneles de chat, el modal del prompt maestro).",
      }),
    ).toBeLessThanOrEqual(PRESUPUESTO.chunkMayorGz);
  });

  it("los estilos caben en el presupuesto", () => {
    const total = Math.round(cssInicial().reduce((s, a) => s + a.gzip, 0) / 1024);
    expect(total, `el CSS inicial pesa ${total} kB comprimidos`).toBeLessThanOrEqual(PRESUPUESTO.cssGz);
    // Y ningún CSS diferido se desmadra por su cuenta.
    for (const a of css()) expect(Math.round(a.gzip / 1024), `${a.nombre}`).toBeLessThanOrEqual(PRESUPUESTO.cssGz);
  });

  it("la primera visita entera cabe en el presupuesto", () => {
    const html = statSync(join(DIST, "index.html")).size;
    const total = Math.round(
      (jsInicial().reduce((s, a) => s + a.gzip, 0) + cssInicial().reduce((s, a) => s + a.gzip, 0) + gz(readFileSync(join(DIST, "index.html")))) / 1024,
    );
    expect(html).toBeGreaterThan(0);
    expect(total, `la carga inicial suma ${total} kB comprimidos`).toBeLessThanOrEqual(PRESUPUESTO.totalInicialGz);
  });
});

describe("la página del cliente (/aprobar) no descarga la aplicación de la agencia", () => {
  // Quien abre su calendario desde WhatsApp descargaba la aplicación entera (unos 177 kB comprimidos) antes de ver
  // nada. Ahora tiene su propia entrada (src/publico.js, construida por vite.publico.config.js en el mismo dist/) y
  // Cloudflare contesta /aprobar con aprobar.html. Lo que se mide: el HTML, su entrada y lo que esa entrada precarga
  // para la página de aprobación y para montarla (sus `__vite__mapDeps`), que es lo que de verdad se descarga.
  const PAGINAS = ["aprobar", "informe", "informe-anuncios", "ventas", "voz", "auditoria", "formulario"];
  const TOPE_APROBAR = 100; // hoy ~92

  /** Lo que descarga /aprobar antes de pintar: el HTML, lo que referencia y las dependencias de sus dos import(). */
  const loDeAprobar = () => {
    const html = readFileSync(join(DIST, "aprobar.html"), "utf8");
    const nombres = new Set([...html.matchAll(/(?:src|href)="\/assets\/([^"]+)"/g)].map((m) => m[1]));
    const entrada = [...nombres].find((n) => n.startsWith("publico-") && n.endsWith(".js"));
    const texto = entrada ? readFileSync(join(ASSETS, entrada), "utf8") : "";
    const lista = JSON.parse(`[${(/m\.f=\[([^\]]*)\]/.exec(texto)?.[1] ?? "")}]`);
    for (const pieza of ["Aprobar-", "publicoMontar-"]) {
      const m = new RegExp(`import\\(.\\.\\/(${pieza}[^"'\`]+\\.js).\\)\\s*,\\s*__vite__mapDeps\\(\\[([\\d,]*)\\]\\)`).exec(texto);
      if (!m) return { entrada, faltan: pieza };
      nombres.add(m[1]);
      for (const i of m[2].split(",").filter(Boolean)) nombres.add(String(lista[Number(i)]).replace(/^assets\//, ""));
    }
    return { entrada, nombres: [...nombres], html };
  };

  it("cada página del cliente tiene su HTML y lo que pide existe", () => {
    for (const p of PAGINAS) {
      const ruta = join(DIST, `${p}.html`);
      expect(existsSync(ruta), `falta dist/${p}.html: vite.publico.config.js no copió publico.html`).toBe(true);
      const html = readFileSync(ruta, "utf8");
      const rutas = [...html.matchAll(/(?:src|href)="(\/[^"]+\.(?:js|css|png|svg|ico))"/g)].map((m) => m[1]);
      expect(rutas.filter((r) => !existsSync(join(DIST, r.replace(/^\//, "")))), `dist/${p}.html pide recursos que no están`).toEqual([]);
      expect(html, `dist/${p}.html no carga la entrada del cliente`).toMatch(/\/assets\/publico-[^"]+\.js/);
    }
    // publico.html es sólo el molde: /publico no es ninguna página.
    expect(existsSync(join(DIST, "publico.html"))).toBe(false);
  });

  it("no lleva el trozo de la agencia y cabe en su tope", () => {
    const { entrada, nombres, faltan } = loDeAprobar();
    expect(entrada, "aprobar.html no carga src/publico.js").toBeTruthy();
    expect(
      faltan,
      fallo({
        que: `no se encuentra el import() de ${faltan} en la entrada ${entrada}`,
        donde: "src/publico.js y este test (loDeAprobar)",
        porque: "Sin él no se puede medir lo que descarga /aprobar: o cambió la forma del build o la página ya no se carga así.",
        arreglo: "Mira cómo quedó el import() en dist/assets/publico-*.js y ajusta la expresión de este test.",
      }),
    ).toBeUndefined();
    const agencia = readFileSync(join(DIST, "index.html"), "utf8").match(/\/assets\/(index-[^"]+\.js)/)?.[1];
    expect(nombres, "/aprobar descarga el trozo principal de la agencia").not.toContain(agencia);
    const total = Math.round(nombres.reduce((s, n) => s + (existsSync(join(ASSETS, n)) ? gz(readFileSync(join(ASSETS, n))) : 0), 0) / 1024);
    expect(
      total,
      fallo({
        que: `/aprobar descarga ${total} kB comprimidos antes de pintar, por encima de ${TOPE_APROBAR}`,
        donde: nombres.join(", "),
        porque: "Es lo que abre el cliente desde WhatsApp, casi siempre en el teléfono. Antes eran ~190 kB porque se descargaba la aplicación de la agencia entera.",
        arreglo: "Mira qué entró nuevo en src/pages/Aprobar.jsx o en src/publico.js; lo que no hace falta para pintar, con import().",
      }),
    ).toBeLessThanOrEqual(TOPE_APROBAR);
  });
});

describe("el curso de campañas no pesa en el arranque", () => {
  // El embudo del mes (carga inicial) lee las etapas de src/lib/cicloVentas.js; la tabla de qué pieza va en cada
  // etapa según el negocio es texto largo que sólo usan las pantallas de anuncios y el Worker, y vive aparte
  // (src/lib/cicloNegocio.js). Si alguien la reexporta desde cicloVentas.js, o la importa desde algo de la carga
  // inicial, rollup la mete entera en el arranque —reparte por módulo, no por función— y ningún tope de kB lo notaría
  // a tiempo: son unos 3 kB comprimidos.
  it("la tabla del ciclo por tipo de negocio no va en el JavaScript inicial", () => {
    const marca = "Dar a conocer la marca con lo más vendido";
    const dentro = jsInicial().filter((a) => a.buf.toString("utf8").includes(marca)).map((a) => a.nombre);
    expect(
      dentro,
      fallo({
        que: `la tabla del ciclo de ventas por negocio está en la carga inicial (${dentro.join(", ")})`,
        donde: "src/lib/cicloNegocio.js y quien lo importa",
        porque: "Es texto que sólo necesitan las pantallas de anuncios y el Worker: en el arranque se descarga y se analiza sin que nadie lo use.",
        arreglo: "Importa `cicloDe` / `CICLO_POR_NEGOCIO` de src/lib/cicloNegocio.js (no de cicloVentas.js, que va en la carga inicial) y sólo desde una pantalla diferida.",
      }),
    ).toEqual([]);
  });
});

describe("el mapa 3D del cerebro", () => {
  // Es la pantalla que más tentaría a meter una librería (three.js son 144 kB comprimidos, más que toda la aplicación).
  // Se dibuja en un lienzo 2D, sin dependencias, y este caso es lo que impide que eso cambie sin que nadie lo decida.
  const mapa = () => js().find((a) => a.nombre.startsWith("CerebroGrafo-"));

  it("va en su propio chunk y no se descarga hasta que se abre", () => {
    expect(mapa(), "no hay chunk «CerebroGrafo»: el mapa se metió en otro o dejó de existir").toBeDefined();
    expect(jsInicial().map((a) => a.nombre)).not.toContain(mapa().nombre);
  });

  it("cabe en 30 kB comprimidos: si pasa de ahí, se coló una librería", () => {
    expect(
      Math.round(mapa().gzip / 1024),
      fallo({
        que: `el mapa 3D del cerebro pesa ${kb(mapa().gzip)} kB comprimidos, por encima de 30`,
        donde: `dist/assets/${mapa().nombre}`,
        porque: "El lienzo, la cámara y la colocación de las notas son código propio y pesan unos 12 kB. Más que eso quiere decir que se importó una librería (three.js, d3…) a una pantalla que se dibuja perfectamente sin ella.",
        arreglo: "Quita la importación. Si de verdad hace falta WebGL —miles de notas por cliente—, súbelo aquí a conciencia y di por qué en docs/propuesta-cerebro-por-cliente.md.",
      }),
    ).toBeLessThanOrEqual(30);
  });

  it("no lleva three.js dentro", () => {
    expect(mapa().buf.toString("utf8")).not.toMatch(/WebGLRenderer|THREE\./);
  });
});

describe("el Estudio", () => {
  // Se descarga sólo al abrir su pestaña: no forma parte del primer pintado.
  const estudio = () => js().find((a) => a.nombre.startsWith("Estudio-"));

  it("va en su propio chunk y no se descarga hasta que se abre", () => {
    expect(estudio(), "no hay chunk «Estudio»: la pestaña se metió en otro o dejó de existir").toBeDefined();
    expect(jsInicial().map((a) => a.nombre)).not.toContain(estudio().nombre);
  });

  it("cabe en 20 kB comprimidos", () => {
    expect(
      Math.round(estudio().gzip / 1024),
      fallo({
        que: `la pestaña Estudio pesa ${kb(estudio().gzip)} kB comprimidos, por encima de 20`,
        donde: `dist/assets/${estudio().nombre}`,
        porque: "Es un compositor, una galería y un visor, sin librerías: el catálogo, la pantalla y el cliente de la API pesan unos 9 kB. Más que eso quiere decir que se coló una dependencia.",
        arreglo: "Quita la importación. Los motores y los precios viven en el Worker y en src/lib/estudioCatalogo.js, no en una librería.",
      }),
    ).toBeLessThanOrEqual(20);
  });

  it("no lleva ninguna llave ni habla con ningún motor desde el navegador", () => {
    const texto = estudio().buf.toString("utf8");
    expect(texto).not.toMatch(/generativelanguage\.googleapis|fal\.run|api\.higgsfield|x-goog-api-key/);
  });
});

describe("el video animado", () => {
  // El motor de escenas es código propio sobre Canvas 2D (src/lib/motorVideo.js). La tentación es una librería de
  // animación o de video (Remotion, Lottie, PixiJS…): el render del Container usa el MISMO motor, así que una
  // librería del navegador aquí rompería la fase 2, no sólo el peso.
  const animado = () => js().find((a) => a.nombre.startsWith("VideoAnimado-"));

  it("va en su propio chunk y no se descarga hasta que se abre", () => {
    expect(animado(), "no hay chunk «VideoAnimado»: la pantalla se metió en otro o dejó de existir").toBeDefined();
    expect(jsInicial().map((a) => a.nombre)).not.toContain(animado().nombre);
  });

  it("cabe en 25 kB comprimidos: si pasa de ahí, se coló una librería", () => {
    expect(
      Math.round(animado().gzip / 1024),
      fallo({
        que: `la pantalla del video animado pesa ${kb(animado().gzip)} kB comprimidos, por encima de 25`,
        donde: `dist/assets/${animado().nombre}`,
        porque: "El formato, el motor, la vista previa y el cliente de la API son código propio y pesan unos 16 kB. Más que eso quiere decir que entró una librería que el render del Container no podrá usar igual.",
        arreglo: "Quita la importación y dibújalo en src/lib/motorVideo.js, que es puro y lo comparten la pantalla y el render.",
      }),
    ).toBeLessThanOrEqual(25);
  });

  it("no lleva Remotion, Lottie ni PixiJS dentro", () => {
    expect(animado().buf.toString("utf8")).not.toMatch(/@remotion|lottie|PIXI\.|pixi\.js/i);
  });
});

describe("la caché puede hacer su trabajo", () => {
  it("todo recurso lleva hash de contenido en el nombre", () => {
    const sinHash = archivos.filter((a) => !/-[A-Za-z0-9_-]{8,}\.(js|css|png|jpg|svg|woff2?)$/.test(a.nombre));
    expect(
      sinHash.map((a) => a.nombre),
      fallo({
        que: "hay recursos sin hash en el nombre",
        donde: sinHash.map((a) => `dist/assets/${a.nombre}`).join(", "),
        porque: "public/_headers cachea /assets/* como inmutable durante un año: un archivo sin hash queda congelado en los navegadores con la versión vieja.",
        arreglo: "Deja que Vite nombre los assets; no fuerces nombres fijos en rollupOptions.output.",
      }),
    ).toEqual([]);
  });

  it("React viaja en su propio chunk", () => {
    const reactChunk = js().find((a) => /^react-/.test(a.nombre));
    expect(
      reactChunk,
      fallo({
        que: "React no está en un chunk aparte",
        donde: "dist/assets/",
        porque: "React cambia una vez al trimestre y la aplicación diez veces al día: juntos, cada despliegue invalida 190 kB de caché que no habían cambiado.",
        arreglo: "Revisa manualChunks en vite.config.js.",
      }),
    ).toBeTruthy();
    expect(reactChunk.bytes).toBeGreaterThan(100 * 1024);
  });

  it("los chunks de aplicación y de React son archivos distintos", () => {
    const nombres = js().map((a) => a.nombre);
    expect(nombres.length, `sólo hay un chunk: ${nombres.join(", ")}`).toBeGreaterThanOrEqual(2);
  });
});

describe("no se publica material de desarrollo", () => {
  it("no hay sourcemaps en dist", () => {
    const mapas = readdirSync(ASSETS).filter((n) => n.endsWith(".map"));
    expect(
      mapas,
      fallo({
        que: "hay sourcemaps publicados",
        donde: mapas.map((m) => `dist/assets/${m}`).join(", "),
        porque: "Un sourcemap devuelve el código original completo, con los comentarios y la estructura de carpetas.",
        arreglo: "Deja build.sourcemap en false (es el valor por defecto de Vite).",
      }),
    ).toEqual([]);
  });

  it("el bundle no contiene rutas de la máquina que construyó", () => {
    const todo = js().map((a) => a.buf.toString("utf8")).join("");
    for (const pista of ["/home/", "/Users/", "C:\\\\Users"]) {
      expect(todo.includes(pista), `el bundle filtra rutas locales (${pista})`).toBe(false);
    }
  });

  it("el JavaScript está minificado", () => {
    const mayor = js().sort((a, b) => b.bytes - a.bytes)[0];
    const texto = mayor.buf.toString("utf8");
    const lineas = texto.split("\n").length;
    const media = texto.length / lineas;
    expect(media, `${mayor.nombre} parece sin minificar (${Math.round(media)} caracteres por línea)`).toBeGreaterThan(200);
  });
});
