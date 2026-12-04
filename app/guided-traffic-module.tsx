"use client";

import { useMemo, useState, useSyncExternalStore, type ReactNode } from "react";
import Image from "next/image";
import type { OperationalCase } from "@/data/types";
import {
  classifyVmp,
  resolveNonVmpRoute,
  resolveVmpCirculation,
  resolveVmpDocumentation,
  resolveVmpInsurance,
  resolveVmpMinor,
  resolveVmpPracticalCase,
  resolveVmpTechnical,
  vmpGuide,
  type VmpCategory,
  type VmpClassificationInput,
  type VmpCirculationFacts,
  type VmpCirculationResult,
  type VmpDocumentationResult,
  type VmpInfraction,
  type VmpInsuranceResult,
  type VmpOperationalOutput,
} from "@/data/vmp";
import { AlcoholemiaView } from "./alcoholemia";
import { SourceLinks } from "./source-links";
import { publicPath } from "@/lib/public-path";

type BooleanValue = boolean | null;
type AreaId = (typeof vmpGuide.areas)[number]["id"];
type ViewId = AreaId | "casos";
type VmpGuideViewProps = { onOpenCase: (item: OperationalCase) => void; cases: OperationalCase[]; initialView?: ViewId; initialCaseId?: string };
const vmpAreaIcon = (id: AreaId) => vmpGuide.areas.find((area) => area.id === id)?.icono ?? "🛴";

const euro = new Intl.NumberFormat("es-ES", { style: "currency", currency: "EUR", maximumFractionDigits: 0 });
const noDateSubscription = () => () => {};
const initialFacts: VmpClassificationInput = {
  electric: null,
  seats: null,
  hasSeat: null,
  selfBalancing: null,
  factoryMaxSpeed: null,
  mass: null,
  meetsOtherRequirements: null,
  modified: false,
  observedMaxSpeed: null,
};

function localToday(): string {
  const today = new Date();
  return `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}-${String(today.getDate()).padStart(2, "0")}`;
}

export function VmpGuideView({ onOpenCase, cases, initialView, initialCaseId }: VmpGuideViewProps) {
  const [view, setView] = useState<ViewId | null>(initialView ?? null);
  const [practicalCaseId, setPracticalCaseId] = useState<string | null>(initialCaseId ?? null);
  const [facts, setFacts] = useState<VmpClassificationInput>(initialFacts);
  const deviceToday = useSyncExternalStore(noDateSubscription, localToday, () => "");
  const [selectedDate, setAsOf] = useState<string | null>(null);
  const asOf = selectedDate ?? deviceToday;

  const openCaseId = (caseId: string | null) => {
    const item = cases.find((candidate) => candidate.id === caseId);
    if (item) onOpenCase(item);
  };

  if (view === "alcohol") return <AlcoholemiaView initialVehicle="vmp" backLabel="← Volver a VMP y VPL" onBack={() => setView(null)} />;

  return (
    <section className="vmp-guide">
      <header className="vmp-hero">
        <div className="vmp-hero-icon" aria-hidden="true">🛴</div>
        <div><span className="kicker">SEGURIDAD VIAL · GUÍA OPERATIVA</span><h2>{vmpGuide.titulo}</h2><p>{vmpGuide.subtitulo}</p></div>
      </header>

      {view == null ? (
        <>
          <div className="vmp-area-grid" aria-label="Siete áreas operativas VMP y VPL">
            {vmpGuide.areas.slice().sort((a, b) => a.orden - b.orden).map((item) => (
              <button key={item.id} onClick={() => setView(item.id)}>
                <span className="vmp-area-icon" aria-hidden="true">{item.icono}</span>
                <span><strong>{item.titulo}</strong><small>{item.descripcion}</small></span>
                <b aria-hidden="true">›</b>
              </button>
            ))}
          </div>
          <section className="vmp-practical-access" aria-label="Consulta y formación">
            <div><span>CONSULTA Y FORMACIÓN</span><h3>🧩 Casos prácticos</h3><p>Ocho situaciones explicadas para consultar cómo actuar en cada supuesto.</p></div>
            <button onClick={() => { setPracticalCaseId(null); setView("casos"); }}>Abrir casos <b aria-hidden="true">›</b></button>
          </section>
          <p className="vmp-source-note">Fuente de apoyo: protocolo operativo. Verifica la normativa aplicable y las circunstancias concretas.</p>
        </>
      ) : view === "casos" ? (
        practicalCaseId
          ? <PracticalCaseDetail caseId={practicalCaseId} cases={cases} onBack={() => setPracticalCaseId(null)} onHome={() => { setPracticalCaseId(null); setView(null); }} />
          : <PracticalCases onOpen={setPracticalCaseId} onHome={() => setView(null)} />
      ) : (
        <div className="vmp-area-view">
          <button className="vmp-area-back" onClick={() => setView(null)}>← Volver a las 7 áreas</button>
          {view === "clasificacion" && <ClassificationPanel facts={facts} setFacts={setFacts} />}
          {view === "documentacion" && <DocumentationPanel facts={facts} setFacts={setFacts} asOf={asOf} setAsOf={setAsOf} />}
          {view === "seguro" && <InsurancePanel facts={facts} setFacts={setFacts} asOf={asOf} setAsOf={setAsOf} cases={cases} onOpenCase={openCaseId} />}
          {view === "tecnica" && <TechnicalPanel classification={classifyVmp(facts)} />}
          {view === "circulacion" && <CirculationPanel asOf={asOf} setAsOf={setAsOf} />}
          {view === "menores" && <MinorsPanel asOf={asOf} setAsOf={setAsOf} onOpenAlcohol={() => setView("alcohol")} />}
        </div>
      )}
    </section>
  );
}

function PanelHeading({ icon, title, text }: { icon: string; title: string; text: string }) {
  return <div className="vmp-panel-heading"><span aria-hidden="true">{icon}</span><div><h3>{title}</h3><p>{text}</p></div></div>;
}

function BoolSelect({ id, label, value, onChange, unknownLabel, disabled = false }: { id: string; label: string; value: BooleanValue; onChange: (value: BooleanValue) => void; unknownLabel?: string; disabled?: boolean }) {
  return <label htmlFor={id}><span>{label}</span><select id={id} value={value == null ? "" : String(value)} disabled={disabled} onChange={(event) => onChange(event.target.value === "" ? null : event.target.value === "true")}><option value="">{unknownLabel ?? "Selecciona…"}</option><option value="true">Sí</option><option value="false">No</option></select></label>;
}

