import { readFile, readdir, writeFile } from "node:fs/promises";
import { fileURLToPath, pathToFileURL } from "node:url";
import { build } from "esbuild";

const root = new URL("../", import.meta.url);

const filesByUse = {
  "_generado/casos.json": ["índice derivado", "Las fichas publicadas se incorporan desde sus archivos originales."],
  "_plantillas/caso-operativo.json": ["plantilla", "Formato de edición sin uso operativo."],
  "estructura/modulos.json": ["navegación", "Módulos del catálogo."],
  "estructura/categorias.json": ["navegación", "Materias del catálogo."],
  "biblioteca/documentos.json": ["índice derivado", "Destinos de los documentos en Biblioteca."],
  "biblioteca/metadatos.json": ["referencia", "Metadatos canónicos de los documentos."],
  "biblioteca/grupos-fuentes.json": ["navegación", "Grupos de Biblioteca."],
  "juridico/articulos_penales.json": ["referencia", "Preceptos con texto validado. Los pendientes permanecen inventariados."],
  "juridico/fuentes.json": ["referencia", "Fuentes oficiales y limitaciones de acceso."],
  "juridico/reglas_generales_y_comunes.json": ["motor tradicional", "Reglas transversales. Su aplicación requiere el recorrido pertinente."],
  "policia_administrativa/establecimientos/inspeccion.json": ["catálogo", "Controles, condiciones, acumulación y ANEXO."],
  "policia_administrativa/urbanismo/inspeccion.json": ["motor compartido", "Rutas, comprobaciones y salidas de Urbanismo."],
  "policia_administrativa/venta_no_sedentaria/regimen_sancionador.json": ["motor tradicional", "Régimen ligado a las fichas de Venta."],
  "seguridad_publica/operativa.json": ["catálogo", "Conceptos y comprobaciones de Seguridad Pública."],
  "seguridad_publica/patrimonio.json": ["catálogo", "Fronteras consultables y reglas ligadas al motor tradicional de Patrimonio."],
  "seguridad_vial/alcoholemia.json": ["catálogo", "Calculadora, procedimiento de pruebas, EMP, tramos y fuentes."],
  "seguridad_vial/itv/arbol.json": ["histórico", "Árbol contrastado en Fase 4. La ejecución usa fichas vigentes y medidas canónicas."],
  "seguridad_vial/itv/conceptos.json": ["apoyo de ficha", "Índice de conceptos de ITV."],
  "seguridad_vial/itv/fichas_juridicas.json": ["apoyo de ficha", "Fichas jurídicas y comprobaciones ligadas a ITV."],
  "seguridad_vial/itv/medidas.json": ["apoyo de ficha", "Medidas ITV, con posicionamiento por caso en medidas_por_caso.json."],
  "seguridad_vial/itv/reglas.json": ["apoyo de ficha", "Reglas ligadas a ITV. El asistente usa las fichas del recorrido."],
  "seguridad_vial/medidas.json": ["motor compartido", "Medidas transversales de tráfico."],
  "seguridad_vial/medidas_por_caso.json": ["motor compartido", "Planes de medida asociados a cada ficha y categoría."],
  "seguridad_vial/permisos/ayudas.json": ["referencia", "Ayuda del artículo 21 y destinos de Permisos."],
  "seguridad_vial/permisos/fichas_juridicas.json": ["apoyo de ficha", "Fichas jurídicas vinculadas a Permisos."],
  "seguridad_vial/permisos/reglas.json": ["apoyo de ficha", "Reglas y criterios remitidos por el recorrido de Permisos."],
  "seguridad_vial/permisos/subgrupos.json": ["navegación", "Pérdida de vigencia, permiso extranjero y otros permisos."],
  "seguridad_vial/seguro/arbol.json": ["histórico", "Árbol contrastado en Fase 4. La ejecución usa fichas vigentes y variantes ARCI."],
  "seguridad_vial/seguro/fichas_juridicas.json": ["apoyo de ficha", "Índice jurídico vinculado al seguro."],
  "seguridad_vial/seguro/medidas.json": ["apoyo de ficha", "Medidas y activación asociadas al seguro."],
  "seguridad_vial/seguro/reglas.json": ["apoyo de ficha", "Criterios ligados al seguro convencional y variantes."],
  "seguridad_vial/vmp/guia.json": ["catálogo", "Áreas, casos prácticos, transitorios e infracciones de VMP/VPL."],
};

