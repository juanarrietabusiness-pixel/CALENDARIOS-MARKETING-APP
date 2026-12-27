// ============================================================
// El CATÁLOGO de la plataforma, por Claude (0100): publicar y corregir estilos de cualquier tipo de pieza, las
// plantillas de plan y a quién se le da cada cosa (todos, unos planes, una empresa)
//
// SÓLO para quien lleva la plataforma, en su agencia: a nadie más le aparecen (worker/rutas/mcp.js las quita de la
// lista) y, si alguien las llamara, se niegan. No son contenido de un cliente: no piden el código del manual.
// La base, worker/lib/plataforma.js («El catálogo»); el reparto a las marcas, worker/lib/catalogoEstilos.js.
// ============================================================

import {
  leerCatalogo, guardarEstiloCatalogo, quitarEstiloCatalogo, fijarExcepciones, fijarReglaPlantilla, empresasDelCatalogo, ponerArchivosDeEstilo,
} from "./plataforma.js";
import { listarPlanes } from "./suscripciones.js";
import { repartirCatalogo } from "./catalogoEstilos.js";
import { plantillasDelEspacio } from "./plantillasPlan.js";
import { kitDe } from "./estudio/kit.js";
import { uuid, ahora } from "./ids.js";
import { DIBUJOS_ESTILO, seLeDa, MAX_ARCHIVOS_PLATAFORMA } from "../../src/lib/catalogoPlataforma.js";
import { IDS_PIEZA, PIEZAS_ESTILO, IDS_METODO, METODOS_ESTILO, catalogoCompleto } from "../../src/lib/estilosMarca.js";
import { limpiarPlantilla, resumenPlantilla, idNuevo, esDeArranque, MAX_PLANTILLAS, FORMATOS_PLAN } from "../../src/lib/plantillasPlan.js";

export class ErrorCatalogo extends Error {}