function ClassificationFields({ facts, setFacts, prefix }: { facts: VmpClassificationInput; setFacts: (value: VmpClassificationInput) => void; prefix: string }) {
  const update = <K extends keyof VmpClassificationInput>(key: K, value: VmpClassificationInput[K]) => setFacts({ ...facts, [key]: value });
  return <div className="vmp-form-grid">
    <BoolSelect id={`${prefix}-electric`} label="¿Propulsión exclusivamente eléctrica?" value={facts.electric} onChange={(value) => update("electric", value)} />
    <label htmlFor={`${prefix}-seats`}><span>Número de plazas</span><input id={`${prefix}-seats`} type="number" min="1" inputMode="numeric" value={facts.seats ?? ""} onChange={(event) => update("seats", event.target.value ? Number(event.target.value) : null)} /></label>
    <BoolSelect id={`${prefix}-seat`} label="¿Dispone de asiento?" value={facts.hasSeat} onChange={(value) => update("hasSeat", value)} />
    {facts.hasSeat && <BoolSelect id={`${prefix}-balance`} label="¿El asiento está vinculado al autoequilibrado?" value={facts.selfBalancing} onChange={(value) => update("selfBalancing", value)} />}
    <label htmlFor={`${prefix}-mass`}><span>Masa en orden de marcha (kg)</span><input id={`${prefix}-mass`} type="number" min="0" step="0.01" inputMode="decimal" value={facts.mass ?? ""} onChange={(event) => update("mass", event.target.value ? Number(event.target.value) : null)} /></label>
    <label htmlFor={`${prefix}-factory-speed`}><span>Velocidad máxima de fabricación (km/h)</span><input id={`${prefix}-factory-speed`} type="number" min="0" step="0.1" inputMode="decimal" value={facts.factoryMaxSpeed ?? ""} onChange={(event) => update("factoryMaxSpeed", event.target.value ? Number(event.target.value) : null)} /></label>
    <div className="vmp-question-with-help"><BoolSelect id={`${prefix}-other`} label="¿El vehículo cumple las restantes condiciones para ser considerado VMP?" value={facts.meetsOtherRequirements} unknownLabel="No puedo determinarlo" onChange={(value) => update("meetsOtherRequirements", value)} /><details><summary>¿Qué debo comprobar?</summary><p>Comprueba que no sea de competición o uso exclusivo fuera de vías públicas, bicicleta de pedaleo asistido, vehículo para personas con movilidad reducida o de uso exclusivo de las Fuerzas Armadas. Verifica tensión de trabajo no superior a 100 VCC o 240 VCA y que no esté incluido en el Reglamento (UE) 168/2013. Para transporte personal, el anexo XXI también fija límites de masa, potencia y dimensiones; para mercancías, exige al menos tres ruedas y límites técnicos propios. Si no puedes acreditar lo necesario, deja la respuesta sin determinar.</p></details></div>
    <label className="vmp-checkbox"><input type="checkbox" checked={facts.modified} onChange={(event) => update("modified", event.target.checked)} /><span>Se aprecian indicios de manipulación posterior</span></label>
    {facts.modified && <label htmlFor={`${prefix}-observed-speed`}><span>Velocidad observada tras la modificación (km/h)</span><input id={`${prefix}-observed-speed`} type="number" min="0" step="0.1" inputMode="decimal" value={facts.observedMaxSpeed ?? ""} onChange={(event) => update("observedMaxSpeed", event.target.value ? Number(event.target.value) : null)} /></label>}
  </div>;
}

function classificationInputIsValid(facts: VmpClassificationInput) {
  return facts.electric != null
    && facts.seats != null
    && Number.isFinite(facts.seats)
    && facts.seats >= 1
    && facts.hasSeat != null
    && (!facts.hasSeat || facts.selfBalancing != null)
    && facts.mass != null
    && Number.isFinite(facts.mass)
    && facts.mass >= 0
    && facts.factoryMaxSpeed != null
    && Number.isFinite(facts.factoryMaxSpeed)
    && facts.factoryMaxSpeed >= 0
    && facts.meetsOtherRequirements != null;
}

function missingClassificationChecks(facts: VmpClassificationInput): string {
  const missing = [
    facts.electric == null && "la propulsión eléctrica",
    (facts.seats == null || facts.seats < 1) && "el número de plazas",
    facts.hasSeat == null && "la presencia de asiento",
    facts.hasSeat && facts.selfBalancing == null && "el autoequilibrado del asiento",
    (facts.mass == null || !Number.isFinite(facts.mass)) && "la masa técnica",
    (facts.factoryMaxSpeed == null || !Number.isFinite(facts.factoryMaxSpeed)) && "la velocidad máxima de fabricación",
    facts.meetsOtherRequirements == null && "las restantes condiciones VMP",
  ].filter(Boolean);
  return missing.length ? `Falta comprobar ${missing.join(", ")}.` : "Revisa los valores introducidos.";
}

function useExplicitClassification(facts: VmpClassificationInput, setFacts: (value: VmpClassificationInput) => void) {
  const [finding, setFinding] = useState<ReturnType<typeof classifyVmp> | null>(null);
  const updateFacts = (value: VmpClassificationInput) => {
    setFacts(value);
    setFinding(null);
  };
  const canClassify = classificationInputIsValid(facts);
  const classify = () => {
    if (canClassify) setFinding(classifyVmp(facts));
  };
  return { finding, updateFacts, canClassify, classify };
}

function EmbeddedClassification({ facts, setFacts, prefix, intro, finding, canClassify, onClassify }: {
  facts: VmpClassificationInput;
  setFacts: (value: VmpClassificationInput) => void;
  prefix: string;
  intro: string;
  finding: ReturnType<typeof classifyVmp> | null;
  canClassify: boolean;
  onClassify: () => void;
}) {
  return <>
    <p className="vmp-context"><strong>{intro}</strong></p>
    <ClassificationFields facts={facts} setFacts={setFacts} prefix={prefix} />
    <div className="vmp-classification-action">
      <button type="button" className="vmp-primary-action" disabled={!canClassify} onClick={onClassify}>Clasificar vehículo</button>
      {!canClassify && <p>{missingClassificationChecks(facts)}</p>}
    </div>
    {finding && <p className="vmp-context" aria-live="polite">Clasificación obtenida: <strong>{categoryLabel(finding.category)}</strong></p>}
  </>;
}

