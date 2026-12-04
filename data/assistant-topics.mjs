// El catálogo aporta los nombres y términos editoriales. Estas expresiones cubren
// el vocabulario de consulta que no coincide literalmente con el de las fichas.
export const topicAliases = {
  animales: ["perro", "can", "mascota", "gato"],
  animales_identificacion: ["chip", "microchip", "censo animal", "rivia", "registrado en rivia"],
  animales_sanidad: ["vacunación", "vacunado", "vacunada", "sin vacunar", "no vacunado", "vacuna antirrábica"],
  animales_ppp: ["ppp", "perro peligroso", "perro de raza peligrosa", "bozal", "seguro del perro"],
  animales_convivencia: ["caca de perro", "perro suelto", "suelto", "suelta", "sin correa", "ladridos"],
  seguridad_vial: ["tráfico", "tránsito"],
  seguridad_vial_itv: ["itv", "inspección técnica", "revisión del coche"],
  seguridad_vial_seguro: ["soa", "póliza del coche", "seguro obligatorio", "seguro del vehículo", "seguro del coche"],
  seguridad_vial_permisos: ["carné", "carnet", "carnet de conducir", "sin carnet"],
  seguridad_vial_vmp: ["patín eléctrico", "patinete", "patinete eléctrico", "vmp", "vpl"],
  policia_administrativa_venta_no_sedentaria: ["venta", "venta ambulante", "venta callejera", "mercadillo", "puesto ambulante", "vns", "top manta"],
  policia_administrativa_convivencia: ["ruido", "ruidos", "jaleo", "bulla", "música alta", "música a tope", "ruido de obra"],
  policia_administrativa_terrazas: ["terraza", "velador", "mesas y sillas", "mesas en la vía pública", "mesas en vía pública", "mesas de un establecimiento"],
  policia_administrativa_urbanismo: ["reforma", "zanja", "cala", "licencia de obra"],
};

export const ambiguousTerms = [
  {
    terms: ["seguro", "póliza"],
    ids: ["seguridad_vial_seguro", "animales_ppp"],
    question: "¿Hablas del seguro de un vehículo, incluido un patinete, o del seguro relacionado con un perro potencialmente peligroso?",
  },
  {
    terms: ["obra", "obras"],
    ids: ["policia_administrativa_urbanismo", "policia_administrativa_convivencia"],
    question: "¿La consulta es por la licencia o la ocupación de la vía pública, o por el ruido o el horario de las obras?",
  },
  {
    terms: ["licencia", "permiso"],
    ids: ["seguridad_vial_permisos", "policia_administrativa_establecimientos_actividades", "policia_administrativa_urbanismo", "animales_ppp"],
    question: "¿De qué clase de licencia o permiso hablas? Por ejemplo, de conducción, de actividad, de obra o de tenencia de un perro potencialmente peligroso.",
  },
];

// Preguntas editoriales sobre hechos observables. Los patrones solo sirven para
// saltar preguntas ya contestadas y decidir cuándo conviene consultar las fichas.
export const factQuestions = {
  animales: [[null, "¿Qué ocurrió con el animal? Por ejemplo, ¿estaba suelto, hay dudas sobre su identificación o causó algún daño o molestia?"]],
  animales_identificacion: [[null, "¿Qué se comprobó sobre el microchip, el censo o los datos de registro del animal?"]],
  animales_ppp: [[/\b(?:ppp|peligros[oa]s?)\b/, "¿Qué datos se han comprobado sobre el perro y por qué podría tratarse de un PPP?"],
    [null, "¿Qué observaste sobre la correa, el bozal, la licencia o el seguro, y dónde estaba el perro?"]],
  animales_convivencia: [[null, "¿Qué hacía el animal, dónde ocurrió y había alguna persona a su cargo?"]],
  seguridad_vial_itv: [[/\b(?:caducad[ao]|vencid[ao]|desfavorable|negativa|favorable|en vigor|nunca)\b/, "¿Qué estado de la ITV consta en la documentación o en la consulta del vehículo?"],
    [/\b(?:circul\w*|estacion\w*|aparc\w*|en marcha)\b/, "¿El vehículo estaba circulando o estacionado?"]],
  seguridad_vial_seguro: [
    [/\b(?:turismo|coche|moto|motocicleta|ciclomotor|patinete|vmp|vpl|furgoneta|camion)\b/, "¿De qué tipo de vehículo se trata?"],
    [/\b(?:circul\w*|estacion\w*|aparc\w*|en marcha)\b/, "¿El vehículo estaba circulando o estacionado?"],
    [/\b(?:sin seguro|carece de seguro|en vigor|caducad[oa]|no consta|vencid[oa])\b/, "¿Qué se comprobó sobre el seguro y con qué documentación o consulta?"],
  ],
  seguridad_vial_permisos: [[null, "¿Qué tipo de vehículo conducía y qué se comprobó sobre la clase, la vigencia o la existencia del permiso?"]],
  seguridad_vial_vmp: [[null, "¿Qué observaste del patinete y qué quieres comprobar: circulación, documentación y seguro, o sus características técnicas?"]],
  seguridad_vial_alcoholemia: [[null, "¿Qué se observó en la prueba de alcoholemia? Si hubo una lectura individual, indica la cifra y la unidad."]],
  policia_administrativa_venta_no_sedentaria: [[/\b(?:mercadillo|mercado|puesto|ambulante|calle)\b/, "¿Se trata de venta en un mercado, un puesto ambulante u otro lugar? Describe qué observaste y si se comprobó la autorización, el horario o la ubicación."],
    [null, "¿Qué observaste en la venta y qué se comprobó sobre la autorización, el horario o el lugar del puesto?"]],
  policia_administrativa_terrazas: [[null, "¿Se trata de una terraza de hostelería? ¿Qué observaste sobre el horario, la ocupación del espacio o la autorización?"]],
  policia_administrativa_convivencia: [[null, "¿Qué provocaba la molestia, dónde y a qué hora ocurrió? Por ejemplo, ¿procedía de una vivienda, un local, una obra o la vía pública?"]],
  policia_administrativa_urbanismo: [[null, "¿Qué obra o intervención se observó, dónde se hacía y qué se ha comprobado sobre la licencia o la ocupación de la vía pública?"]],
  policia_administrativa_establecimientos_actividades: [[null, "¿Qué clase de establecimiento o actividad es y qué observaste durante la comprobación?"]],
};

// Amplía la recuperación de fichas solo cuando su palabra clave pertenece al grupo.
export const retrievalKeywordGroups = {
  seguridad_vial_itv: [["caducada", "vencida", "pasada"], ["estacionado", "aparcado"]],
  seguridad_vial_seguro: [["turismo", "coche"], ["estacionado", "aparcado"]],
  animales_identificacion: [["microchip", "chip"]],
  policia_administrativa_venta_no_sedentaria: [["venta", "vender", "venden", "vende", "vendía", "venta ambulante", "venta callejera"], ["mercado", "mercadillo"]],
  policia_administrativa_convivencia: [["ruido", "ruidos", "jaleo", "bulla", "música alta", "música a tope"]],
};
