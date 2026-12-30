// ============================================================
// La AUDITORÍA DE PERFIL por MCP: la misma de la pantalla Auditorías (worker/lib/auditorias.js), leída y pedida por Claude
//
//   ver_auditorias    Las hechas (de un cliente, de un usuario de Instagram o todas) o una entera. Sólo lee.
//   auditar_perfil    Hace una nueva. La escribe la IA del calendario (gasta créditos), así que primero dice qué va a
//                     hacer y sólo la hace con confirmado: true.
//
// Las dos ANALIZAN Y PROPONEN: nada de aquí toca el perfil del cliente, ni marca un cambio como hecho, ni abre el enlace
// público. Eso sigue siendo de la persona, en la pantalla.
// ============================================================

import { generarAuditoria, ErrorAuditoria } from "./auditorias.js";
import { itemsParaAplicar, limpiarAplicado, progresoAplicado, usuarioInstagram } from "../../src/lib/auditoria.js";

export { ErrorAuditoria };

const leerJSON = (t, d) => { try { return JSON.parse(t) ?? d; } catch { return d; } };
const dia = (f) => String(f ?? "").slice(0, 10);
const ESTADO = { bien: "bien", mejorable: "se puede mejorar", mal: "mal" };

export const DEFINICIONES_AUDITORIAS = Object.freeze([
  {
    name: "ver_auditorias",
    description: "Las AUDITORÍAS DE PERFIL de Instagram ya hechas (clientes y prospectos): puntuación, qué está bien y mal, y las propuestas listas para copiar (nombre, biografías, destacados, fijados). "
      + "Con auditoria_id, o con cliente o usuario, la última entera; sin nada, la lista. Sólo lee.",
    inputSchema: {
      type: "object",
      properties: {
        cliente: { type: "string", description: "El nombre o el id del cliente." },
        usuario: { type: "string", description: "El @ de Instagram auditado (un prospecto)." },
        auditoria_id: { type: "string", description: "El id de una, de la lista." },
      },
    },
    annotations: { readOnlyHint: true, openWorldHint: false },
  },
  {
    name: "auditar_perfil",
    description: "Hace una AUDITORÍA DE PERFIL de Instagram nueva, la misma de la pantalla Auditorías: lee el perfil y sus últimas publicaciones, lo analiza y propone cambios. NO cambia nada en Instagram. "
      + "La escribe la IA del calendario y gasta créditos: sin confirmado sólo dice qué haría. Antes mira ver_auditorias: puede haber una reciente.",
    inputSchema: {
      type: "object",
      properties: {
        cliente: { type: "string", description: "El nombre o el id del cliente (con su Instagram conectado)." },
        usuario: { type: "string", description: "El @ de Instagram de un prospecto, si no es cliente. Tiene que ser cuenta de empresa o de creador." },
        referentes: { type: "array", items: { type: "string" }, description: "Hasta 3 @ del rubro para comparar." },
        nota: { type: "string", description: "En qué fijarse." },
        confirmado: { type: "boolean", description: "true sólo tras el sí de la persona a gastar créditos." },
      },
    },
    annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: true },
  },
]);

