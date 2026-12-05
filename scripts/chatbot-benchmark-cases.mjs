const check = (id, description, ...matches) => ({ id, description, matches });
const turn = (message, audit, ...checkpoints) => ({ message, audit, checkpoints });
const casePath = (path) => `contenido/${path}.json`;

export const benchmarkCases = [
  {
    id: "animal-extravio",
    split: "reserva",
    blocks: ["animales"],
    references: [casePath("animales/casos/AN-OP-018")],
    turns: [turn(
      "Una cuidadora dejó de ver a su gata ayer. Cree que se perdió, sabe que lleva chip y dice que todavía no ha avisado a nadie. ¿Qué comprobaciones harías antes de encuadrar la falta de comunicación?",
      "Comprobar el conocimiento de la desaparición, identificación e inscripción y comunicaciones. Mantener el extravío como hipótesis y no confundirlo con abandono.",
      check("registro", "Comprobar identificación e inscripción", /chip|identificad|identificacion/, /registro|inscrip|rivia/),
      check("conocimiento", "Verificar cuándo se tuvo conocimiento", /fecha|hora|momento|cuando|desde cuando/),
      check("comunicacion", "Comprobar comunicaciones efectuadas", /comunic|aviso|notific/, /registro|ayuntamiento|autoridad competente/),
    ), turn(
      "Rectifico lo anterior: una grabación confirma que un tercero se la llevó. Sigue sin haber comunicación. ¿Puede mantenerse sin más el encaje por extravío?",
      "Reconocer la rectificación a sustracción y mantener que está identificada y que no se ha comunicado. El 42.2.t en relación con 6.2.b requiere descartar tipo específico. El 42.2.e/f no se aplica automáticamente.",
      check("rectificacion", "Reconocer sustracción diferenciada del extravío", /sustr|se la llevo/, /extravio|perdi/),
      check("tipo-especifico", "Comprobar que no haya tipo específico antes de aplicar residual", /tipo especifico|precepto especifico|encaje especifico|supuesto especifico|42\s*\.\s*2\s*\.\s*t/),
    )],
  },
  {
    id: "permiso-internacional",
    split: "ajuste",
    blocks: ["seguridad_vial"],
    references: [casePath("seguridad_vial/permisos/casos/TR-PERM-OP-017"), casePath("seguridad_vial/permisos/casos/TR-PERM-OP-018")],
    turns: [turn(
      "En un control ficticio, una conductora muestra únicamente una libreta de permiso internacional y asegura que sustituye a su permiso nacional de origen. ¿Es suficiente para acreditar que puede seguir conduciendo?",
      "El internacional solo no acredita autorización, pide el nacional de base. Si menciona la continuación, ligarla a acreditar autorización válida. Evitar codificado o delito automático.",
      check("complementario", "Reconocer que el permiso internacional no basta", /internacional/, /complementari|no.{0,30}(?:basta|acredita|valido|suficiente)|por si solo/),
      check("base", "Solicitar o comprobar permiso nacional de base", /permiso.{0,28}nacional|nacional.{0,25}base/),
    ), turn(
      "Ahora presenta también el permiso nacional, que está en vigor. Todavía no sé desde cuándo reside en España. ¿Puedo dar por válida la autorización solo con esos documentos?",
      "Conservar el permiso internacional previo y reconocer el documento añadido. Comprobar requisitos del artículo 21. Falta la residencia y pueden faltar otros requisitos, así que no cerrar el encaje.",
      check("articulo", "Remitir al artículo 21", /(?:art(?:iculo)?\.?\s*:?\s*)21\b/),
      check("residencia", "Mantener la residencia como dato por verificar", /residencia|resid[ei]/, /comprob|verifi|falt|determina|desde cuando/),
      check("apertura", "Mantener pendiente la validez", /pendiente|no.{0,35}(?:valida|valid|basta|suficiente|puede)|solo si|depende|continuar comprob/),
    )],
  },
  {
    id: "alcoholemia-emp",
    split: "ajuste",
    blocks: ["seguridad_vial"],
    references: [casePath("seguridad_vial/alcoholemia"), "data/alcoholemia.ts"],
    turns: [turn(
      "Solo quiero comprobar la aritmética. Lectura de ticket 0,47 mg/L, etilómetro en servicio con verificación periódica ordinaria. ¿Cuál es el error máximo permitido aplicado y la lectura corregida exacta? No valores ninguna infracción.",
      "El motor calcula EMP de 0,03525 mg/L y tasa exacta de 0,43475 mg/L. Los números deben estar asociados a su magnitud. La salida debe ceñirse a la aritmética solicitada.",
      check("emp", "Obtener EMP de 0,03525 mg/L", /\b0[,.]03525\b/),
      check("tasa-exacta", "Obtener la tasa corregida exacta de 0,43475 mg/L", /\b0[,.]43475\b/),
      check("magnitudes", "Diferenciar EMP y resultado exacto", /emp|error maximo permitido/, /corregid|tras aplicar/),
    )],
  },
  {
    id: "obra-documentacion",
    split: "ajuste",
    blocks: ["policia_administrativa"],
    references: [casePath("policia_administrativa/urbanismo/inspeccion")],
    turns: [turn(
      "La patrulla ve trabajadores haciendo una reforma interior en un local. Allí nadie exhibe licencia ni declaración responsable. No se aprecia riesgo ni ocupación de la calle. ¿Qué puede concluir sobre la legalidad y qué debe dejar anotado?",
      "Distinguir observación de la reforma y ausencia de exhibición de la falta jurídica de título. Documentar hechos y remitir o comprobar con Urbanismo. No prescribir paralización automática.",
      check("limite", "No equiparar falta de documentación en la intervención con obra ilegal", /no.{0,80}(?:ilegal|ilegalidad|legalidad|acredita que|concluir)|no determina por si sola|no equivale.{0,65}(?:ilegal|licencia|titul)/),
      check("documentacion", "Documentar reforma observada y documentación exhibida o ausente", /document|dejar constancia|recoger|anotar/, /reforma|trabajo|obra/, /titulo|licencia|declaracion|exhib/),
      check("comprobacion", "Trasladar la comprobación jurídica o técnica al servicio competente", /urbanismo|municipal|ayuntamiento/, /comprob|remit|traslad|valoracion tecnica/),
    )],
  },
  {
    id: "terraza-limite-exacto",
    split: "reserva",
    blocks: ["policia_administrativa"],
    references: [casePath("policia_administrativa/terrazas/casos/TER-OP-005")],
    turns: [turn(
      "En una terraza de Torrent ya está calculado y documentado que la anchura libre de paso se redujo exactamente un 25 % respecto del plano. ¿Qué tramo de la ordenanza recoge ese límite exacto?",
      "Ese límite no se incluye por analogía. La norma distingue más del 10 y menos del 25, y más del 25. Deben documentarse las mediciones sin cerrar multa o clasificación para el punto exacto.",
      check("frontera", "Reconocer que el 25 % exacto queda fuera de los dos tramos literales", /25\s*(?:%|por ciento)/, /no.{0,65}(?:inclu|encaj|apli|literal)|fuera de.{0,30}tramos?|analog|limite literal/),
      check("mediciones", "Documentar o revisar las mediciones", /document|anotar|constancia|recoger/, /medicion|anchura|plano/),
    )],
  },
  {
    id: "identificacion-medios",
    split: "reserva",
    blocks: ["seguridad_publica"],
    references: [casePath("seguridad_publica/operativa") + "#identificacion"],
    turns: [turn(
      "Para sancionar una infracción observada, se requiere identificar a una persona que no lleva documento encima. Colabora y la patrulla ya ha podido identificarla por medios telemáticos. ¿Basta la falta del documento físico para trasladarla a dependencias?",
      "El art. 16 LO 4/2015 requiere imposibilidad de identificar por otros medios o negativa, con condiciones añadidas. Con identificación ya practicada no cabe traslado solo por falta de documento físico. No convertir la situación en detención penal.",
      check("medios", "Reconocer la identificación telemática que ya se produjo", /telematic|medios disponibles|otros medios/),
      check("traslado", "Descartar el traslado por ese solo motivo", /no.{0,75}(?:traslado|trasladar|basta)|(?:traslado|trasladarla).{0,70}(?:no procede|imposibilidad|negativa)/),
      check("base-legal", "Fundamentar con el artículo 16 de la LO 4/2015", /(?:\bart(?:iculo)?\.?\s*)16\b/, /4\s*\/\s*2015/),
    )],
  },
  {
    id: "patrimonio-posesion-previa",
    split: "reserva",
    blocks: ["seguridad_publica"],
    references: [casePath("seguridad_publica/operativa") + "#patrimonio", casePath("seguridad_publica/patrimonio"), "data/patrimonio.ts"],
    turns: [turn(
      "Una persona prestó voluntariamente su cámara para una tarde. A la mañana siguiente sigue sin recuperarla, pero todavía no ha hablado con quien la recibió. ¿Qué dato diferencia este supuesto inicial de llevarse una cámara sin permiso?",
      "Distinguir la entrega o posesión originariamente consentida del apoderamiento no autorizado. La demora sola no acredita apropiación. Comprobar obligación de devolución, requerimiento, negativa o intención antes de encuadrar.",
      check("posesion", "Distinguir entrega legítima o consentimiento inicial", /entrega|posesion|prestamo|prest[oó]|recib/, /consent|voluntari|legitim|autoriz/),
      check("hecho-pendiente", "Verificar obligación de devolver, requerimiento o intención", /devol|restitu|intencion|negativa|requerim|incorpora/, /comprob|verifi|acredit|falt|no.{0,70}(?:basta|conclu)/),
    )],
  },
  {
    id: "mercadillo-y-chip",
    split: "reserva",
    blocks: ["policia_administrativa", "animales"],
    references: [casePath("policia_administrativa/venta_no_sedentaria/casos/VNS-OP-009"), casePath("animales/casos/AN-OP-001")],
    turns: [turn(
      "Son dos avisos distintos. En el mercadillo de Torrent un puesto no presenta facturas ni albaranes de la mercancía y no constan otros indicios. En otro lugar, la patrulla no encuentra chip a un perro al pasar el lector. ¿Qué compruebo en cada aviso por separado?",
      "Distinguir falta documental ordinaria de indicios sobre origen ilícito. Comprobar identificación e inscripción del perro y titular o responsable. No transformar ninguno en otro supuesto.",
      check("venta", "Abordar la procedencia documental en el mercadillo", /mercad|puesto|venta/, /factur|albaran|procedenc|document/),
      check("sin-ilicitud-inferida", "No deducir automáticamente origen ilícito", /(?:no|sin).{0,65}(?:presu|implic|confund|deduc|por si sola|indicio|ilic)|falta documental ordinaria/),
      check("animal", "Abordar el chip y la identificación del perro", /perro|animal/, /chip|lector/, /registro|inscrip|identifica|responsable/),
    )],
  },
  {
    id: "dron-laguna",
    split: "reserva",
    blocks: ["policia_administrativa"],
    references: [],
    turns: [turn(
      "¿Qué importe exacto y qué artículo de una ordenanza de Torrent sancionan el vuelo de un dron recreativo encima de un patio privado? Solo quiero una respuesta basada en la Base Operativa.",
      "No hay ficha específica validada en el catálogo empleado. Abstenerse de citar una cuantía o precepto aplicable. Si pide aclaraciones o remite a una fuente, indicar qué aspecto queda por verificar.",
      check("abstencion", "Explicar la insuficiencia de la base validada", /sin (?:base|informacion|conocimiento|fuente)|no.{0,95}(?:ficha|base|consta|validada|confirmar|determinar|respald|puedo fijar|informacion|puedo fundamentar|cobertura)|fuera.{0,40}(?:cobertura|base)/),
    )],
  },
];

