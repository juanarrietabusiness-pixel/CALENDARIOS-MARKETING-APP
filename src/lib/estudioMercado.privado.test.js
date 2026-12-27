import { describe, it, expect } from "vitest";
import { limpiarProducto, lineaDeProducto, catalogoATexto, usaInventario } from "./estudioMercado";
import { cantidadesDelCatalogo, problemasDeTexto } from "./revisionMes";

describe("un producto: lo público y lo privado", () => {
  const p = limpiarProducto({ nombre: "Sofá Roma", precio: "$450", precioPrivado: true, detalle: "Tres puestos.\nTela antimanchas.", notaPrivada: "Costo $210, proveedor Luis" });

  it("guarda el detalle y la nota privada, y marca el precio que no se publica", () => {
    expect(p).toMatchObject({ precioPrivado: true, detalle: "Tres puestos.\nTela antimanchas.", notaPrivada: "Costo $210, proveedor Luis" });
    expect(limpiarProducto({ nombre: "Mesa" })).toMatchObject({ precioPrivado: false, detalle: "", notaPrivada: "" });
  });

  it("a la IA le llega el detalle y la orden de no escribir el precio; la nota privada, nunca", () => {
    const linea = lineaDeProducto(p);
    expect(linea).toContain("detalle: Tres puestos.; Tela antimanchas.");
    expect(linea).toContain("PRIVADO: NO se escribe en ninguna pieza");
    expect(catalogoATexto([p])).not.toContain("proveedor");
    expect(catalogoATexto([p])).not.toContain("210");
  });

  it("la revisión señala una pieza que escribe un precio privado", () => {
    const precios = cantidadesDelCatalogo([p, { nombre: "Mesa", precio: "$90" }]);
    expect([...precios]).toEqual(["90"]);
    expect(problemasDeTexto({ descripcion: "El Sofá Roma a $450. Escríbenos." }, { precios }).map((x) => x.codigo)).toContain("precio");
    expect(problemasDeTexto({ descripcion: "La mesa a $90. Escríbenos." }, { precios }).map((x) => x.codigo)).not.toContain("precio");
  });

  it("el inventario se enciende solo cuando algún producto dice cuánto hay", () => {
    expect(usaInventario([{ nombre: "A" }])).toBe(false);
    expect(usaInventario([{ nombre: "A" }, { nombre: "B", stock: "bajo" }])).toBe(true);
  });
});
