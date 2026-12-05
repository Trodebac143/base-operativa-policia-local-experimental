"use client";

import { ArrowDownIcon as ArrowDown, ArrowLeft, ArrowUp, ArrowUpRight, BookOpen, CarFront, ChevronDownIcon as ChevronDown,
  Layers3, Loader2Icon as LoaderCircle, LogOut, MessageSquareText, PawPrint, Plus, SearchIcon as ScanSearch, ShieldCheck, Store } from "lucide-react";
import { Fragment, useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from "react";
import { publicPath } from "@/lib/public-path";

type Strategy = "bloques" | "selectivo";
type Status = "respondida" | "aclarar" | "abstencion";
type Source = { id: string; title: string; url?: string };
type Reply = { answer: string; sources: Source[]; cursor: string; status: Status };
type Turn = { id: number; message: string; reply?: Reply };

const localEndpoint = process.env.NEXT_PUBLIC_CHATBOT_LOCAL_URL?.trim();
const supabaseUrl = process.env.NEXT_PUBLIC_CHATBOT_SUPABASE_URL?.trim().replace(/\/+$/, "");
const publishableKey = process.env.NEXT_PUBLIC_CHATBOT_SUPABASE_KEY?.trim();
const endpoint = localEndpoint || (supabaseUrl && publishableKey ? supabaseUrl + "/functions/v1/chatbot-generativo" : undefined);
const messageLimit = 600;

const strategies = {
  selectivo: { label: "Recuperación selectiva", description: "Unidades relevantes de la Base", icon: ScanSearch },
  bloques: { label: "Contexto por bloques", description: "Bloques completos por materia", icon: Layers3 },
} satisfies Record<Strategy, { label: string; description: string; icon: typeof ScanSearch }>;

const examples = [
  { title: "ITV y seguro", question: "Un vehículo circula con la ITV caducada y sin seguro. ¿Qué debería comprobar?", icon: CarFront },
  { title: "Terraza en la vía pública", question: "Un establecimiento ha colocado mesas en la acera. ¿Qué debería comprobar?", icon: Store },
  { title: "Vacuna e inscripción", question: "Un perro no está vacunado y su inscripción no consta. ¿Qué debería comprobar?", icon: PawPrint },
];

const statuses: Record<Status, string> = {
  respondida: "Respuesta fundamentada",
  aclarar: "Aclaración necesaria",
  abstencion: "Información insuficiente",
};

function parseReply(value: unknown): Reply | undefined {
  if (!value || typeof value !== "object") return;
  const reply = value as Partial<Reply>;
  if (typeof reply.answer !== "string" || !reply.answer.trim() || typeof reply.cursor !== "string" || !reply.cursor ||
    !reply.status || !Object.hasOwn(statuses, reply.status) || !Array.isArray(reply.sources)) return;
  const sources = [...new Map(reply.sources.filter((source): source is Source =>
    Boolean(source) && typeof source.id === "string" && typeof source.title === "string" &&
    (source.url === undefined || typeof source.url === "string")).map((source) => [source.id, source])).values()];
  return { answer: reply.answer, cursor: reply.cursor, status: reply.status, sources };
}

function safeSourceUrl(value?: string) {
  if (!value || /[\u0000-\u0020\\]/.test(value)) return;
  if (value.startsWith("/") && !value.startsWith("//")) return publicPath(value);
  try {
    const url = new URL(value);
    if ((url.protocol === "https:" || url.protocol === "http:") && !url.username && !url.password) return url.href;
  } catch {
    return;
  }
}

function sourceId(turnId: number, id: string) {
  return `chatbot-fuente-${turnId}-${encodeURIComponent(id)}`;
}

function AnswerText({ reply, turnId, showSources }: { reply: Reply; turnId: number; showSources: () => void }) {
  const sources = new Set(reply.sources.map(({ id }) => id));
  const content = (line: string) => line.split(/(\*\*[^*\n]+\*\*|\[[^\]\n]+\])/g).map((text, index) => {
    if (text.startsWith("**") && text.endsWith("**")) return <strong key={index}>{text.slice(2, -2)}</strong>;
    const id = text.slice(1, -1);
    if (text.startsWith("[") && text.endsWith("]") && sources.has(id)) {
      return <a key={index} href={"#" + sourceId(turnId, id)} className="chatbot-citation"
        onClick={(event) => {
          event.preventDefault();
          showSources();
          requestAnimationFrame(() => document.getElementById(sourceId(turnId, id))?.focus());
        }}>[{id}]</a>;
    }
    return <Fragment key={index}>{text}</Fragment>;
  });

  return <div className="chatbot-answer-text">
    {reply.answer.trim().split(/\r?\n\s*\r?\n/).map((paragraph, index) => {
      const lines = paragraph.split(/\r?\n/);
      if (lines.every((line) => /^\s*[-*]\s+/.test(line))) {
        return <ul key={index}>{lines.map((line, listIndex) => <li key={listIndex}>{content(line.replace(/^\s*[-*]\s+/, ""))}</li>)}</ul>;
      }
      if (lines.every((line) => /^\s*\d+[.)]\s+/.test(line))) {
        return <ol key={index}>{lines.map((line, listIndex) => <li key={listIndex}>{content(line.replace(/^\s*\d+[.)]\s+/, ""))}</li>)}</ol>;
      }
      return <p key={index}>{content(paragraph)}</p>;
    })}
  </div>;
}