function ClassificationPanel({ facts, setFacts }: { facts: VmpClassificationInput; setFacts: (value: VmpClassificationInput) => void }) {
  const finding = useMemo(() => classifyVmp(facts), [facts]);
  return <section className="vmp-panel">
    <PanelHeading icon={vmpAreaIcon("clasificacion")} title="Identificar / clasificar vehículo" text={vmpGuide.clasificacion.aviso} />
    <ClassificationFields facts={facts} setFacts={setFacts} prefix="vmp-class" />
    {finding.category === "INCOMPLETA"
      ? <Pending text={missingClassificationChecks(facts)} />
      : <div className={`vmp-finding vmp-finding-${finding.category.toLowerCase()}`} aria-live="polite"><span>Resultado</span><h4>{finding.title}</h4><p>{finding.detail}</p>{finding.forbidsVmpDocumentSanctions && <strong>No aplicar 5A, 5B ni 5C.</strong>}{finding.technicalViolationId && <strong>La modificación conduce a 5D y a sus medidas resultantes; no reclasificar automáticamente como ciclomotor.</strong>}</div>}
    <BoletinChecklist category={finding.category} modified={facts.modified} />
    <div className="vmp-document-sources"><SourceLinks sourceIds={["TR-SOA-SRC-005"]} /></div>
  </section>;
}

type DateProps = { asOf: string; setAsOf: (value: string) => void };

type DocumentQuestionsProps = DateProps & {
  prefix: string;
  marketedBefore: BooleanValue; setMarketedBefore: (value: BooleanValue) => void;
  certificate: BooleanValue; setCertificate: (value: BooleanValue) => void;
  registered: BooleanValue; setRegistered: (value: BooleanValue) => void;
  label: BooleanValue; setLabel: (value: BooleanValue) => void;
  plate: BooleanValue; setPlate: (value: BooleanValue) => void;
};

function DocumentQuestions({ prefix, asOf, setAsOf, marketedBefore, setMarketedBefore, certificate, setCertificate, registered, setRegistered, label, setLabel, plate, setPlate }: DocumentQuestionsProps) {
  const plateApplies = certificate === true;
  return <>
    <div className="vmp-form-grid">
      <label htmlFor={`${prefix}-date`}><span>Fecha de la intervención</span><input id={`${prefix}-date`} type="date" value={asOf} onChange={(event) => setAsOf(event.target.value)} /></label>
      <div className="vmp-question-with-help"><BoolSelect id={`${prefix}-before`} label="¿Se acredita que fue comercializado antes del 22/01/2024?" value={marketedBefore} onChange={setMarketedBefore} /><small>Comprueba factura u otra prueba de comercialización. La fecha de fabricación o la apariencia, por sí solas, no la acreditan.</small></div>
      <div className="vmp-question-with-help"><BoolSelect id={`${prefix}-certificate`} label="¿El VMP dispone de certificado de circulación?" value={certificate} onChange={setCertificate} /><small>Los comercializados desde el 22/01/2024 lo necesitan. Los anteriores pueden circular sin él hasta el 22/01/2027 inclusive; desde el 23/01/2027 termina esa posibilidad. Certifica el modelo; es distinto del certificado de inscripción expedido por la DGT.</small><details><summary>¿Cómo comprobarlo?</summary><p>Contrasta fabricante y modelo con la relación oficial de VMP certificados de la DGT y, si existe, el número de certificado de la placa de marcaje del fabricante.</p></details></div>
      <BoolSelect id={`${prefix}-registered`} label="¿Está inscrito en el Registro Nacional de Vehículos?" value={registered} onChange={setRegistered} />
      <div className="vmp-question-with-help"><BoolSelect id={`${prefix}-label`} label="¿Lleva la etiqueta identificativa de la DGT (matrícula)?" value={label} onChange={setLabel} /><small>Distintivo de inscripción con formato M + cuatro cifras + tres letras (ejemplo: M 0088 CCC). En un VMP antiguo no certificado, el certificado de inscripción puede mostrar <strong>Z000 como número de certificación</strong>; la etiqueta sigue llevando la identificación M. No confundas ambos números.</small><Image src={publicPath("/imagenes/vmp/etiqueta-identificativa.webp")} width={608} height={733} unoptimized alt="Ejemplo oficial de etiqueta identificativa DGT con número de inscripción de un VMP" loading="lazy" /></div>
      <div className="vmp-question-with-help"><BoolSelect id={`${prefix}-plate`} label="¿Lleva la placa de marcaje del fabricante?" value={plate} onChange={setPlate} disabled={!plateApplies} /><small>Placa fijada de fábrica con datos técnicos y de certificación; es distinta de la matrícula DGT. {plateApplies ? "Compruébala en este vehículo certificado." : "No se exige aquí si el VMP circula sin certificado durante el período transitorio."}</small><Image src={publicPath("/imagenes/vmp/placa-marcaje.webp")} width={1645} height={630} unoptimized alt="Ejemplo oficial de placa de marcaje del fabricante con datos técnicos de un VMP" loading="lazy" /></div>
    </div>
    <div className="vmp-document-sources"><small>Fuente de las imágenes: <a href="https://www.boe.es/buscar/doc.php?id=BOE-A-2026-2140" target="_blank" rel="noopener noreferrer">Agencia Estatal Boletín Oficial del Estado</a>.</small><SourceLinks sourceIds={["TR-SOA-SRC-005", "TR-SOA-SRC-007", "TR-SOA-SRC-006"]} showPendingNotes={false} /></div>
  </>;
}

function DocumentationPanel({ facts, setFacts, asOf, setAsOf }: { facts: VmpClassificationInput; setFacts: (value: VmpClassificationInput) => void } & DateProps) {
  const classification = useExplicitClassification(facts, setFacts);
  const category: VmpCategory = classification.finding?.category ?? "INCOMPLETA";
  const [marketedBefore, setMarketedBefore] = useState<BooleanValue>(null);
  const [certificate, setCertificate] = useState<BooleanValue>(null);
  const [registered, setRegistered] = useState<BooleanValue>(null);
  const [label, setLabel] = useState<BooleanValue>(null);
  const [plate, setPlate] = useState<BooleanValue>(null);
  const ready = Boolean(asOf) && category !== "INCOMPLETA" && marketedBefore != null && certificate != null && registered != null && label != null && (!certificate || plate != null);
  const finding = ready ? resolveVmpDocumentation({ category, marketedBeforeCutoff: marketedBefore!, asOf, hasCertificate: certificate!, registered: registered!, hasIdentificationLabel: label!, hasMarkingPlate: plate ?? false }) : null;
  return <section className="vmp-panel">
    <PanelHeading icon={vmpAreaIcon("documentacion")} title="Certificado, registro e identificación" text="Comprueba cada elemento. El resultado indica si corresponde una denuncia documental y evita duplicarla." />
    <EmbeddedClassification facts={facts} setFacts={classification.updateFacts} prefix="vmp-doc-class" intro="Primero, identifica el vehículo con hechos observables." finding={classification.finding} canClassify={classification.canClassify} onClassify={classification.classify} />
    <DocumentQuestions prefix="vmp-doc" asOf={asOf} setAsOf={setAsOf} marketedBefore={marketedBefore} setMarketedBefore={setMarketedBefore} certificate={certificate} setCertificate={setCertificate} registered={registered} setRegistered={setRegistered} label={label} setLabel={setLabel} plate={plate} setPlate={setPlate} />
    {!ready || !finding ? <Pending text={!asOf ? "Selecciona la fecha de la intervención." : marketedBefore == null ? "Acredita cuándo se comercializó el vehículo; no basta la fecha de fabricación ni su apariencia." : "Completa la clasificación y las comprobaciones documentales aplicables."} /> : <DocumentationOutput result={finding} />}
    <p className="vmp-notice">{vmpGuide.documentacion.aviso_transitorio}</p>
  </section>;
}