async function readContentFiles() {
  const list = await readdir(new URL("contenido/", root), { recursive: true, withFileTypes: true });
  const base = fileURLToPath(new URL("contenido/", root));
  const results = [];
  for (const record of list.filter((entry) => entry.isFile())) {
    const path = record.parentPath.slice(base.length).replace(/^\//, "") + "/" + record.name;
    const relative = path.replace(/^\//, "");
    if (relative.endsWith(".md")) {
      results.push({ archivo: relative, uso: "guía editorial" });
      continue;
    }
    const value = JSON.parse(await readFile(new URL("contenido/" + relative, root), "utf8"));
    if (relative.includes("/casos/")) {
      results.push({ archivo: relative, uso: "ficha canónica", unidad: value.id, estadoEditorial: value.estado });
      continue;
    }
    const entry = filesByUse[relative];
    if (!entry) throw new Error(`Falta clasificar contenido/${relative} en el inventario`);
    const [uso, alcance] = entry;
    results.push({ archivo: relative, uso, alcance, entradas: Array.isArray(value) ? value.length : undefined });
  }
  return results.sort((a, b) => a.archivo.localeCompare(b.archivo));
}

export async function buildKnowledgeInventory() {
  const { outputFiles } = await build({
    absWorkingDir: fileURLToPath(root), entryPoints: ["lib/operational/knowledge/inventory.ts"],
    bundle: true, write: false, format: "esm", platform: "node", target: "es2022", legalComments: "none",
  });
  const { knowledgeInventory } = await import("data:text/javascript;base64," + Buffer.from(outputFiles[0].text).toString("base64"));
  const inventory = knowledgeInventory();
  const archivos = await readContentFiles();
  const paths = new Map(archivos.filter(({ unidad }) => unidad).map(({ unidad, archivo }) => [unidad, archivo]));
  const indexed = new Set(inventory.unidades.map(({ id }) => id));
  for (const { estadoEditorial, unidad, archivo } of archivos) {
    if (estadoEditorial === "validado" && !indexed.has(unidad)) throw new Error(`Ficha validada sin catalogar: ${archivo}`);
  }
  return {
    ...inventory,
    unidades: inventory.unidades.map((unit) => ({ ...unit, archivoFicha: paths.get(unit.id) })),
    archivos,
    dependencias: [
      { archivo: "data/catalogo-penal.ts", uso: "Motor penal. Inventario de subtipos y penas pendientes." },
      { archivo: "data/seguridad-publica.ts", uso: "Recorridos de drogas, agentes, armas y seguridad ciudadana." },
      { archivo: "data/patrimonio.ts", uso: "Motor de Patrimonio." },
      { archivo: "data/procesal-penal.ts", uso: "Motor procesal compartido." },
      { archivo: "data/derivaciones-penales.ts", uso: "Derivaciones de fichas a preceptos validados." },
      { archivo: "data/paquete_animales_v0_2_validado.json", uso: "Paquete histórico conservado. Las fichas publicadas se inventarían desde contenido/animales." },
      { archivo: "app/terraces.tsx", uso: "Resolución tradicional de terrazas con condiciones y cálculos." },
      { archivo: "app/convivencia.tsx", uso: "Resolución tradicional de convivencia con derivaciones específicas." },
      { archivo: "app/non-sedentary-sales.tsx", uso: "Resolución tradicional de Venta y régimen sancionador." },
      { archivo: "public/documentos/", uso: "PDF enlazados en Biblioteca. Sus bytes no se envían al proveedor." },
      { archivo: "public/imagenes/", uso: "Guías visuales accesibles en los recorridos tradicionales." },
    ],
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const inventory = await buildKnowledgeInventory();
  if (process.argv[2]) await writeFile(process.argv[2], JSON.stringify(inventory, null, 2) + "\n");
  console.log(JSON.stringify({ totales: inventory.totales, modulos: inventory.modulos, archivos: inventory.archivos.length, referencias: inventory.referencias.length }));
}