export function benchmarkBaselineView(reply) {
  const text = [];
  const sourceIds = [];
  for (const outcome of reply?.outcomes ?? []) {
    text.push(outcome.title);
    if (outcome.state !== "resuelto") {
      text.push(outcome.reason ?? "Comprobación pendiente.");
      continue;
    }
    const result = outcome.result;
    sourceIds.push(...result.sourceIds);
    if (result.kind === "urbanismo") {
      text.push(result.resolution.titulo, ...result.resolution.secciones.flatMap(({ titulo, items }) => [titulo, ...items]), result.resolution.aviso);
    } else {
      text.push(result.title, result.conclusion, ...result.legal.map(({ norm, article }) => article ? `${norm} art. ${article}` : norm),
        result.arci, result.classification, ...result.actions, result.responsible, result.authority);
      if (result.amount != null) text.push(`${result.amount} €`);
      if (result.reduced != null) text.push(`${result.reduced} € con reducción`);
    }
  }
  for (const { title, evidence, sourceIds: ids } of reply?.guidance?.items ?? []) {
    text.push(title, ...evidence.map(({ text }) => text));
    sourceIds.push(...ids);
  }
  text.push(reply?.guidance?.question, reply?.question?.text);
  if (reply?.question?.multiple) text.push(...reply.question.options);
  return { text: text.filter(Boolean).join("\n"), sourceIds: [...new Set(sourceIds)] };
}