function InsurancePanel({ facts, setFacts, asOf, setAsOf, cases, onOpenCase }: { facts: VmpClassificationInput; setFacts: (value: VmpClassificationInput) => void; cases: OperationalCase[]; onOpenCase: (caseId: string | null) => void } & DateProps) {
  const classification = useExplicitClassification(facts, setFacts);
  const category: VmpCategory = classification.finding?.category ?? "INCOMPLETA";
  const [marketedBefore, setMarketedBefore] = useState<BooleanValue>(null);
  const [certificate, setCertificate] = useState<BooleanValue>(null);
  const [registered, setRegistered] = useState<BooleanValue>(null);
  const [label, setLabel] = useState<BooleanValue>(null);
  const [plate, setPlate] = useState<BooleanValue>(null);
  const [insured, setInsured] = useState<BooleanValue>(null);
  const [circulating, setCirculating] = useState<BooleanValue>(null);
  const [motorClass, setMotorClass] = useState<"MOTOR" | "OTHER" | null>(null);

  const documentReady = Boolean(asOf) && category === "A" && marketedBefore != null && certificate != null && registered != null && label != null && (!certificate || plate != null);
  const documentation = documentReady ? resolveVmpDocumentation({ category, marketedBeforeCutoff: marketedBefore!, asOf, hasCertificate: certificate!, registered: registered!, hasIdentificationLabel: label!, hasMarkingPlate: plate ?? false }) : null;
  const ready = Boolean(asOf) && category !== "INCOMPLETA" && insured != null && circulating != null && (category !== "A" || documentReady) && (category !== "NO_VMP" || motorClass != null);
  const finding = ready ? resolveVmpInsurance({ category, insured: insured!, circulating: circulating!, certificateRequired: documentation?.certificateRequired, hasCertificate: certificate, registered, hasIdentificationLabel: label, documentedMotorClass: motorClass }) : null;
  const sharedCase = finding?.caseId ? cases.find((item) => item.id === finding.caseId) ?? null : null;

  return <section className="vmp-panel">
    <PanelHeading icon={vmpAreaIcon("seguro")} title="Seguro obligatorio" text="Clasifica el vehículo y comprueba si procede denuncia por falta de seguro en esta intervención." />
    <EmbeddedClassification facts={facts} setFacts={classification.updateFacts} prefix="vmp-ins-class" intro="Introduce los datos de clasificación sin salir de Seguro." finding={classification.finding} canClassify={classification.canClassify} onClassify={classification.classify} />
    {category === "A" && <div className="vmp-subflow"><h4>Certificado, inscripción e identificación</h4><DocumentQuestions prefix="vmp-ins" asOf={asOf} setAsOf={setAsOf} marketedBefore={marketedBefore} setMarketedBefore={setMarketedBefore} certificate={certificate} setCertificate={setCertificate} registered={registered} setRegistered={setRegistered} label={label} setLabel={setLabel} plate={plate} setPlate={setPlate} /></div>}
    {category === "NO_VMP" && <label className="vmp-wide-control" htmlFor="vmp-ins-real-class"><span>¿Qué clase figura en la ficha técnica o informe?</span><select id="vmp-ins-real-class" value={motorClass ?? ""} onChange={(event) => setMotorClass(event.target.value ? event.target.value as typeof motorClass : null)}><option value="">Selecciona la clase documentada…</option><option value="MOTOR">Vehículo a motor / ciclomotor</option><option value="OTHER">Otra clase acreditada</option></select></label>}
    <div className="vmp-form-grid">
      <BoolSelect id="vmp-insured" label="¿Tiene seguro en vigor?" value={insured} onChange={setInsured} />
      <BoolSelect id="vmp-circulating" label="¿El vehículo circulaba?" value={circulating} onChange={setCirculating} />
    </div>
    {!ready || !finding ? <Pending text={!asOf ? "Selecciona la fecha de la intervención." : category === "A" && marketedBefore == null ? "Acredita la fecha de comercialización para resolver las obligaciones documentales y el seguro." : "Responde a las preguntas visibles para obtener la actuación."} /> : <InsuranceOutcome finding={finding} insured={insured!} category={category} certificate={certificate} registered={registered} label={label} documentation={documentation} sharedCase={sharedCase} onOpenCase={onOpenCase} />}
    {documentation && documentation.complaints.length > 0 && <div className="vmp-linked-result"><h4>Infracción documental resultante</h4><DocumentationOutput result={documentation} /></div>}
  </section>;
}