function AssistantMessage({ reply, turnId }: { reply: Reply; turnId: number }) {
  const details = useRef<HTMLDetailsElement>(null);
  return <article className="chatbot-assistant" aria-label="Asistente">
    <div className="chatbot-avatar" aria-hidden="true"><ShieldCheck size={18} /></div>
    <div className="chatbot-answer">
      <div className="chatbot-answer-heading">
        <strong>Asistente</strong>
        <span className={`chatbot-answer-status chatbot-answer-status--${reply.status}`}>{statuses[reply.status]}</span>
      </div>
      <AnswerText reply={reply} turnId={turnId} showSources={() => { if (details.current) details.current.open = true; }} />
      {reply.sources.length > 0 && <details ref={details} className="chatbot-sources">
        <summary><BookOpen size={16} aria-hidden="true" /> Fuentes jurídicas ({reply.sources.length}) <ChevronDown size={16} aria-hidden="true" /></summary>
        <ul>{reply.sources.map((source) => {
          const href = safeSourceUrl(source.url);
          const id = sourceId(turnId, source.id);
          return <li key={source.id}>
            {href ? <a href={href} id={id} target="_blank" rel="noopener noreferrer">
              <span>{source.title}</span><ArrowUpRight size={15} aria-hidden="true" />
            </a> : <span id={id} tabIndex={-1}>{source.title}</span>}
          </li>;
        })}</ul>
      </details>}
    </div>
  </article>;
}

