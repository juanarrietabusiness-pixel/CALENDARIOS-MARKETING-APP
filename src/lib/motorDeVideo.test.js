import { describe, it, expect } from "vitest";
import { motorEfectivo, motorValido, motoresParaTodo, porQueNo, avisoDeMotor, motorPara, RECOMENDADO } from "./motorDeVideo";
import { modeloPorId } from "./estudioCatalogo";
import { modeloParaClips, modeloRecomendadoParaReel } from "./reelPedidos";
import { duracionesDeReel } from "./duracionesVideo";
import { modeloParaProducto } from "./videoProductoEstudio";
import { planDeMejora } from "./mejoraVideo";

const KIE = { kie: true };

describe("el motor de los videos: recomendado o uno para todo", () => {
  it("lo del cliente manda sobre lo de la agencia; «recomendado» lo saca del motor único", () => {
    expect(motorEfectivo("", null)).toBe("");
    expect(motorEfectivo("", "kling-3-kie")).toBe("kling-3-kie");
    expect(motorEfectivo("muse-video-2-kie", "kling-3-kie")).toBe("muse-video-2-kie");
    expect(motorEfectivo(RECOMENDADO, "kling-3-kie")).toBe("");
    // Un motor que se retiró, en pausa o de imagen se lee como «Recomendado»: no rompe nada.
    expect(motorEfectivo("retirado-kie", "otro-que-no-existe")).toBe("");
    for (const id of ["topaz-video-kie", "gemini-omni-1-2-kie", "kling-2-6-movimiento-kie", "prueba-video", "", null]) expect(motorValido(id), String(id)).toBe(false);
  });

  it("los que se pueden escoger: con llave, los dos recomendados primero", () => {
    const ids = motoresParaTodo(KIE).map((m) => m.id);
    expect(ids.slice(0, 2)).toEqual(["minimax-h3-kie", "muse-video-2-kie"]);
    expect(ids).toContain("kling-3-kie");
    expect(ids.every(motorValido)).toBe(true);
    expect(motoresParaTodo({})).toEqual([]);
  });

  it("cuando no puede, dice por qué y con cuál va; nunca lo cambia callado", () => {
    expect(porQueNo("muse-video-2-kie", { final: true })).toMatch(/imagen final/);
    expect(porQueNo("minimax-h3-kie", { segundos: 20 })).toBe("hace hasta 15 s");
    expect(porQueNo("kling-3-kie", { video: true })).toMatch(/no sigue un video/);
    expect(porQueNo("minimax-h3-kie", { soloFinal: true, segundos: 5 })).toBe("");
    expect(porQueNo("minimax-h3-kie", {}, {})).toBe("no tiene llave");
    expect(avisoDeMotor("", modeloPorId("minimax-h3-kie"))).toBe("");
    expect(avisoDeMotor("minimax-h3-kie", modeloPorId("minimax-h3-kie"))).toBe("");
    const r = motorPara(KIE, "minimax-h3-kie", { segundos: 20 });
    expect(r.modelo.id).toBe("muse-video-2-kie");
    expect(r.aviso).toBe("Tu motor para todo es MiniMax H3, pero hace hasta 15 s: esta vez va con Muse Video 2.");
    expect(motorPara(KIE, "kling-3-kie", { inicial: true })).toMatchObject({ modelo: { id: "kling-3-kie" }, aviso: "" });
    expect(motorPara(KIE).modelo.id).toBe("minimax-h3-kie");
  });

  it("uno para todo sale puesto en el reel, los clips y el producto; si no sirve, el recomendado", () => {
    expect(modeloParaClips(KIE, "wan-3-kie").id).toBe("wan-3-kie");
    expect(modeloRecomendadoParaReel(KIE, "wan-3-kie").id).toBe("wan-3-kie");
    expect(modeloParaProducto(KIE, "kling-3-kie").id).toBe("kling-3-kie");
    expect(modeloParaProducto(KIE, "muse-video-2-kie").id).toBe("minimax-h3-kie"); // Muse no fija la imagen final
    // Un motor que anima una imagen lleva el reel por clips; uno que no, en UN video en lo que haga.
    expect(duracionesDeReel(KIE, "muse-video-2-kie").every((d) => d.ruta === "clips" && d.modelos[0] === "muse-video-2-kie")).toBe(true);
    const omni = duracionesDeReel(KIE, "gemini-omni-video-kie");
    expect(omni.find((d) => d.segundos === 10)).toMatchObject({ ruta: "uno" });
    expect(omni.find((d) => d.segundos === 10).modelos[0]).toBe("gemini-omni-video-kie");
    expect(omni.find((d) => d.segundos === 30)).toMatchObject({ ruta: "clips" });
  });
});