function TechnicalPanel({ classification }: { classification: ReturnType<typeof classifyVmp> }) {
  const initial = classification.reason === "velocidad_fabrica_superior_25" ? "fabrica_mayor_25" : classification.technicalViolationId ?? "ninguna";
  const [selected, setSelected] = useState<"5D" | "5E" | "5F" | "fabrica_mayor_25" | "ninguna">(initial);
  const [route, setRoute] = useState<"UE_168_2013" | "NO_MATRICULABLE" | null>(null);
  const finding = selected === "fabrica_mayor_25" ? resolveNonVmpRoute(route) : resolveVmpTechnical(selected);
  return <section className="vmp-panel">
    <PanelHeading icon={vmpAreaIcon("tecnica")} title="Requisitos técnicos / modificaciones" text="La inmovilización, el depósito, el informe, las fotografías y las diligencias aparecen como medidas del resultado." />
    <Checklist title="Comprobar" items={vmpGuide.tecnica.comprobaciones} />
    <label className="vmp-wide-control" htmlFor="vmp-technical"><span>Hecho técnico constatado</span><select id="vmp-technical" value={selected} onChange={(event) => { setSelected(event.target.value as typeof selected); setRoute(null); }}><option value="ninguna">Sin incumplimiento constatado</option>{vmpGuide.tecnica.infracciones.map((item) => <option value={item.id} key={item.id}>{item.id} · {item.titulo}</option>)}<option value="fabrica_mayor_25">Velocidad máxima de fabricación superior a 25 km/h</option></select></label>
    {selected === "fabrica_mayor_25" && <div className="vmp-subflow"><p className="vmp-notice">No es VMP y no se aplican 5A, 5B ni 5C. La velocidad de fábrica no se confunde con una modificación posterior.</p><label className="vmp-wide-control" htmlFor="vmp-real-route"><span>¿Qué acredita la ficha o informe técnico sobre su homologación o matriculación?</span><select id="vmp-real-route" value={route ?? ""} onChange={(event) => setRoute(event.target.value ? event.target.value as typeof route : null)}><option value="">Selecciona lo acreditado…</option><option value="UE_168_2013">Encuadre en Reglamento UE 168/2013</option><option value="NO_MATRICULABLE">Otro vehículo no VMP no matriculable</option></select></label>{route === "UE_168_2013" && <div className="vmp-finding vmp-finding-a"><span>Siguiente actuación</span><h4>Determinar la clase real</h4><p>Continuar por autorización, matrícula, permiso y Seguro correspondientes a la clase acreditada. No aplicar automáticamente el codificado reservado al supuesto no matriculable.</p></div>}</div>}
    {finding ? <OperationalOutput item={finding} /> : selected === "ninguna" ? <NoComplaint text="Sin denuncia técnica con el hecho seleccionado." /> : route == null ? <Pending text="Selecciona únicamente lo acreditado por la ficha o el informe técnico." /> : null}
  </section>;
}

function CirculationPanel({ asOf, setAsOf }: DateProps) {
  const [selected, setSelected] = useState("");
  const [facts, setFacts] = useState<VmpCirculationFacts>({ road: "urbana_municipal" });
  const update = <K extends keyof VmpCirculationFacts>(key: K, value: VmpCirculationFacts[K]) => setFacts((current) => ({ ...current, [key]: value }));
  const finding = resolveVmpCirculation(selected, asOf, facts);
  return <section className="vmp-panel">
    <PanelHeading icon={vmpAreaIcon("circulacion")} title="Normas de circulación" text="Selecciona el hecho observado y completa las condiciones que determinan la denuncia." />
    <div className="vmp-form-grid"><label htmlFor="vmp-circulation-date"><span>Fecha de la intervención</span><input id="vmp-circulation-date" type="date" value={asOf} onChange={(event) => setAsOf(event.target.value)} /></label><label htmlFor="vmp-circulation-rule"><span>Hecho observado</span><select id="vmp-circulation-rule" value={selected} onChange={(event) => { setSelected(event.target.value); setFacts({ road: "urbana_municipal" }); }}><option value="">Selecciona el hecho observado…</option>{vmpGuide.circulacion.infracciones.map((item) => <option key={item.id} value={item.id}>{item.titulo}</option>)}</select></label></div>
    {selected && selected !== "lugar" && <label className="vmp-wide-control" htmlFor="vmp-road"><span>Tipo de vía de la intervención</span><select id="vmp-road" value={facts.road ?? ""} onChange={(event) => update("road", event.target.value as VmpCirculationFacts["road"])}><option value="urbana_municipal">Vía urbana de competencia municipal</option><option value="urbana_otra">Otra vía urbana: verificar competencia</option><option value="travesia">Travesía</option><option value="interurbana">Vía interurbana</option></select></label>}
    {(selected === "visibilidad" || selected === "alumbrado") && <label className="vmp-wide-control" htmlFor="vmp-light-condition"><span>Condiciones observadas</span><select id="vmp-light-condition" value={facts.lightCondition ?? ""} onChange={(event) => update("lightCondition", event.target.value ? event.target.value as VmpCirculationFacts["lightCondition"] : undefined)}><option value="">Selecciona…</option><option value="dia">Día y visibilidad normal</option><option value="noche">Entre ocaso y salida del sol</option><option value="visibilidad_reducida">Visibilidad sensiblemente reducida</option></select></label>}
    {selected === "visibilidad" && facts.lightCondition && facts.lightCondition !== "dia" && <BoolSelect id="vmp-element" label="¿Usaba al menos un elemento luminoso o reflectante conforme a EPI y visible a 150 m?" value={facts.elementCompliant ?? null} onChange={(value) => update("elementCompliant", value)} />}
    {selected === "chaleco_profesional" && <BoolSelect id="vmp-professional" label="¿Desarrollaba actividad profesional usando el VMP?" value={facts.professional ?? null} onChange={(value) => update("professional", value)} />}
    {selected === "lugar" && <><label className="vmp-wide-control" htmlFor="vmp-place"><span>Espacio por el que circulaba montado</span><select id="vmp-place" value={facts.place ?? ""} onChange={(event) => { const place = event.target.value ? event.target.value as VmpCirculationFacts["place"] : null; setFacts((current) => ({ road: place === "autopista_autovia" || place === "tunel_urbano" ? undefined : current.road, place })); }}><option value="">Selecciona…</option><option value="acera">Acera ordinaria</option><option value="zona_peatonal">Calle o zona peatonal de Torrent</option><option value="travesia">Travesía</option><option value="interurbana">Vía interurbana</option><option value="tunel_urbano">Túnel urbano</option><option value="autopista_autovia">Autopista o autovía</option></select></label>
      {(facts.place === "autopista_autovia" || facts.place === "tunel_urbano") && <label className="vmp-wide-control" htmlFor="vmp-special-road"><span>Competencia de esta vía</span><select id="vmp-special-road" value={facts.road ?? ""} onChange={(event) => update("road", event.target.value ? event.target.value as VmpCirculationFacts["road"] : undefined)}><option value="">Pendiente de comprobar…</option><option value="urbana_municipal">Vía urbana de competencia municipal</option><option value="urbana_otra">Otra vía urbana</option><option value="interurbana">Vía interurbana</option></select></label>}
      {facts.place === "zona_peatonal" && <div className="vmp-form-grid"><BoolSelect id="vmp-sign" label="¿Hay señal que prohíbe VMP?" value={facts.signProhibits ?? null} onChange={(value) => update("signProhibits", value)} /><BoolSelect id="vmp-width" label="¿Paso libre superior a 3 m?" value={facts.widthOverThree ?? null} onChange={(value) => update("widthOverThree", value)} /><BoolSelect id="vmp-ped-distance" label="¿1 m de peatones en cruces y adelantamientos?" value={facts.pedestrianSeparation ?? null} onChange={(value) => update("pedestrianSeparation", value)} /><BoolSelect id="vmp-building-distance" label="¿1 m de edificios colindantes?" value={facts.buildingSeparation ?? null} onChange={(value) => update("buildingSeparation", value)} /><BoolSelect id="vmp-priority" label="¿Se respeta la prioridad peatonal?" value={facts.pedestrianPriority ?? null} onChange={(value) => update("pedestrianPriority", value)} /><BoolSelect id="vmp-six" label="¿Circulaba a 6 km/h o menos?" value={facts.speedAtMostSix ?? null} onChange={(value) => update("speedAtMostSix", value)} /></div>}
      {(facts.place === "interurbana" || facts.place === "tunel_urbano") && <div className="vmp-form-grid"><BoolSelect id="vmp-exception" label="¿Vía ciclista o vía cerrada a vehículos de motor?" value={facts.cyclewayOrMotorBan ?? null} onChange={(value) => update("cyclewayOrMotorBan", value)} /><BoolSelect id="vmp-exception-sign" label="¿Una señal prohíbe VMP?" value={facts.signProhibits ?? null} onChange={(value) => update("signProhibits", value)} /></div>}
    </>}
    <p className="vmp-notice">{vmpGuide.circulacion.maniobras.recordatorio} {vmpGuide.circulacion.maniobras.limite_codificacion}</p>
    <SourceLinks sourceIds={vmpGuide.circulacion.maniobras.fuentes} />
    {selected === "lugar" && <p className="vmp-notice">En las vías donde el municipio autoriza VMP, el art. 155.2 RGC remite a las reglas compartidas del art. 153.3 a 7: posición en el carril, separación de vehículos a motor y condiciones de adelantamiento y sentido de circulación.</p>}
    {selected === "lugar" && facts.place === "zona_peatonal" && <p className="vmp-notice">Estas condiciones solo se aplican a calles y zonas peatonales autorizadas. Una acera ordinaria no queda autorizada por su anchura.</p>}
    {finding && <TrafficDecisionOutput finding={finding} asOf={asOf} />}
  </section>;
}