export function Chatbot() {
  const [strategy, setStrategy] = useState<Strategy>("selectivo");
  const [token, setToken] = useState("");
  const [turns, setTurns] = useState<Turn[]>([]);
  const [cursor, setCursor] = useState<string>();
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const [signingIn, setSigningIn] = useState(false);
  const [error, setError] = useState("");
  const [showJump, setShowJump] = useState(false);
  const operation = useRef<AbortController | null>(null);
  const sequence = useRef(0);
  const composer = useRef<HTMLTextAreaElement>(null);
  const scrollArea = useRef<HTMLDivElement>(null);
  const supplied = Boolean(endpoint && (localEndpoint || token));

  function goToLatest() {
    const area = scrollArea.current;
    area?.scrollTo({ top: area.scrollHeight });
  }

  useEffect(() => {
    goToLatest();
  }, [turns.length, busy]);

  useEffect(() => () => operation.current?.abort(), []);

  function reset() {
    operation.current?.abort();
    operation.current = null;
    setTurns([]);
    setCursor(undefined);
    setDraft("");
    setBusy(false);
    setError("");
    setShowJump(false);
  }

  function startConversation() {
    reset();
    if (supplied) composer.current?.focus();
  }

  function chooseStrategy(nextStrategy: Strategy) {
    if (strategy === nextStrategy) return;
    reset();
    setStrategy(nextStrategy);
  }

  async function signIn(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!supabaseUrl || !publishableKey || signingIn) return;
    const form = event.currentTarget;
    const fields = new FormData(form);
    const credentials = { email: fields.get("email"), password: fields.get("password") };
    form.reset();
    setSigningIn(true);
    setError("");
    try {
      const response = await fetch(supabaseUrl + "/auth/v1/token?grant_type=password", {
        method: "POST",
        headers: { apikey: publishableKey, "Content-Type": "application/json" },
        body: JSON.stringify(credentials),
        signal: AbortSignal.timeout(12000),
      });
      const session = await response.json();
      if (response.ok && typeof session?.access_token === "string") setToken(session.access_token);
      else setError("Revisa las credenciales de la cuenta piloto.");
    } catch {
      setError("El acceso a la cuenta piloto no está disponible en este momento.");
    } finally {
      setSigningIn(false);
    }
  }

  async function send() {
    const message = draft.trim();
    if (!endpoint || !supplied || !message || message.length > messageLimit || operation.current) return;
    const controller = new AbortController();
    operation.current = controller;
    const id = ++sequence.current;
    setTurns((previous) => [...previous, { id, message }]);
    setDraft("");
    setBusy(true);
    setError("");
    try {
      const headers = { "Content-Type": "application/json", ...(!localEndpoint && publishableKey ? {
        apikey: publishableKey, Authorization: "Bearer " + token,
      } : {}) };
      const response = await fetch(endpoint, { method: "POST", headers,
        body: JSON.stringify({ strategy, message, cursor }),
        signal: AbortSignal.any([controller.signal, AbortSignal.timeout(100000)]),
      });
      const body = await response.json().catch(() => undefined);
      if (operation.current !== controller) return;
      if (response.status === 401 && !localEndpoint) {
        setToken("");
        reset();
        setError("La sesión ha caducado. Vuelve a iniciar sesión.");
        return;
      }
      const reply = response.ok ? parseReply(body) : undefined;
      if (reply) {
        setCursor(reply.cursor);
        setTurns((previous) => previous.map((turn) => turn.id === id ? { ...turn, reply } : turn));
        return;
      }
      const failure = response.status === 403 ? "Esta cuenta necesita acceso al piloto."
        : response.status === 409 || body?.error === "session_invalid" ? "La conversación ha caducado. Empieza una nueva para continuar."
        : response.status === 429 ? "El asistente ha alcanzado su límite temporal. Inténtalo más tarde."
        : response.status === 400 && body?.error === "invalid_input" ? "Revisa la consulta y quita cualquier dato personal. El límite es de 600 caracteres."
        : "No se pudo completar la consulta. Puedes volver a enviarla.";
      setError(failure);
      setTurns((previous) => previous.filter((turn) => turn.id !== id));
      setDraft((current) => current || message);
    } catch {
      if (operation.current !== controller) return;
      setError("No se pudo conectar con el asistente. Puedes volver a enviar la consulta.");
      setTurns((previous) => previous.filter((turn) => turn.id !== id));
      setDraft((current) => current || message);
    } finally {
      if (operation.current === controller) {
        operation.current = null;
        setBusy(false);
      }
    }
  }

  function onComposerKey(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
      event.preventDefault();
      void send();
    }
  }

  const showLogin = Boolean(endpoint && !localEndpoint && !token);
  const StrategyIcon = strategies[strategy].icon;
  return <main className="chatbot-app">
    <aside className="chatbot-sidebar" aria-label="Controles de conversación">
      <a className="chatbot-brand" href={publicPath("/")}>
        <span className="chatbot-emblem" aria-hidden="true"><ShieldCheck size={23} strokeWidth={1.7} /></span>
        <span><strong>Base Operativa</strong><small>Policía Local</small></span>
      </a>
      <button type="button" className="chatbot-new" onClick={startConversation}>
        <Plus size={19} aria-hidden="true" /> <span>Nueva conversación</span>
      </button>
      <fieldset className="chatbot-choices" disabled={busy}>
        <legend>Estrategia de consulta</legend>
        {(Object.entries(strategies) as Array<[Strategy, typeof strategies.selectivo]>).map(([id, option]) => {
          const Icon = option.icon;
          return <label key={id} className="chatbot-choice">
            <input type="radio" name="strategy" value={id} checked={strategy === id} onChange={() => chooseStrategy(id)} />
            <span className="chatbot-choice-surface">
              <Icon size={18} aria-hidden="true" />
              <span><strong>{option.label}</strong><small>{option.description}</small></span>
            </span>
          </label>;
        })}
        <p>Cambiar de estrategia inicia una conversación nueva.</p>
      </fieldset>
      <a className="chatbot-back" href={publicPath("/")}><ArrowLeft size={17} aria-hidden="true" /> Volver a Base Operativa</a>
    </aside>
    <section className="chatbot-workspace" aria-label="Chatbot policial">
      <header className="chatbot-header">
        <a className="chatbot-header-title" href={publicPath("/")} title="Volver a Base Operativa">
          <MessageSquareText size={19} aria-hidden="true" />
          <span><strong>Consulta operativa</strong><small>{localEndpoint ? "Entorno de pruebas" : "Prototipo de IA"}</small></span>
        </a>
        <div className="chatbot-header-actions">
          <label className="chatbot-mobile-select">
            <span className="chatbot-sr-only">Estrategia de consulta</span>
            <StrategyIcon size={17} aria-hidden="true" />
            <select value={strategy} disabled={busy} onChange={(event) => chooseStrategy(event.target.value as Strategy)}
              title="Cambiar de estrategia inicia una conversación nueva">
              <option value="selectivo">Selectiva</option>
              <option value="bloques">Por bloques</option>
            </select>
            <ChevronDown size={15} aria-hidden="true" />
          </label>
          <button type="button" className="chatbot-mobile-new" aria-label="Nueva conversación" title="Nueva conversación" onClick={startConversation}><Plus size={21} /></button>
          {token && <button type="button" className="chatbot-signout" aria-label="Cerrar sesión" title="Cerrar sesión" onClick={() => { setToken(""); reset(); }}><LogOut size={18} /></button>}
        </div>
      </header>

      <div ref={scrollArea} className="chatbot-scroll" onScroll={(event) => {
        const { scrollHeight, scrollTop, clientHeight } = event.currentTarget;
        setShowJump(scrollHeight - scrollTop - clientHeight > 140);
      }}>
        {turns.length ? <div role="log" aria-label="Conversación" aria-live="polite" className="chatbot-thread">
          {turns.map((turn) => <Fragment key={turn.id}>
            <article className="chatbot-message" aria-label="Tú"><p>{turn.message}</p></article>
            {turn.reply && <AssistantMessage reply={turn.reply} turnId={turn.id} />}
          </Fragment>)}
          {busy && <div className="chatbot-thinking" role="status"><LoaderCircle size={17} aria-hidden="true" /> Consultando la Base Operativa…</div>}
        </div> : <section className="chatbot-welcome" aria-labelledby="chatbot-title">
          <div className="chatbot-welcome-emblem" aria-hidden="true"><ShieldCheck size={29} strokeWidth={1.6} /></div>
          <h1 id="chatbot-title">¿Qué necesitas consultar?</h1>
          <p>Describe un supuesto ficticio. El asistente revisará el conocimiento operativo y citará las fuentes jurídicas de su respuesta.</p>
          {showLogin ? <form className="chatbot-access" onSubmit={signIn}>
            <h2>Acceso de la cuenta piloto</h2>
            <label htmlFor="chatbot-login-email">Correo<input id="chatbot-login-email" name="email" type="email" autoComplete="username" required /></label>
            <label htmlFor="chatbot-login-password">Contraseña<input id="chatbot-login-password" name="password" type="password" autoComplete="current-password" required /></label>
            <button type="submit" disabled={signingIn}>{signingIn ? "Iniciando sesión…" : "Iniciar sesión"}<ArrowUpRight size={16} aria-hidden="true" /></button>
            {error && <p role="alert" className="chatbot-error">{error}</p>}
          </form> : <div className="chatbot-examples" aria-label="Ejemplos de consulta">
            {examples.map(({ title, question, icon: Icon }) => <button key={title} type="button" onClick={() => { setDraft(question); composer.current?.focus(); }}>
              <Icon size={20} aria-hidden="true" />
              <span>{title}</span>
              <ArrowUpRight size={16} aria-hidden="true" />
            </button>)}
          </div>}
        </section>}
      </div>

      {!showLogin && <div className="chatbot-dock">
        <div className="chatbot-compose-area">
          {showJump && <button className="chatbot-latest" type="button" aria-label="Ir al último mensaje" title="Ir al último mensaje" onClick={goToLatest}><ArrowDown size={17} /></button>}
          {error && <p role="alert" className="chatbot-error">{error}</p>}
          {!endpoint && <p className="chatbot-offline" role="status">Conecta el servidor del prototipo para enviar consultas.</p>}
          <form className="chatbot-compose" onSubmit={(event) => { event.preventDefault(); void send(); }}>
            <label htmlFor="chatbot-message" className="chatbot-sr-only">Mensaje para el asistente</label>
            <textarea id="chatbot-message" ref={composer} value={draft} maxLength={messageLimit} onChange={(event) => setDraft(event.target.value)}
              placeholder="Escribe los hechos que quieres consultar…" onKeyDown={onComposerKey} aria-describedby="chatbot-privacy" rows={2} />
            <button type="submit" aria-label="Enviar mensaje" title="Enviar mensaje" disabled={!supplied || !draft.trim() || busy}>
              {busy ? <LoaderCircle size={21} className="chatbot-spinner" aria-hidden="true" /> : <ArrowUp size={21} aria-hidden="true" />}
            </button>
          </form>
          <p id="chatbot-privacy" className="chatbot-privacy">Usa supuestos ficticios y evita incluir datos personales.</p>
        </div>
      </div>}
    </section>
  </main>;
}