describe("mejorar un video: el motor se escoge con el precio delante", () => {
  const video = { archivoId: "a", clave: "clientes/c/a.mp4", duracion: 12, ancho: 720, alto: 1280 };
  const plan = (o) => planDeMejora({ video, activos: KIE, modo: "cambiar", instruccion: "cambia la taza", ...o });

  it("trae los que pueden, con lo que cuesta cada uno y el recomendado", () => {
    const p = plan();
    expect(p.modelo.id).toBe("minimax-h3-kie");
    expect(p.motores[0]).toMatchObject({ id: "minimax-h3-kie", recomendado: true });
    expect(p.motores[0].costo).toBeCloseTo(p.costo);
    expect(p.motores.some((m) => m.id === "kling-3-kie")).toBe(false); // no sigue un video
    expect(p.motores.filter((m) => m.recomendado)).toHaveLength(1);
  });

  it("el escogido vale para ese video; el de siempre, si puede; si no, avisa", () => {
    expect(plan({ modelo: "muse-video-2-kie" })).toMatchObject({ modelo: { id: "muse-video-2-kie" }, pasos: [{ pedido: { modelo: "muse-video-2-kie" } }] });
    expect(plan({ motor: "muse-video-2-kie" }).modelo.id).toBe("muse-video-2-kie");
    expect(plan({ motor: "muse-video-2-kie" }).aviso).toBeUndefined();
    expect(plan({ motor: "kling-3-kie" }).aviso).toMatch(/Kling 3\.0.*no sigue un video.*MiniMax H3/);
    expect(plan({ modelo: "kling-3-kie" })).toMatchObject({ ok: false, error: expect.stringMatching(/no sigue un video/) });
  });

  it("todo motor ofrecido da un plan entero, con la duración que de verdad pide y sus ajustes válidos", () => {
    const casos = [
      { modo: "cambiar" }, { modo: "look", look: "dorada" }, { modo: "angulos", angulos: ["cerca", "general", "lateral"] },
      { modo: "alargar", hacia: "final", segundos: 10 }, { modo: "alargar", hacia: "inicio" }, { modo: "gancho-ia", textos: ["uno", "dos"] }, { modo: "cierre-ia", idea: "el producto en la mesa" },
    ];
    for (const c of casos) {
      const base = plan(c);
      expect(base.ok, `${JSON.stringify(c)} ${base.error}`).toBe(true);
      for (const m of base.motores) {
        const p = plan({ ...c, modelo: m.id });
        expect(p.ok, `${c.modo} ${m.id} ${p.error}`).toBe(true);
        expect(p.costo, `${c.modo} ${m.id}`).toBeCloseTo(m.costo, 2);
        const cat = modeloPorId(m.id);
        for (const { pedido } of p.pasos) {
          expect(pedido.modelo).toBe(m.id);
          for (const [k, v] of Object.entries(pedido.ajustes)) expect(cat.ajustes[k]?.valores, `${m.id} ${k}=${v}`).toContain(v);
          if (pedido.medios.end) expect(cat.soloFinal, m.id).toBe(true);
          if (pedido.medios.start) expect(cat.inicial, m.id).toBeTruthy();
        }
      }
    }
  });
});