function MinorsPanel({ asOf, setAsOf, onOpenAlcohol }: DateProps & { onOpenAlcohol: () => void }) {
  const [age, setAge] = useState<number | null>(null);
  const [road, setRoad] = useState<VmpCirculationFacts["road"]>("urbana_municipal");
  const finding = age == null ? null : resolveVmpMinor(age, asOf, road);
  return <section className="vmp-panel">
    <PanelHeading icon={vmpAreaIcon("menores")} title="Menores de edad" text="Distingue la regla de edad por fecha de la tasa 0,0 de alcohol." />
    <div className="vmp-form-grid"><label htmlFor="vmp-minor-date"><span>Fecha de la intervención</span><input id="vmp-minor-date" type="date" value={asOf} onChange={(event) => setAsOf(event.target.value)} /></label><label htmlFor="vmp-age"><span>Edad acreditada</span><input id="vmp-age" type="number" min="0" value={age ?? ""} onChange={(event) => setAge(event.target.value === "" ? null : Number(event.target.value))} /></label></div>
    <label className="vmp-wide-control" htmlFor="vmp-minor-road"><span>Tipo de vía</span><select id="vmp-minor-road" value={road} onChange={(event) => setRoad(event.target.value as VmpCirculationFacts["road"])}><option value="urbana_municipal">Vía urbana de competencia municipal</option><option value="urbana_otra">Otra vía urbana: verificar competencia</option><option value="travesia">Travesía</option><option value="interurbana">Vía interurbana</option></select></label>
    {finding ? <div className={`vmp-finding ${finding.prohibited ? "vmp-finding-no_vmp" : finding.active ? "vmp-finding-a" : "vmp-finding-pendiente"}`}><span>Resultado por edad</span><h4>{finding.prohibited ? "Circulación prohibida por edad" : finding.active ? "No se activa la prohibición" : "Regla todavía no vigente"}</h4><p>{finding.message}</p>{finding.infraction && <TrafficInfractionOutput item={finding.infraction} competence={finding.competence} />}<SourceLinks sourceIds={finding.sourceIds} /><p>{vmpGuide.menores.alcohol}</p><button className="vmp-primary-action" onClick={onOpenAlcohol}>Abrir Alcoholemia con VMP →</button></div> : <Pending text="Indica la edad acreditada del conductor para resolver la regla de 15 años." />}
  </section>;
}

function TrafficDecisionOutput({ finding, asOf }: { finding: VmpCirculationResult; asOf: string }) {
  return <div className={`vmp-finding ${finding.decision === "denuncia" ? "vmp-finding-no_vmp" : finding.decision === "no" ? "vmp-finding-a" : "vmp-finding-pendiente"}`}><span>Resultado a fecha {formatDate(asOf)}</span><h4>{finding.decision === "denuncia" ? "DENUNCIA: SÍ" : finding.decision === "no" ? "DENUNCIA: NO" : "PENDIENTE DE COMPROBACIÓN"}</h4><p>{finding.message}</p>{finding.item && <TrafficInfractionOutput item={finding.item} competence={finding.competence} />}{finding.observation && <p><strong>Observación normativa:</strong> {finding.observation}</p>}<SourceLinks sourceIds={finding.sourceIds} /></div>;
}

function TrafficInfractionOutput({ item, competence }: { item: Omit<VmpInfraction, "id">; competence: string }) {
  return <div className="vmp-output vmp-output-compact"><div className="vmp-output-title"><span>Precepto a utilizar</span><strong>{item.articulo ?? item.codigo}</strong></div><dl><div><dt>Código</dt><dd>{item.codigo}</dd></div><div><dt>Infracción</dt><dd>{item.titulo}</dd></div><div><dt>Sanción</dt><dd>{item.calificacion} · {euro.format(item.importe)} / {euro.format(item.reducido)} con reducción, cuando proceda</dd></div><div><dt>Puntos</dt><dd>{item.puntos ?? 0}</dd></div><div><dt>Responsable</dt><dd>{item.responsable ?? "Conductor"}</dd></div><div><dt>Competencia sancionadora</dt><dd>{competence}</dd></div></dl></div>;
}