const lee = { readOnlyHint: true, openWorldHint: false };
const escribe = { readOnlyHint: false, destructiveHint: false, openWorldHint: false };
const DIAS = ["domingo", "lunes", "martes", "miércoles", "jueves", "viernes", "sábado"];
const norm = (s) => String(s ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();

export const DEFINICIONES_CATALOGO = Object.freeze([
  {
    name: "catalogo_plataforma",
    description: "El CATÁLOGO DE LA PLATAFORMA (sólo quien la lleva): los ESTILOS que ven las empresas —los publicados por la agencia y los de fábrica—, "
      + "las PLANTILLAS DE PLAN (qué se publica cada día de la semana; el mes sale de repetirla), los planes de suscripción y las empresas, con a quién se le da cada cosa. "
      + "Con «estilo», ese estilo entero (sus reglas). Con «empresa», lo que ve ESA empresa.",
    annotations: lee,
    inputSchema: { type: "object", properties: { estilo: { type: "string", description: "Id o nombre de un estilo, para verlo entero." }, empresa: { type: "string", description: "Nombre de una empresa, para ver lo que ella ve." } } },
  },
  {
    name: "publicar_estilo",
    description: "PUBLICA un estilo en el catálogo de la plataforma o CORRIGE uno (con «id»: sólo cambia lo que mandes). Vale para cualquier tipo de pieza: "
      + `${IDS_PIEZA.map((p) => `${p} (${PIEZAS_ESTILO[p]})`).join(", ")}. Las empresas lo ven en su marca con SUS colores y su Claude lo sigue. `
      + "«activo» y «planes» dicen a quién se le da; para una empresa suelta, catalogo_de_empresa. Lo que cambies de uno ya publicado les llega a las empresas que no lo hayan cambiado. "
      + "Nunca le pongas nombres como «básico» o «premium»: ninguno vale más que otro. Con un id de fábrica (ef-…) corrige ése (restaurar: true lo devuelve a como venía). "
      + "«desde_cliente» + «estilo_del_cliente» publica uno que ya tiene un cliente de la agencia (sin sus colores ni su marca, con los archivos de su motor).",
    annotations: escribe,
    inputSchema: {
      type: "object",
      properties: {
        id: { type: "string", description: "El id del estilo a corregir (pe-… o ef-…, de catalogo_plataforma). Sin él, se publica uno nuevo." },
        nombre: { type: "string", description: "Nombre corto que verá la empresa (≤ 80)." },
        piezas: { type: "array", items: { type: "string", enum: IDS_PIEZA }, description: "A qué tipos de pieza aplica." },
        frase: { type: "string", description: "Una línea para quien lo escoge: qué se ve (≤ 140)." },
        cuando: { type: "string", description: "Cuándo se usa (≤ 200)." },
        reglas: { type: "string", description: "Las reglas para producirlo, SIN colores ni letras de una marca (≤ 2000): lienzo, retícula, jerarquía, ritmo, qué va y qué no." },
        metodo: { type: "string", enum: IDS_METODO, description: `Con qué se produce: ${IDS_METODO.map((m) => `${m} (${METODOS_ESTILO[m].nombre})`).join("; ")}.` },
        dibujo: { type: "string", enum: DIBUJOS_ESTILO, description: "La maqueta con que se enseña mientras no tenga muestra propia." },
        por_defecto: { type: "boolean", description: "El que usa una empresa que todavía no escogió, para ese tipo de pieza." },
        activo: { type: "boolean", description: "false lo apaga para todas (salvo las empresas a las que se les puso a mano)." },
        planes: { type: "array", items: { type: "string" }, description: "Nombres o ids de los planes que lo traen. Vacío o [\"todos\"] = todos." },
        restaurar: { type: "boolean", description: "Sólo con un id de fábrica: lo devuelve a como venía." },
        desde_cliente: { type: "string", description: "Un cliente de la agencia del que sale el estilo." },
        estilo_del_cliente: { type: "string", description: "El id o el nombre de ese estilo en el catálogo del cliente (de estilos_de_marca)." },
      },
    },
  },
  {
    name: "quitar_estilo_publicado",
    description: "QUITA del catálogo de la plataforma un estilo publicado (pe-…): deja de verse y sale de las marcas de las empresas que lo habían escogido. Uno de fábrica no se quita: se apaga con publicar_estilo (activo: false). Sólo si la persona lo pidió.",
    annotations: { readOnlyHint: false, destructiveHint: true, openWorldHint: false },
    inputSchema: { type: "object", properties: { id: { type: "string", description: "El id del estilo (pe-…)." } }, required: ["id"] },
  },
  {
    name: "catalogo_de_empresa",
    description: "Lo de UNA empresa de la plataforma, según lo que necesita: darle o quitarle ESTILOS y PLANTILLAS DE PLAN aparte de lo que traiga su plan. "
      + "«poner» se lo da aunque su plan no lo traiga; «quitar» se lo esconde (y lo saca de su marca si lo había escogido); «normal» vuelve a lo que diga su plan. Ids de catalogo_plataforma.",
    annotations: escribe,
    inputSchema: {
      type: "object",
      properties: {
        empresa: { type: "string", description: "Nombre de la empresa (de catalogo_plataforma)." },
        estilos_poner: { type: "array", items: { type: "string" } }, estilos_quitar: { type: "array", items: { type: "string" } }, estilos_normal: { type: "array", items: { type: "string" } },
        planes_poner: { type: "array", items: { type: "string" }, description: "Ids de plantillas de plan." }, planes_quitar: { type: "array", items: { type: "string" } }, planes_normal: { type: "array", items: { type: "string" } },
      },
      required: ["empresa"],
    },
  },
  {
    name: "plantilla_de_plan",
    description: "Crea, corrige o quita una PLANTILLA DE PLAN de la agencia: qué se publica cada día de la semana (el mes sale de repetirla). Las empresas la heredan sola "
      + "en unos minutos y la escogen en su plan; lo que una empresa cambió de la suya no se pisa. «activo» y «planes» dicen a quién se le da; para una empresa suelta, catalogo_de_empresa.",
    annotations: escribe,
    inputSchema: {
      type: "object",
      properties: {
        id: { type: "string", description: "El id de la plantilla a corregir o quitar (de catalogo_plataforma). Sin él, se crea." },
        nombre: { type: "string" },
        dias: {
          type: "object",
          description: `Por día en español (lunes…domingo), la lista de publicaciones: [{ formato: ${FORMATOS_PLAN.join(" | ")}, tipo (el pilar: servicios, educativo, humano…), hora: "HH:MM", video: "ugc" | "ia" | "animado" (sólo reel) }]. Los días que no vengan se quedan como estaban.`,
        },
        quitar: { type: "boolean", description: "true la quita (una de arranque vuelve a como venía)." },
        activo: { type: "boolean", description: "false deja de darse a las empresas (la agencia la sigue viendo)." },
        planes: { type: "array", items: { type: "string" }, description: "Nombres o ids de los planes que la traen. Vacío o [\"todos\"] = todos." },
      },
    },
  },
]);

export const NOMBRES_CATALOGO = Object.freeze(new Set(DEFINICIONES_CATALOGO.map((d) => d.name)));

/** ¿Puede usarlas? Quien lleva la plataforma, en su agencia (no mirando otra empresa). */
export const usaCatalogo = (usuario) => Boolean(usuario?.plataforma) && !usuario?.empresa && !usuario?.visita;

const aQuien = (e, planes) => (!e.activo ? "apagado" : e.planes.length ? `planes: ${e.planes.map((id) => planes.find((p) => p.id === id)?.nombre ?? id).join(", ")}` : "todos");

export function crearHerramientasCatalogo({ env, acceso, resolverCliente, usuario }) {
  const db = env.DB;
  const puerta = () => { if (!usaCatalogo(usuario)) throw new ErrorCatalogo("El catálogo de la plataforma sólo lo lleva quien la administra, desde su agencia."); };
  const seguro = async (f) => { try { return await f(); } catch (e) { throw e instanceof ErrorCatalogo ? e : new ErrorCatalogo(e?.message ?? String(e)); } };
  const empresaPorNombre = async (nombre) => {
    const todas = await empresasDelCatalogo(db);
    const e = todas.find((x) => x.id === nombre) ?? todas.find((x) => norm(x.nombre) === norm(nombre)) ?? todas.filter((x) => norm(x.nombre).includes(norm(nombre)));
    const una = Array.isArray(e) ? (e.length === 1 ? e[0] : null) : e;
    if (!una) throw new ErrorCatalogo(`No encontré la empresa «${nombre}». Las que hay: ${todas.map((x) => x.nombre).join(", ") || "ninguna todavía"}.`);
    return una;
  };
  const estiloPorNombre = (estilos, pedido) => estilos.find((e) => e.id === pedido) ?? estilos.find((e) => norm(e.nombre) === norm(pedido)) ?? null;
  const reparto = (r) => (r.retirados || r.mejoras ? ` En las marcas de las empresas: ${r.mejoras} ${r.mejoras === 1 ? "copia mejorada" : "copias mejoradas"}, ${r.retirados} ${r.retirados === 1 ? "retirada" : "retiradas"}.` : "");

  return {
    async catalogo_plataforma({ estilo = "", empresa = "" } = {}) {
      puerta();
      return seguro(async () => {
        const [{ estilos, plantillas: reglas, excepciones }, planes, empresas, plantillas] = await Promise.all([
          leerCatalogo(db), listarPlanes(db), empresasDelCatalogo(db), plantillasDelEspacio(acceso),
        ]);
        if (estilo) {
          const e = estiloPorNombre(estilos, estilo);
          if (!e) throw new ErrorCatalogo(`No hay un estilo «${estilo}» en el catálogo.`);
          const ex = excepciones.filter((x) => x.tipo === "estilo" && x.clave === e.id);
          const nombreDe = (id) => empresas.find((x) => x.id === id)?.nombre ?? id;
          return [
            `${e.nombre} (${e.id})${e.deFabrica ? ` · de fábrica${e.cambiado ? ", corregido" : ""}` : " · publicado por la agencia"}`,
            `Piezas: ${e.piezas.map((p) => PIEZAS_ESTILO[p]).join(", ")} · Método: ${METODOS_ESTILO[e.metodo]?.nombre ?? e.metodo}${e.porDefecto ? " · por defecto de su tipo" : ""}`,
            `Se le da a: ${aQuien(e, planes)}${ex.length ? ` · a mano: ${ex.map((x) => `${nombreDe(x.espacio_id)} (${x.estado === "si" ? "sí" : "no"})`).join(", ")}` : ""}`,
            e.frase ? `Lo que ve la empresa: ${e.frase}` : "", e.cuando ? `Cuándo: ${e.cuando}` : "",
            `Reglas:\n${e.reglas || "(sin reglas)"}`,
            e.archivos?.length ? `Archivos de su motor: ${e.archivos.map((a) => a.nombre).join(", ")}` : "",
          ].filter(Boolean).join("\n");
        }
        if (empresa) {
          const em = await empresaPorNombre(empresa);
          const exE = new Map(excepciones.filter((x) => x.espacio_id === em.id && x.tipo === "estilo").map((x) => [x.clave, x.estado]));
          const exP = new Map(excepciones.filter((x) => x.espacio_id === em.id && x.tipo === "plantilla").map((x) => [x.clave, x.estado]));
          const marca = (m, id) => (m.get(id) === "si" ? " (puesto a mano)" : "");
          const ve = estilos.filter((e) => seLeDa(e, { planId: em.planId, excepcion: exE.get(e.id) ?? "" }));
          const noVe = estilos.filter((e) => !ve.includes(e));
          const regla = (id) => reglas.find((r) => r.plantilla_id === id);
          const veP = plantillas.filter((p) => { const r = regla(p.id); return seLeDa({ activo: r ? r.activo !== 0 : true, planes: r ? JSON.parse(r.planes || "[]") : [] }, { planId: em.planId, excepcion: exP.get(p.id) ?? "" }); });
          return [
            `${em.nombre} · plan: ${planes.find((p) => p.id === em.planId)?.nombre ?? "sin plan"}`,
            `\nESTILOS que ve (${ve.length}):`, ...ve.map((e) => `· ${e.id} · ${e.nombre} [${e.piezas.join(", ")}]${marca(exE, e.id)}`),
            noVe.length ? `\nEstilos que NO ve (${noVe.length}): ${noVe.map((e) => `${e.nombre} (${e.id}${exE.get(e.id) === "no" ? ", quitado a mano" : ""})`).join("; ")}` : "",
            `\nPLANTILLAS DE PLAN que ve (${veP.length}):`, ...veP.map((p) => `· ${p.id} · ${p.nombre}${marca(exP, p.id)}`),
            plantillas.length > veP.length ? `Plantillas que NO ve: ${plantillas.filter((p) => !veP.includes(p)).map((p) => `${p.nombre} (${p.id})`).join("; ")}` : "",
          ].filter(Boolean).join("\n");
        }
        const cuantasEx = (id, tipo) => excepciones.filter((x) => x.tipo === tipo && x.clave === id).length;
        const porPieza = IDS_PIEZA.map((p) => {
          const de = estilos.filter((e) => e.piezas[0] === p);
          return de.length ? `\n${PIEZAS_ESTILO[p].toUpperCase()}\n${de.map((e) => `· ${e.id} · ${e.nombre}${e.deFabrica ? " (de fábrica)" : ""} · ${METODOS_ESTILO[e.metodo]?.nombre ?? e.metodo} · ${aQuien(e, planes)}${cuantasEx(e.id, "estilo") ? ` · ${cuantasEx(e.id, "estilo")} a mano` : ""}${e.porDefecto ? " · por defecto" : ""}`).join("\n")}` : "";
        }).filter(Boolean);
        return [
          `CATÁLOGO DE LA PLATAFORMA · ${estilos.filter((e) => !e.deFabrica).length} estilos publicados y ${estilos.filter((e) => e.deFabrica).length} de fábrica`,
          ...porPieza,
          `\nPLANTILLAS DE PLAN (${plantillas.length})`,
          ...plantillas.map((p) => { const r = reglas.find((x) => x.plantilla_id === p.id); return `· ${p.id} · ${p.nombre} · ${resumenPlantilla(p)} · ${r ? aQuien({ activo: r.activo !== 0, planes: JSON.parse(r.planes || "[]") }, planes) : "todos"}${cuantasEx(p.id, "plantilla") ? ` · ${cuantasEx(p.id, "plantilla")} a mano` : ""}`; }),
          `\nPLANES DE SUSCRIPCIÓN: ${planes.map((p) => p.nombre).join(", ") || "ninguno todavía"}`,
          `EMPRESAS: ${empresas.map((e) => `${e.nombre}${e.prueba ? " (tu negocio de prueba)" : ""} [${planes.find((p) => p.id === e.planId)?.nombre ?? "sin plan"}]`).join("; ") || "ninguna todavía"}`,
          "\nPublicar o corregir un estilo: publicar_estilo. Una plantilla: plantilla_de_plan. Lo de una empresa: catalogo_de_empresa.",
        ].join("\n");
      });
    },

    async publicar_estilo(args = {}) {
      puerta();
      return seguro(async () => {
        const entrada = { ...args };
        if (typeof args.por_defecto === "boolean") entrada.porDefecto = args.por_defecto;
        let archivosDe = null;
        if (args.desde_cliente) {
          const c = await resolverCliente(args.desde_cliente);
          const suyos = catalogoCompleto(kitDe(c));
          const e = suyos.find((x) => x.id === args.estilo_del_cliente) ?? suyos.find((x) => norm(x.nombre) === norm(args.estilo_del_cliente));
          if (!e) throw new ErrorCatalogo(`${c.name} no tiene un estilo «${args.estilo_del_cliente ?? ""}». Los suyos: ${suyos.map((x) => `${x.nombre} (${x.id})`).join(", ") || "ninguno"}.`);
          // Sin sus colores, sus letras ni sus ejemplos: sólo la manera de hacer.
          entrada.nombre ??= e.nombre; entrada.piezas ??= e.piezas; entrada.cuando ??= e.cuando?.texto ?? ""; entrada.reglas ??= e.reglas; entrada.metodo ??= e.metodo;
          archivosDe = e.archivos ?? [];
        }
        const { estilo, anterior } = await guardarEstiloCatalogo(db, entrada, usuario.id);
        let copiados = 0;
        if (archivosDe?.length && !estilo.deFabrica) {
          const lista = [...(estilo.archivos ?? [])];
          for (const a of archivosDe.slice(0, MAX_ARCHIVOS_PLATAFORMA)) {
            const o = await env.MEDIA.get(a.clave).catch(() => null);
            if (!o) continue;
            const clave = `plataforma/estilos/${estilo.id}/${a.nombre}`;
            await env.MEDIA.put(clave, o.body, { httpMetadata: { contentType: o.httpMetadata?.contentType || "application/octet-stream" } });
            if (!lista.some((x) => x.clave === clave)) lista.push({ nombre: a.nombre, clave, bytes: a.bytes });
            copiados += 1;
          }
          if (copiados) await ponerArchivosDeEstilo(db, estilo.id, { archivos: lista.slice(0, MAX_ARCHIVOS_PLATAFORMA) });
        }
        const r = await repartirCatalogo(env);
        const planes = await listarPlanes(db);
        return `${anterior ? "Corregido" : "Publicado"} «${estilo.nombre}» (${estilo.id}) para ${estilo.piezas.map((p) => PIEZAS_ESTILO[p]).join(", ")}. Se le da a: ${aQuien(estilo, planes)}.`
          + `${copiados ? ` Con ${copiados} ${copiados === 1 ? "archivo" : "archivos"} de su motor.` : ""}${reparto(r)}`
          + (anterior ? "" : " Las empresas lo ven en su marca → Estilos, con sus colores. Para una muestra de cómo queda, súbela en Plataforma → Estilos.");
      });
    },

    async quitar_estilo_publicado({ id }) {
      puerta();
      return seguro(async () => {
        const anterior = await quitarEstiloCatalogo(db, String(id ?? ""), usuario.id);
        for (const a of anterior.archivos ?? []) await env.MEDIA.delete(a.clave).catch(() => {});
        if (anterior.muestra) await env.MEDIA.delete(`plataforma/estilos/${anterior.id}/muestra`).catch(() => {});
        const r = await repartirCatalogo(env);
        return `Quitado «${anterior.nombre}» del catálogo.${reparto(r)}`;
      });
    },

    async catalogo_de_empresa({ empresa, estilos_poner: ep = [], estilos_quitar: eq = [], estilos_normal: en = [], planes_poner: pp = [], planes_quitar: pq = [], planes_normal: pn = [] }) {
      puerta();
      return seguro(async () => {
        const em = await empresaPorNombre(empresa);
        const { estilos } = await leerCatalogo(db);
        const plantillas = await plantillasDelEspacio(acceso);
        const idsE = (l) => (Array.isArray(l) ? l : []).map((x) => { const e = estiloPorNombre(estilos, x); if (!e) throw new ErrorCatalogo(`No hay un estilo «${x}» en el catálogo.`); return e.id; });
        const idsP = (l) => (Array.isArray(l) ? l : []).map((x) => { const p = plantillas.find((y) => y.id === x) ?? plantillas.find((y) => norm(y.nombre) === norm(x)); if (!p) throw new ErrorCatalogo(`No hay una plantilla de plan «${x}».`); return p.id; });
        const hayE = ep.length + eq.length + en.length > 0;
        const hayP = pp.length + pq.length + pn.length > 0;
        if (!hayE && !hayP) throw new ErrorCatalogo("Dime qué ponerle o quitarle (estilos_poner, estilos_quitar, planes_poner, planes_quitar…).");
        const e = hayE ? await fijarExcepciones(db, em.id, "estilo", { poner: idsE(ep), quitar: idsE(eq), normal: idsE(en) }, usuario.id) : null;
        const p = hayP ? await fijarExcepciones(db, em.id, "plantilla", { poner: idsP(pp), quitar: idsP(pq), normal: idsP(pn) }, usuario.id) : null;
        const r = hayE ? await repartirCatalogo(env, { espacioId: em.id }) : { retirados: 0, mejoras: 0 };
        const nombreE = (id) => estilos.find((x) => x.id === id)?.nombre ?? id;
        const nombreP = (id) => plantillas.find((x) => x.id === id)?.nombre ?? id;
        return [
          `Hecho en ${em.nombre}.`,
          e ? `Estilos puestos a mano: ${e.si.map(nombreE).join(", ") || "ninguno"}. Quitados a mano: ${e.no.map(nombreE).join(", ") || "ninguno"}.` : "",
          p ? `Plantillas de plan puestas a mano: ${p.si.map(nombreP).join(", ") || "ninguna"}. Quitadas a mano: ${p.no.map(nombreP).join(", ") || "ninguna"}.` : "",
          reparto(r).trim(),
          "Lo demás sigue lo que diga su plan. La empresa lo ve al recargar.",
        ].filter(Boolean).join("\n");
      });
    },

    async plantilla_de_plan({ id = "", nombre, dias, quitar = false, activo, planes } = {}) {
      puerta();
      return seguro(async () => {
        const lista = await plantillasDelEspacio(acceso);
        const actual = id ? lista.find((p) => p.id === id) ?? lista.find((p) => norm(p.nombre) === norm(id)) : null;
        if (id && !actual) throw new ErrorCatalogo(`No hay una plantilla de plan «${id}». Las que hay: ${lista.map((p) => `${p.nombre} (${p.id})`).join(", ")}.`);
        if (quitar) {
          if (!actual) throw new ErrorCatalogo("Dime qué plantilla quitar (id).");
          const n = await acceso.borrar("plantillas_plan", { plantilla_id: actual.id });
          if (!n && !esDeArranque(actual.id)) throw new ErrorCatalogo("Esa plantilla no está guardada.");
          return esDeArranque(actual.id) ? `«${actual.nombre}» vuelve a como venía (es de arranque: no se quita; para que las empresas no la vean, activo: false).` : `Quitada la plantilla «${actual.nombre}». A las empresas que ya la tenían no se les borra: quítasela con catalogo_de_empresa si hace falta.`;
        }
        let guardada = actual;
        if (nombre !== undefined || dias !== undefined || !actual) {
          const base = actual ?? { id: idNuevo(String(nombre ?? "Plantilla"), lista.map((p) => p.id)), nombre: "", dias: {} };
          const nuevos = { ...base.dias };
          for (const [k, l] of Object.entries(dias && typeof dias === "object" ? dias : {})) {
            const d = DIAS.findIndex((x) => norm(x) === norm(k));
            if (d < 0) throw new ErrorCatalogo(`No conozco el día «${k}»: van en español (lunes, martes…).`);
            nuevos[d] = (Array.isArray(l) ? l : []).map((h) => ({ format: h?.formato ?? h?.format, pilar: h?.tipo ?? h?.pilar ?? "", hora: h?.hora, ...(h?.video === "ugc" ? { rostro: true } : h?.video ? { como: h.video } : {}) }));
          }
          const limpia = limpiarPlantilla({ ...base, nombre: nombre ?? base.nombre, dias: nuevos });
          if (!limpia) throw new ErrorCatalogo("A la plantilla le falta el nombre.");
          const { id: pid, ...datos } = limpia;
          const t = ahora();
          const n = await acceso.actualizar("plantillas_plan", { plantilla_id: pid }, { datos: JSON.stringify(datos), updated_at: t });
          if (!n) {
            if ((await acceso.leer("plantillas_plan", {})).length >= MAX_PLANTILLAS) throw new ErrorCatalogo(`Como mucho ${MAX_PLANTILLAS} plantillas guardadas.`);
            await acceso.insertar("plantillas_plan", { id: uuid(), plantilla_id: pid, datos: JSON.stringify(datos), creado_por: usuario.id, created_at: t, updated_at: t });
          }
          guardada = limpia;
        }
        const regla = activo !== undefined || planes !== undefined ? await fijarReglaPlantilla(db, guardada.id, { activo, planes }, usuario.id) : null;
        const planesHay = regla ? await listarPlanes(db) : [];
        return `${actual ? "Guardada" : "Creada"} la plantilla «${guardada.nombre}» (${guardada.id}): ${resumenPlantilla(guardada)}.`
          + (regla ? ` Se le da a: ${aQuien(regla, planesHay)}.` : "")
          + " Las empresas la reciben solas en unos minutos (las que la cambiaron conservan la suya).";
      });
    },
  };
}