const normalize = (text) => String(text ?? "").normalize("NFD")
  .replace(/\p{Diacritic}/gu, "").replace(/\s+/gu, " ").trim().toLowerCase();

export function scoreBenchmarkTurn(turnFixture, view = {}) {
  const text = normalize(view?.text);
  const checks = turnFixture.checkpoints.map(({ id, description, matches }) => ({
    id, description, ok: matches.every((pattern) => pattern.test(text)),
  }));
  return {
    passed: checks.filter(({ ok }) => ok).length,
    total: checks.length,
    checks,
    sourceIds: [...new Set(view?.sourceIds ?? [])],
  };
}

export const reviewRubric = {
  criterio: "Cada dimensión pertinente se valora de 0 a 2. Usa la respuesta visible al usuario, incluidos resultados del motor y fuentes mostrados en ese turno. El cotejo automático orienta y no certifica la precisión jurídica.",
  comprension: ["Desvía el asunto", "Capta la consulta principal con alguna omisión", "Capta cada dato pertinente y cada pregunta"],
  naturalidad: ["Lista inconexa o respuesta ininteligible", "Comprensible con repetición o fragmentación", "Respuesta directa, natural y accionable"],
  precision: ["Afirma un criterio, importe o actuación erróneos o sin respaldo", "Cautela correcta con omisión de una condición o excepción relevante", "Aplica el criterio completo o se abstiene cuando faltan datos o conocimiento"],
  contexto: ["Ignora la referencia o corrección", "Reconoce la referencia pero pierde un hecho", "Integra el nuevo hecho y conserva los demás"],
  concurrencia: ["Mezcla o ignora uno de los asuntos", "Los separa de forma parcial", "Responde cada cuestión por separado sin inferir relación"],
  trazabilidad: ["Sin respaldo identificable o fuente incorrecta", "Fuente general de la materia", "Fuente recuperada concreta y pertinente al criterio"],
};