function PracticalCases({ onOpen, onHome }: { onOpen: (id: string) => void; onHome: () => void }) {
  return <div className="vmp-area-view"><button className="vmp-area-back" onClick={onHome}>← Volver a 🛴 VMP y VPL</button><section className="vmp-panel"><PanelHeading icon="🧩" title="Casos prácticos" text="Consulta y formación: cada ejemplo usa las reglas, codificados y medidas centrales." /><div className="vmp-case-grid">{vmpGuide.casos_practicos.map((item, index) => <button key={item.id} onClick={() => onOpen(item.id)}><span>{String(index + 1).padStart(2, "0")}</span><strong>{item.titulo}</strong><b aria-hidden="true">›</b></button>)}</div></section></div>;
}

function PracticalCaseDetail({ caseId, cases, onBack, onHome }: { caseId: string; cases: OperationalCase[]; onBack: () => void; onHome: () => void }) {
  const resolved = resolveVmpPracticalCase(caseId);
  if (!resolved) return null;
  const { item, classification, documentation, insurance, technical, variants } = resolved;
  const sharedCase = insurance?.caseId ? cases.find((candidate) => candidate.id === insurance.caseId) ?? null : null;
  return <div className="vmp-area-view"><div className="vmp-case-nav"><button className="vmp-area-back" onClick={onBack}>← Volver a 🧩 Casos prácticos</button><button className="vmp-area-back" onClick={onHome}>🛴 VMP y VPL</button></div><article className="vmp-practical-detail"><header><span>CASO PRÁCTICO</span><h3>{item.titulo}</h3></header><CaseSection title="SITUACIÓN"><p>{item.situacion}</p></CaseSection><CaseSection title="DATOS CLAVE"><List items={item.datos_clave} /></CaseSection><CaseSection title="QUÉ COMPROBAR"><List items={item.que_comprobar} /></CaseSection><CaseSection title="RESULTADO"><div className="vmp-case-results">{classification && <p><strong>Clasificación:</strong> {classification.title}</p>}{variants.map((variant, index) => <p key={`${variant.reason}-${index}`}><strong>Ejemplo {String.fromCharCode(65 + index)}:</strong> {variant.title}. No aplicar documentación VMP; determinar la clase real acreditada.</p>)}{documentation && <DocumentationOutput result={documentation} />}{insurance && <div className={`vmp-inline-result ${insurance.complaint ? "is-alert" : ""}`}><strong>{insurance.complaint ? `${insurance.regime} · DENUNCIA POR SEGURO: SÍ` : "DENUNCIA POR SEGURO: NO"}</strong><p>{insurance.message}</p>{sharedCase && <SharedCaseOutput item={sharedCase} />}</div>}{technical && <OperationalOutput item={technical} />}</div></CaseSection><CaseSection title="ACTUACIÓN">{technical ? <List items={technical.actuacion} /> : sharedCase ? <List items={sharedCase.actuacion.slice(0, 4)} /> : documentation?.complaints.length ? <p>Tramitar únicamente la infracción documental resultante y recoger los datos comprobados.</p> : variants.length ? <p>Obtener ficha o informe técnico; después decidir autorización, matrícula, permiso, seguro y medidas de la clase real.</p> : <p>Sin actuación sancionadora adicional con los hechos indicados.</p>}</CaseSection><CaseSection title="POR QUÉ"><p>{item.por_que}</p></CaseSection></article></div>;
}

function DocumentationOutput({ result }: { result: VmpDocumentationResult }) {
  return <div className={`vmp-finding ${result.complaints.length ? "vmp-finding-no_vmp" : "vmp-finding-a"}`}><span>Salida documental</span><h4>DENUNCIA DOCUMENTAL: {result.complaints.length ? "SÍ" : "NO"}</h4><p>{result.message}</p>{result.complaints.map((item) => <InfractionOutput key={item.id} item={item} />)}</div>;
}

function InsuranceOutcome({ finding, insured, category, certificate, registered, label, documentation, sharedCase, onOpenCase }: {
  finding: VmpInsuranceResult; insured: boolean; category: VmpCategory; certificate: BooleanValue; registered: BooleanValue; label: BooleanValue;
  documentation: VmpDocumentationResult | null; sharedCase: OperationalCase | null; onOpenCase: (caseId: string | null) => void;
}) {
  const missing = category === "A" && !insured && finding.complaint === false
    ? documentation?.certificateRequired && !certificate ? "Falta el certificado de circulación exigible." : !registered ? "No consta la inscripción exigible en la DGT." : !label ? "Falta la etiqueta identificativa exigible." : finding.message
    : null;
  const title = finding.complaint == null ? "DATOS INSUFICIENTES PARA RESOLVER" : finding.complaint ? "PROCEDE DENUNCIA POR FALTA DE SEGURO" : insured ? "SEGURO ACREDITADO EN VIGOR" : "NO PROCEDE DENUNCIA POR SEGURO VPL";
  const transitionalWithoutCertificate = Boolean(missing && !certificate && documentation?.transitional);
  const reason = insured ? "Se ha acreditado un seguro en vigor para este vehículo." : transitionalWithoutCertificate && registered && label ? "El VMP está inscrito y lleva etiqueta, pero carece de certificado de circulación y no consta seguro. Puede circular sin ese certificado durante el período transitorio; la Instrucción SANC 2026/13 exige tenerlo para denunciar por el seguro específico VPL." : transitionalWithoutCertificate ? "No consta certificado de circulación ni seguro. Aunque este VMP antiguo puede circular durante el período transitorio sin certificado, la instrucción sancionadora lo exige para denunciar por el seguro específico VPL." : missing ?? (finding.complaint ? "No consta seguro en vigor y se cumplen las condiciones para aplicar esta infracción." : finding.message);
  const next = finding.complaint == null ? "Acredita la clase real y el régimen de seguro aplicable antes de resolver." : transitionalWithoutCertificate && registered && label ? "Documenta la fecha de comercialización, la inscripción y la etiqueta. La falta de certificado no genera denuncia documental durante el período transitorio." : transitionalWithoutCertificate ? "Comprueba inscripción y etiqueta y valora la infracción documental que resulte. La falta de certificado no genera denuncia documental durante el período transitorio." : missing ? "Comprueba el documento o distintivo indicado y valora la infracción documental que resulte; se muestra abajo si procede." : finding.complaint ? "Recoge la identificación y comprueba la vigencia del seguro antes de formular la denuncia." : "Conserva la acreditación consultada en la intervención.";
  const sourceIds = category === "B" || category === "NO_VMP" ? ["TR-SOA-SRC-001", "TR-SOA-SRC-002"] : ["TR-SOA-SRC-002", "TR-SOA-SRC-006"];
  return <div className={`vmp-finding ${finding.complaint ? "vmp-finding-no_vmp" : finding.complaint == null ? "vmp-finding-pendiente" : "vmp-finding-a"}`}><span>Resultado de seguro</span><h4>{title}</h4><p><strong>Motivo:</strong> {reason}</p><p><strong>Qué corresponde comprobar:</strong> {next}</p><p><strong>Fundamento:</strong> {category === "B" || category === "NO_VMP" ? "Artículos 1 bis, 2 y 3 del RDL 8/2004." : "Disposición adicional primera de la Ley 5/2025."}</p><SourceLinks sourceIds={sourceIds} showPendingNotes={false} />{sharedCase && <><SharedCaseOutput item={sharedCase} /><button className="vmp-primary-action" onClick={() => onOpenCase(finding.caseId)}>Abrir ficha de Seguro →</button></>}</div>;
}

