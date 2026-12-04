import { readFile, writeFile } from "node:fs/promises";
import { buildKnowledge } from "./construir-indice-asistente.mjs";
import { createRetriever, groundedReply } from "../supabase/functions/consultar-fichas/retrieval.mjs";
import { geminiGrounding } from "../supabase/functions/consultar-fichas/gemini.mjs";

if (!process.env.GEMINI_API_KEY) throw new Error("GEMINI_API_KEY ausente");
const cases = JSON.parse(await readFile(new URL("../contenido/_generado/casos.json", import.meta.url)));
const categories = JSON.parse(await readFile(new URL("../contenido/estructura/categorias.json", import.meta.url)));
const retrieve = createRetriever(buildKnowledge(cases, categories).knowledge);
const scenarios = [
  ["Venta", "VNS-OP-001"],
  ["Tengo un perro que no está vacunado ni registrado en RIVIA", "AN-OP-010"],
  ["Tengo un vehículo circulando sin seguro y con la ITV caducada", "TR-SOA-OP-001"],
  ["Hay un establecimiento con mesas en la vía pública", "policia_administrativa_terrazas"],
  ["Un turismo circula con la ITV caducada", "TR-ITV-OP-001"],
  ["Un coche está estacionado en la vía pública con la ITV vencida", "TR-ITV-OP-002"],
  ["Circula un turismo y la consulta confirma que carece de seguro obligatorio", "TR-SOA-OP-001"],
  ["Un coche estacionado carece de póliza de seguro en vigor", "TR-SOA-OP-002"],
  ["Conduce un turismo y no tiene permiso de conducir", "seguridad_vial_permisos"],
  ["Un patinete eléctrico circula por la acera", "seguridad_vial_vmp"],
  ["En un puesto ambulante se vende sin autorización municipal", "VNS-OP-001"],
  ["Un puesto del mercadillo vende fuera del horario autorizado", "VNS-OP-004"],
  ["Un vendedor ambulante ocupa un lugar diferente al autorizado", "VNS-OP-006"],
  ["Una terraza de bar coloca mesas sin autorización", "policia_administrativa_terrazas"],
  ["Un bar mantiene la terraza con mesas fuera del horario autorizado", "policia_administrativa_terrazas"],
  ["Un perro no tiene microchip identificativo", "AN-OP-001"],
  ["Un perro está identificado pero no consta censado", "AN-OP-002"],
  ["Un perro potencialmente peligroso va sin bozal", "AN-OP-006"],
  ["Un perro va suelto sin correa por la calle", "AN-OP-014"],
  ["El responsable no recoge los excrementos de su perro", "AN-OP-013"],
  ["Un perro no tiene puesta la vacuna antirrábica obligatoria", "AN-OP-010"],
  ["Un local genera ruidos de madrugada que molestan a los vecinos", "policia_administrativa_convivencia"],
  ["Unas obras de reforma se realizan sin licencia municipal", "policia_administrativa_urbanismo"],
  ["Una obra hace ruido a las tres de la madrugada", "policia_administrativa_convivencia"],
  ["Un establecimiento público funciona sin la licencia de actividad", "policia_administrativa_establecimientos_actividades"],
  ["Un conductor ha dado 0,44 mg/L en el etilómetro", "seguridad_vial_alcoholemia"],
  ["Un vehículo circula con ITV desfavorable", "seguridad_vial_itv"],
  ["Un turismo circula sin seguro y además tiene ITV caducada", "TR-ITV-OP-001"],
  ["Un perro está sin microchip y además suelto por la calle", "AN-OP-014"],
  ["Un bar tiene mesas y sillas ocupando la acera", "policia_administrativa_terrazas"],
  ["Un vendedor ocupa la calle con un puesto de venta y no exhibe autorización", "policia_administrativa_venta_no_sedentaria"],
  ["¿Qué ocurre con la ITV vencida de un turismo?", "seguridad_vial_itv"],
  ["Un turismo tiene la ITV caducada. ¿Qué cambia si estaba estacionado?", "TR-ITV-OP-002"],
  ["Una persona vende bizcochos en su cocina para su familia", "none"],
];

const previous = process.argv.includes("--resume")
  ? JSON.parse(await readFile(new URL("../docs/auditoria-gemini-real.json", import.meta.url))) : null;
let attempts = previous?.attempts ?? 0;
let usage = null;
let status = null;
const fetcher = async (url, options) => {
  attempts++;
  const response = await fetch(url, options);
  status = response.status;
  const payload = await response.json();
  usage = payload.usageMetadata ?? null;
  return Response.json(payload, { status: response.status });
};
const answer = geminiGrounding({ apiKey: process.env.GEMINI_API_KEY, fetcher });
const rows = previous?.rows ?? [];
const pending = process.argv.includes("--repair")
  ? rows.flatMap((row, i) => row.outcome === "pass" || row.outcome === "pass_local_none" ? [] : [i])
  : Array.from({ length: scenarios.length - rows.length }, (_, i) => rows.length + i);
for (const [position, i] of pending.entries()) {
  const [text, expected] = scenarios[i];
  const history = [{ user: text }];
  const candidates = retrieve(history);
  usage = null;
  status = null;
  const row = { n: i + 1, text, expected, retrieved: candidates.map(({ id }) => id) };
  if (!candidates.length) {
    row.outcome = expected === "none" ? "pass_local_none" : "fail_retrieval";
  } else {
    try {
      row.selection = await answer(history, candidates);
      row.reply = groundedReply(row.selection, candidates, history);
      row.outcome = expected === "none"
        ? row.reply.kind === "none" ? "pass" : "fail"
        : row.reply.matches?.some(({ id }) => id === expected || candidates.find((candidate) => candidate.id === id)?.category === expected)
          ? "pass" : "fail";
    } catch (error) {
      row.outcome = "error";
      row.error = error.message;
    }
  }
  row.status = status;
  row.usage = usage;
  rows[i] = row;
  await writeFile(new URL("../docs/auditoria-gemini-real.json", import.meta.url), JSON.stringify({ model: "gemini-3.1-flash-lite", attempts, rows }, null, 2));
  console.log(JSON.stringify({ n: row.n, outcome: row.outcome, error: row.error, retrieved: row.retrieved, matches: row.reply?.matches?.map(({ id }) => id), kind: row.reply?.kind, status, tokens: usage?.totalTokenCount }));
  if (status === 429) break;
  if (position < pending.length - 1) await new Promise((resolve) => setTimeout(resolve, 4000));
}
