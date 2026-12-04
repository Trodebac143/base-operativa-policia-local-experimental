"use client";

import { useState, type FormEvent } from "react";
import { OPERATIONAL_PROTOCOL, type RouteOutcome, type TurnReply } from "@/lib/operational/contracts";
import { SourceLinks } from "./source-links";
import { TrafficMeasureSummary } from "./case-sheet";

type Props = {
  endpoint: string;
  publishableKey: string;
  token: string;
  onSessionExpired: () => void;
  openPrevious: () => void;
  openCase: (id: string) => void;
  openUrbanismo: () => void;
};

const euros = new Intl.NumberFormat("es-ES", { style: "currency", currency: "EUR", maximumFractionDigits: 2 });

function Outcome({ outcome, openCase, openUrbanismo }: Pick<Props, "openCase" | "openUrbanismo"> & { outcome: RouteOutcome }) {
  if (outcome.state === "pendiente") return <p>{outcome.reason ?? "Comprobación pendiente."}</p>;
  if (outcome.state === "derivado") return <p>{outcome.reason}</p>;
  const { result } = outcome;
  if (result.kind === "urbanismo") return <>
    <h4>{result.resolution.titulo}</h4>
    {result.resolution.secciones.map((section) => <section key={section.titulo}>
      <strong>{section.titulo}</strong><ul>{section.items.map((item) => <li key={item}>{item}</li>)}</ul>
    </section>)}
    {result.resolution.aviso && <p>{result.resolution.aviso}</p>}
    <SourceLinks sourceIds={result.sourceIds} className="ia-sources" />
    <button type="button" onClick={openUrbanismo}>Abrir recorrido de Urbanismo</button>
  </>;
  return <>
    <h4>{result.title}</h4>
    <p>{result.conclusion}</p>
    <p>{result.legal.map(({ norm, article }) => [norm, article ? "art. " + article : ""].filter(Boolean).join(" · ")).join(" / ")}</p>
    {(result.arci || result.amount != null) && <p>{[
      result.arci, result.classification?.toUpperCase(), result.amount != null ? euros.format(result.amount) : null,
      result.reduced != null ? euros.format(result.reduced) + " con reducción" : null,
    ].filter(Boolean).join(" · ")}</p>}
    {result.responsible && <p>Responsable: {result.responsible}</p>}
    <p>Competencia sancionadora: {result.authority}</p>
    {result.bulletin && <details><summary>Texto para el boletín</summary><blockquote>{result.bulletin}</blockquote></details>}
    {result.actions.length > 0 && <><strong>Actuación</strong><ul>{result.actions.map((action) => <li key={action}>{action}</li>)}</ul></>}
    {result.measures && <TrafficMeasureSummary plan={result.measures} />}
    {result.warnings.length > 0 && <details><summary>Advertencias</summary><ul>{result.warnings.map((warning) => <li key={warning}>{warning}</li>)}</ul></details>}
    <SourceLinks sourceIds={result.sourceIds} className="ia-sources" />
    <button type="button" onClick={() => openCase(result.caseId)}>Abrir ficha original</button>
  </>;
}

export function OperationalAssistant({ endpoint, publishableKey, token, openCase, openUrbanismo, openPrevious, onSessionExpired }: Props) {
  const [reply, setReply] = useState<TurnReply | null>(null);
  const [draft, setDraft] = useState("");
  const [history, setHistory] = useState<Array<{ message: string; question?: string }>>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const message = draft.trim();
    if (busy || !message) return;
    setError("");
    setBusy(true);
    try {
      const response = await fetch(endpoint, {
        method: "POST",
        headers: { apikey: publishableKey, Authorization: "Bearer " + token, "Content-Type": "application/json" },
        signal: AbortSignal.timeout(55000),
        body: JSON.stringify({ operation: "operational_turn", protocol: OPERATIONAL_PROTOCOL, message, cursor: reply?.cursor }),
      });
      const payload = await response.json();
      if (response.status === 401) return onSessionExpired();
      if (response.status === 403) return setError("Esta cuenta no tiene acceso al piloto.");
      if (response.status === 429) return setError(payload.error === "provider_quota"
        ? "Se ha alcanzado la cuota del proveedor. Puedes continuar más tarde o buscar fichas."
        : "Espera unos segundos antes de continuar.");
      if (response.status === 409) return setError("Inicia una consulta nueva para usar la versión disponible o continúa en Buscar fichas.");
      if (!response.ok || payload.protocol !== OPERATIONAL_PROTOCOL || typeof payload.cursor !== "string") {
        return setError("El asistente no pudo interpretar este turno. Puedes volver a intentarlo o buscar fichas.");
      }
      setHistory((previous) => [...previous, { message, question: payload.question?.text }]);
      setReply(payload);
      setDraft("");
    } catch {
      setError("No se pudo completar este turno. Puedes volver a intentarlo.");
    } finally {
      setBusy(false);
    }
  }

  return <>
    <p>Recorridos disponibles: ITV caducada, seguro obligatorio convencional y avisos por obras.</p>
    {history.length > 0 && <div role="log" aria-label="Conversación guiada" className="ia-log">
      {history.map(({ message, question }, index) => <div className="ia-turn" key={index}>
        <p className="ia-query">{message}</p>
        {index < history.length - 1 && question && <p>{question}</p>}
      </div>)}
      {reply?.entities.map((entity, index) => <section key={entity.id} className="ia-turn">
        <h3>{entity.kind === "vehiculo" ? "Vehículo" : "Aviso de obra"} {index + 1}</h3>
        {reply.outcomes.filter(({ entityId }) => entityId === entity.id).map((outcome) => <section className="ia-match" key={outcome.routeId}>
          <strong>{outcome.title}</strong>
          <Outcome outcome={outcome} openCase={openCase} openUrbanismo={openUrbanismo} />
        </section>)}
      </section>)}
      {reply?.status === "cerrada" && <p>Consulta resuelta con los datos aportados. Puedes añadir una rectificación.</p>}
      {reply?.status === "pendiente" && !reply.question && <p>La consulta queda pendiente. Puedes añadir datos cuando los tengas.</p>}
      {reply?.question && <p><strong>{reply.entities.length > 1 ? "Supuesto " + (reply.entities.findIndex(({ id }) => id === reply.question?.entityId) + 1) + " · " : ""}
        {reply.question.text}</strong></p>}
      {(reply?.status === "orientar" || reply?.status === "derivada" || reply?.unhandled) && <div>
        <p>Parte de la consulta puede requerir otro recorrido. Concreta los hechos o consulta las fichas.</p>
        <button type="button" onClick={openPrevious}>Buscar fichas</button>
      </div>}
    </div>}
    <form className="ia-form" onSubmit={submit}>
      <label htmlFor="ia-operational-message">{reply?.question ? "Responde o añade otro hecho" : "Describe el supuesto ficticio o rectifica un dato"}</label>
      <textarea id="ia-operational-message" rows={3} maxLength={600} value={draft} disabled={busy} onChange={(event) => setDraft(event.target.value)} />
      <div className="ia-actions">
        <button disabled={busy || !draft.trim()}>{busy ? "Interpretando…" : "Enviar"}</button>
        <button type="button" disabled={busy} onClick={() => { setReply(null); setDraft(""); setHistory([]); setError(""); }}>Nueva consulta</button>
      </div>
    </form>
    {error && <p role="alert">{error}</p>}
  </>;
}