function InfractionOutput({ item }: { item: VmpInfraction }) {
  return <div className="vmp-output vmp-output-compact"><div className="vmp-output-title"><span>Salida operativa</span><strong>DENUNCIA: SÍ</strong></div><dl><div><dt>Código / artículo</dt><dd>{item.codigo}</dd></div><div><dt>Descripción</dt><dd>{item.titulo}</dd></div><div><dt>Importe</dt><dd>{euro.format(item.importe)} · reducido {euro.format(item.reducido)}</dd></div><div><dt>Inmovilización</dt><dd>No por esta infracción documental</dd></div><div><dt>Depósito</dt><dd>No por esta infracción documental</dd></div></dl></div>;
}

function OperationalOutput({ item }: { item: VmpOperationalOutput }) {
  return <div className="vmp-output"><div className="vmp-output-title"><span>Salida operativa</span><strong>DENUNCIA: {item.denuncia ? "SÍ" : "NO"}</strong></div><dl><div><dt>Código</dt><dd>{item.codigo ?? "No aplica"}</dd></div><div><dt>Artículo / referencia</dt><dd>{item.articulo ?? "No aplica"}</dd></div><div><dt>Descripción</dt><dd>{item.descripcion}</dd></div><div><dt>Importe</dt><dd>{item.importe == null ? "No aplica" : `${euro.format(item.importe)} · reducido ${euro.format(item.reducido ?? 0)}`}</dd></div><div><dt>Inmovilización</dt><dd>{yesNo(item.inmovilizacion)}</dd></div><div><dt>Depósito</dt><dd>{yesNo(item.deposito)}</dd></div><div><dt>Informe técnico</dt><dd>{yesNo(item.informe)}</dd></div><div><dt>Fotografías</dt><dd>{yesNo(item.fotografias)}</dd></div><div><dt>Diligencias</dt><dd>{yesNo(item.diligencias)}</dd></div></dl><div className="vmp-act">{item.acta && <><h4>Texto del acta</h4><p>{item.acta}</p></>}<h4>Actuación</h4><List items={item.actuacion} /><h4>Datos que recoger</h4><List items={item.datos} /></div></div>;
}

function SharedCaseOutput({ item }: { item: OperationalCase }) {
  const immobilization = item.medida_operativa?.inmovilizacion.estado ?? item.inmovilizacion ?? "NO";
  const deposit = item.medida_operativa?.traslado_deposito?.estado ?? "NO";
  return <div className="vmp-output vmp-output-compact"><div className="vmp-output-title"><span>Denuncia por seguro</span><strong>DENUNCIA: SÍ</strong></div><dl><div><dt>Código</dt><dd>{item.codificado ?? item.articulo}</dd></div><div><dt>Artículo</dt><dd>{item.articulo}</dd></div><div><dt>Descripción</dt><dd>{item.textoDenuncia ?? item.resultado}</dd></div><div><dt>Importe</dt><dd>{item.importe_fijo == null ? "Consultar ficha de Seguro" : `${euro.format(item.importe_fijo)} · reducido ${euro.format(item.importe_reducido ?? 0)}`}</dd></div><div><dt>Inmovilización</dt><dd>{immobilization}</dd></div><div><dt>Depósito</dt><dd>{deposit}</dd></div></dl></div>;
}

function NoComplaint({ text }: { text: string }) {
  return <div className="vmp-finding vmp-finding-a"><span>Salida operativa</span><h4>DENUNCIA: NO</h4><p>{text}</p><p><strong>INMOVILIZACIÓN:</strong> NO · <strong>DEPÓSITO:</strong> NO</p></div>;
}

function CaseSection({ title, children }: { title: string; children: ReactNode }) {
  return <section><h4>{title}</h4>{children}</section>;
}

function Checklist({ title, items }: { title: string; items: string[] }) {
  return <div className="vmp-checklist"><h4>{title}</h4><List items={items} /></div>;
}

function BoletinChecklist({ category, modified }: { category: VmpCategory; modified: boolean }) {
  if (category === "INCOMPLETA") return null;
  return <div className="vmp-checklist"><h4>Datos para el boletín, según lo acreditado</h4>
    <strong>Identificación</strong><List items={["Identificación DGT o matrícula, si existe; número de serie; marca y modelo."]} />
    {(category === "A" || category === "B") && <><strong>Certificación</strong><List items={["Número de certificado y datos de la placa de marcaje, cuando existan y correspondan a este vehículo."]} /></>}
    <strong>Características técnicas</strong><List items={["Masa técnica relevante y velocidad máxima de fabricación, con la fuente usada para comprobarlas.", "La velocidad observada circulando no equivale a la velocidad máxima de fabricación. Una pesada informal puede no acreditar la magnitud técnica exigida."]} />
    <strong>Pruebas</strong><List items={["Fotografías del vehículo y de las identificaciones que existan.", ...(modified ? ["Modificaciones o irregularidades observadas y su acreditación."] : [])]} />
  </div>;
}

function List({ items }: { items: string[] }) {
  return <ul>{items.map((item) => <li key={item}>{item}</li>)}</ul>;
}

function Pending({ text }: { text: string }) {
  return <div className="vmp-pending"><strong>Faltan datos</strong><p>{text}</p></div>;
}

function categoryLabel(category: VmpCategory) {
  if (category === "A") return "VPL";
  if (category === "B") return "VMP · vehículo a motor a efectos del seguro";
  return category === "NO_VMP" ? "No VMP · determinar clase real" : "Sin resultado";
}

function yesNo(value: boolean) {
  return value ? "Sí" : "No";
}

function formatDate(value: string) {
  return value.split("-").reverse().join("/");
}