/** Una auditoría entera en texto. Pura. */
export function textoDeAuditoria(f) {
  if (f.estado === "error") return `La auditoría de @${f.usuario} (${dia(f.created_at)}) falló: ${f.error || "sin motivo"}.`;
  if (f.estado !== "listo") return `La auditoría de @${f.usuario} se está haciendo todavía: vuelve a ver_auditorias en un minuto.`;
  const a = leerJSON(f.analisis, {});
  const d = leerJSON(f.datos, {});
  const parte = (nombre, b, extra = []) => {
    const lineas = [b?.comentario, b?.recomendacion && `Qué hacer: ${b.recomendacion}`, ...(b?.recomendaciones ?? []).map((r) => `- ${r}`), ...extra].filter(Boolean);
    return lineas.length ? `${nombre}${b?.estado ? ` (${ESTADO[b.estado] ?? b.estado})` : ""}\n${lineas.map((l) => `  ${l}`).join("\n")}` : "";
  };
  const { hechos, total } = progresoAplicado(itemsParaAplicar(a, d.perfil), limpiarAplicado(f.aplicado));
  return [
    `AUDITORÍA DE @${f.usuario} · ${dia(f.created_at)}${a.puntuacion != null ? ` · ${a.puntuacion} de 100` : ""} (id ${f.id})`,
    a.resumen,
    a.prioridades?.length ? `LO PRIMERO\n${a.prioridades.map((p, i) => `  ${i + 1}. ${p}`).join("\n")}` : "",
    a.fortalezas?.length ? `YA FUNCIONA\n${a.fortalezas.map((x) => `  - ${x}`).join("\n")}` : "",
    parte("FOTO", a.foto),
    parte("NOMBRE", a.nombre, [a.nombre?.propuesta && `Propuesta: ${a.nombre.propuesta}`]),
    parte("BIOGRAFÍA", a.bio, (a.bio?.opciones ?? []).map((o, i) => `Opción ${i + 1}: ${o}`)),
    parte("ENLACE", a.enlace),
    parte("DESTACADOS", a.destacados, (a.destacados?.propuesta ?? []).map((x) => `- ${x.titulo}: ${x.contenido}`)),
    parte("FIJADOS", a.fijados, (a.fijados?.propuesta ?? []).map((x) => `- ${x.titulo}: ${x.idea}`)),
    parte("REJILLA", a.rejilla), parte("CONTENIDO", a.contenido),
    parte("FRENTE A OTROS", a.referentes, (a.referentes?.aprender ?? []).map((x) => `- ${x}`)),
    d.avisosReferentes?.length ? `No se pudo leer: ${d.avisosReferentes.join(" ")}` : "",
    total ? `Aplicado en el perfil: ${hechos} de ${total}. Los cambios los hace la persona en Instagram y los marca en la pantalla Auditorías.` : "",
  ].filter(Boolean).join("\n\n");
}

export function crearHerramientasAuditorias({ env, acceso, resolverCliente, usuario }) {
  return {
    async ver_auditorias({ cliente, usuario: arroba, auditoria_id: id } = {}) {
      if (id) {
        const f = await acceso.leerUno("auditorias", { id: String(id) });
        if (!f) throw new ErrorAuditoria("No encontré esa auditoría. Los ids salen de ver_auditorias sin nada.");
        return textoDeAuditoria(f);
      }
      const c = cliente ? await resolverCliente(cliente) : null;
      const quien = usuarioInstagram(arroba);
      if (arroba && !quien) throw new ErrorAuditoria("Ese usuario de Instagram no parece válido.");
      if (c || quien) {
        const [f] = await acceso.leer("auditorias", c ? { client_id: c.id } : { usuario: quien }, "created_at desc", 1);
        return f ? textoDeAuditoria(f) : `No hay ninguna auditoría de ${c ? c.name : `@${quien}`}. Se hace con auditar_perfil.`;
      }
      const filas = await acceso.leerColumnas("auditorias", ["id", "usuario", "estado", "created_at", "analisis", "client_id"], {}, "created_at desc", 30);
      if (!filas.length) return "Todavía no hay auditorías de perfil. Se hacen con auditar_perfil.";
      return `AUDITORÍAS DE PERFIL (la más reciente primero)\n${filas.map((f) => {
        const p = leerJSON(f.analisis, {}).puntuacion;
        return `· @${f.usuario} · ${dia(f.created_at)} · ${f.estado === "listo" ? (p != null ? `${p} de 100` : "lista") : f.estado}${f.client_id ? "" : " · prospecto"} (id ${f.id})`;
      }).join("\n")}`;
    },

    async auditar_perfil({ cliente, usuario: arroba, referentes = [], nota = "", confirmado } = {}) {
      if (!cliente && !arroba) throw new ErrorAuditoria("¿De quién? Pasa el cliente, o el @ de Instagram de un prospecto.");
      const c = cliente ? await resolverCliente(cliente) : null;
      const quien = c ? c.name : `@${String(arroba).replace(/^@/, "")}`;
      if (confirmado !== true && confirmado !== "true") {
        return `NO SE HIZO NADA TODAVÍA. Haría una auditoría del perfil de Instagram de ${quien}: leer el perfil y sus últimas publicaciones, y proponer cambios (no se cambia nada en Instagram). La escribe la IA del calendario y gasta créditos. Pregúntale a la persona y, con su sí, repite con confirmado: true.`;
      }
      const f = await generarAuditoria(env, acceso, {
        clientId: c?.id ?? null, usuario: String(arroba ?? ""), nota: String(nota ?? ""), usuarioId: usuario?.id ?? null,
        referentes: Array.isArray(referentes) ? referentes.map(String) : String(referentes ?? ""),
      });
      return `${textoDeAuditoria(f)}\n\nQueda en la pantalla Auditorías. Son propuestas: nada cambió en Instagram.`;
    },
  };
}
