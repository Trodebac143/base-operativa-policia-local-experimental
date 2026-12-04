"use client";
import "./conditional.css";
import "./penal.css";
import "./itv.css";
import "./alcoholemia.css";
import "./seguridad-publica.css";
import "./seguridad-publica-ux.css";
import "./vmp.css";
import "./operational-ui.css";
import "./terraces.css";
import "./establishments.css";
import "./non-sedentary-sales.css";
import "./convivencia.css";
import "./urbanismo.css";
import Image from "next/image";
import { useMemo, useRef, useState } from "react";
import { modules } from "@/data/modules";
import { categories } from "@/data/categories";
import { APP_VERSION } from "@/data/version";
import { cases } from "@/data/cases";
import { visibleTextList } from "@/data/visibility";
import { PermitCategoryView, PermitGroupView } from "./permit-navigation";
import { permisosGroups } from "@/data/permisos";
import { AlcoholemiaView } from "./alcoholemia";
import { SeguridadPublicaView } from "./seguridad-publica";
import { VmpGuideView } from "./guided-traffic-module";
import { TerracesCategoryView } from "./terraces";
import { TerraceVisualHelp } from "./terrace-visual-guides";
import { EstablishmentsInspectionView } from "./establishments";
import { VentaNoSedentariaCategoryView } from "./non-sedentary-sales";
import { ConvivenciaCategoryView } from "./convivencia";
import { UrbanismoGuideView } from "./urbanismo";
import { LibraryView } from "./library-view";
import { CaseSheet } from "./case-sheet";
import { Assistant, assistantEnabled } from "./assistant";
import { BottomNavigation, type PrimarySection } from "./bottom-navigation";
import { seguridadPublicaBlockFromCategoryId, seguridadPublicaBlockLabel, seguridadPublicaSearchEntries } from "@/data/seguridad-publica";
import { publicPath } from "@/lib/public-path";
import { urbanismoSearchEntry, type UrbanismoRouteId } from "@/data/urbanismo";
import { operationalToolSearchEntries } from "@/data/operational-tools";
import { vmpGuide } from "@/data/vmp";
import { establishmentsInspection } from "@/data/establishments";
import type { KnowledgeDestination } from "@/lib/operational/knowledge/types";
import type { OperationalCase, PermitOperationalCase, SpecificRegulationDestination } from "@/data/types";
type View = { librarySources?: boolean; vmpView?: (typeof vmpGuide.areas)[number]["id"] | "casos"; vmpCase?: string; inspectionControl?: string; alcoholReading?: string; moduleId?: string; categoryId?: string; permitGroupId?: string; convivenciaGroup?: string; caseId?: string; securityPublicConceptId?: string; urbanismoRouteId?: UrbanismoRouteId; library?: boolean; help?: boolean };
const euro = new Intl.NumberFormat("es-ES", { style: "currency", currency: "EUR" });
const normalize = (value: string) => value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

export default function Home() {
  const [view, setView] = useState<View>({}); const [query, setQuery] = useState(""); const [copied, setCopied] = useState(false); const [activeSection, setActiveSection] = useState<PrimarySection>("home");
  const searchInputRef = useRef<HTMLInputElement>(null);
  const validCases = useMemo(() => cases.filter((item) => item.estado === "validado"), []);
  const selectedModule = modules.find((item) => item.id === view.moduleId); const selectedCategory = categories.find((item) => item.id === view.categoryId); const selectedPermitGroup = permisosGroups.find((item) => item.id === view.permitGroupId); const selectedCase = validCases.find((item) => item.id === view.caseId); const isTerraceContext = selectedCategory?.id === "policia_administrativa_terrazas";
  const showBack = Boolean(selectedModule || selectedCategory || selectedCase || view.library || view.help);
  const showSearch = !selectedCase && !view.library && !view.help;
  const results = useMemo(() => { const q = normalize(query.trim()); if (!q) return []; const caseResults = validCases.filter((item) => normalize([item.titulo, ...item.palabras_clave, item.modulo, item.categoria, modules.find((module) => module.id === item.modulo)?.nombre, categories.find((category) => category.id === item.categoria)?.nombre, item.norma, item.articulo].filter(Boolean).join(" ")).includes(q)).map((item) => ({ kind: "case" as const, item })); const publicResults = seguridadPublicaSearchEntries.filter((item) => normalize([item.titulo, ...item.sinonimos, item.bloque, item.norma, item.resultado, ...item.comprobar].join(" ")).includes(q)).map((item) => ({ kind: "security-public" as const, item })); const urbanismoResults = normalize([urbanismoSearchEntry.titulo, urbanismoSearchEntry.categoria, ...urbanismoSearchEntry.palabrasClave].join(" ")).includes(q) ? [{ kind: "urbanismo" as const, item: urbanismoSearchEntry }] : []; const toolResults = operationalToolSearchEntries.filter((item) => normalize([item.titulo, ...item.sinonimos].join(" ")).includes(q)).map((item) => ({ kind: "tool" as const, item })); return [...caseResults, ...publicResults, ...urbanismoResults, ...toolResults]; }, [query, validCases]);
  const scrollTop = () => window.scrollTo({ top: 0, left: 0, behavior: "auto" });
  const openHome = () => { setView({}); setQuery(""); setActiveSection("home"); scrollTop(); };
  const openSearch = () => { setView({}); setQuery(""); setActiveSection("search"); scrollTop(); window.requestAnimationFrame(() => searchInputRef.current?.focus()); };
  const openLibrary = () => { setView({ library: true }); setQuery(""); setActiveSection("library"); scrollTop(); };
  const openHelp = () => { setView({ help: true }); setQuery(""); setActiveSection("help"); scrollTop(); };
  const openCase = (item: OperationalCase) => { const permitGroupId = (item as PermitOperationalCase).subgrupo; const convivenciaGroup = item.categoria === "policia_administrativa_convivencia" ? (view.categoryId === item.categoria ? view.convivenciaGroup : undefined) ?? item.datos_adicionales?.convivencia?.grupo : undefined; setView({ moduleId: item.modulo, categoryId: item.categoria, permitGroupId, convivenciaGroup, caseId: item.id }); setQuery(""); setActiveSection("home"); scrollTop(); };
  const openSpecificRegulation = (destination: SpecificRegulationDestination) => {
    if (destination.tipo === "caso") {
      const target = validCases.find((item) => item.id === destination.caseId);
      if (target) openCase(target);
      return;
    }
    if (destination.tipo === "urbanismo") {
      setView({ moduleId: "policia_administrativa", categoryId: "policia_administrativa_urbanismo", urbanismoRouteId: destination.routeId });
    } else {
      const target = categories.find((category) => category.id === destination.categoryId);
      if (!target) return;
      setView({ moduleId: target.modulo, categoryId: target.id });
    }
    setQuery(""); setActiveSection("home"); scrollTop();
  };
  const openKnowledge = (destination: KnowledgeDestination) => {
    switch (destination.kind) {
      case "case":
        return openSpecificRegulation({ tipo: "caso", caseId: destination.id });
      case "category":
        return openSpecificRegulation({ tipo: "categoria", categoryId: destination.id });
      case "urbanismo":
        return openSpecificRegulation({ tipo: "urbanismo", routeId: destination.id });
      case "publicSecurity": {
        const concept = seguridadPublicaSearchEntries.find(({ id, categoria }) => id === destination.id && categoria === destination.categoryId);
        if (!concept) return;
        setView({ moduleId: concept.modulo, categoryId: concept.categoria, securityPublicConceptId: concept.id });
        break;
      }
      case "establishment":
        if (!establishmentsInspection.controles.some(({ id }) => id === destination.id)) return;
        setView({ moduleId: "policia_administrativa", categoryId: establishmentsInspection.categoria, inspectionControl: destination.id });
        break;
      case "vmpArea":
        if (!vmpGuide.areas.some(({ id }) => id === destination.id)) return;
        setView({ moduleId: "seguridad_vial", categoryId: vmpGuide.categoria, vmpView: destination.id });
        break;
      case "vmpPractice":
        if (!vmpGuide.casos_practicos.some(({ id }) => id === destination.id)) return;
        setView({ moduleId: "seguridad_vial", categoryId: vmpGuide.categoria, vmpView: "casos", vmpCase: destination.id });
        break;
      case "library":
        setView({ library: true, librarySources: true });
        setQuery("");
        setActiveSection("library");
        scrollTop();
        return;
      case "document":
        return openLibrary();
    }
    setQuery("");
    setActiveSection("home");
    scrollTop();
  };
  const openVmpSharedCase = (item: OperationalCase) => { setView({ moduleId: "seguridad_vial", categoryId: "seguridad_vial_vmp", caseId: item.id }); setQuery(""); setActiveSection("home"); scrollTop(); };
  const goBack = () => { setView(view.library || view.help ? {} : selectedCase ? { moduleId: view.moduleId, categoryId: view.categoryId, permitGroupId: (selectedCase as PermitOperationalCase).subgrupo, convivenciaGroup: selectedCase.categoria === "policia_administrativa_convivencia" ? view.convivenciaGroup : undefined } : selectedPermitGroup ? { moduleId: view.moduleId, categoryId: view.categoryId } : view.categoryId === "policia_administrativa_convivencia" && view.convivenciaGroup ? { moduleId: view.moduleId, categoryId: view.categoryId } : selectedCategory ? { moduleId: view.moduleId } : {}); setActiveSection("home"); scrollTop(); };
  const backLabel = view.categoryId === "policia_administrativa_convivencia" ? selectedCase ? `← Volver a ${view.convivenciaGroup ?? "Convivencia"}` : view.convivenciaGroup ? "← Volver a los grupos" : "← Volver a Policía Administrativa" : "← Volver a la Base Operativa";
  const copySummary = async (item: OperationalCase) => { const amount = item.importe_fijo != null ? `${item.calificacion}: ${euro.format(item.importe_fijo)} (${euro.format(item.importe_reducido ?? 0)} con reducción)` : item.rango_min != null && item.rango_max != null ? `${item.calificacion}: ${euro.format(item.rango_min)} – ${euro.format(item.rango_max)}` : item.calificacion ?? "Sin cuantía cerrada"; const norm = item.norma_infringida && item.articulo_infringido ? `${item.norma_infringida} — art. ${item.articulo_infringido}` : `${item.norma} — art. ${item.articulo}`; const text = `${item.titulo}\n${item.resultado}\n${norm}\n${item.tipificacion_norma && item.tipificacion_articulo ? `Tipificación: ${item.tipificacion_norma} — art. ${item.tipificacion_articulo}\n` : ""}${item.textoDenuncia ? `Texto para el boletín: ${item.textoDenuncia}\n` : ""}${item.codificado ? `Codificado: ${item.codificado}\n` : ""}${amount}\n${item.inmovilizacion ? `Inmovilización: ${item.inmovilizacion}. ${item.motivo_inmovilizacion ?? ""}\n` : ""}Actuación: ${visibleTextList(item.actuacion_breve ?? item.actuacion).join(" ")}\nÓrgano actuante: ${item.competencia_denuncia}\nÓrgano sancionador: ${item.competencia_resuelve}`; await navigator.clipboard.writeText(text); setCopied(true); window.setTimeout(() => setCopied(false), 1800); };
  return <main className={isTerraceContext ? "has-terrace-toolbar" : undefined}><header className="topbar"><div className="brandmark"><Image src={publicPath("/branding/emblema-base-operativa.png")} alt="Emblema Base Operativa Policía Local" width={50} height={50} unoptimized /></div><div className="brandcopy"><span className="eyebrow">BASE OPERATIVA · VERSIÓN {APP_VERSION}</span><h1>Policía Local <span>· consulta operativa</span></h1></div><button className="library-link" aria-label="Biblioteca" onClick={openLibrary}><b aria-hidden="true">▤</b><span>Biblioteca</span></button></header>{isTerraceContext && <div className="terrace-help-toolbar"><TerraceVisualHelp /></div>}<div className="shell">
    {assistantEnabled && <div hidden={activeSection !== "home" || showBack || Boolean(query)}>
      <Assistant cases={validCases} categories={categories} openModule={(id) => {
        setView({ moduleId: id }); setQuery(""); setActiveSection("home"); scrollTop();
      }} openCategory={(id) => {
        const category = categories.find((item) => item.id === id);
        if (category) openSpecificRegulation({ tipo: "categoria", categoryId: id });
      }} openCase={(id) => {
        const item = validCases.find((entry) => entry.id === id);
        if (item) openCase(item);
      }} openKnowledge={openKnowledge} openAlcoholemia={(reading) => {
        setView({ moduleId: "seguridad_vial", categoryId: "seguridad_vial_alcoholemia", alcoholReading: reading ?? undefined });
        setQuery("");
        setActiveSection("home");
        scrollTop();
      }} />
    </div>}
    {(showBack || showSearch) && <div className="quick-access-panel">
      {showBack && <button className="back quick-access-back" onClick={goBack}>{backLabel}</button>}
      {showSearch && <section className="searchbox"><label htmlFor="search">Consulta rápida</label><div className="searchrow"><b aria-hidden="true">⌕</b><input ref={searchInputRef} id="search" type="search" value={query} onFocus={() => setActiveSection("search")} onChange={(e) => setQuery(e.target.value)} placeholder="Buscar por caso, materia, norma, artículo o palabra clave…" autoComplete="off" />{query && <button className="search-clear" onClick={() => setQuery("")} aria-label="Borrar búsqueda">×</button>}</div>{query && <div className="results"><p>{results.length ? `${results.length} resultado${results.length > 1 ? "s" : ""}` : "No hay contenido que coincida"}</p>{results.map((result) => <button key={`${result.kind}-${result.item.id}`} onClick={() => result.kind === "case" ? openCase(result.item) : result.kind === "urbanismo" ? (setView({ moduleId: "policia_administrativa", categoryId: result.item.categoria }), setQuery(""), setActiveSection("home"), scrollTop()) : result.kind === "tool" ? (setView({ moduleId: result.item.modulo, categoryId: result.item.categoria }), setQuery(""), setActiveSection("home"), scrollTop()) : (setView({ moduleId: "seguridad_publica", categoryId: result.item.categoria, securityPublicConceptId: result.item.id }), setQuery(""), setActiveSection("home"), scrollTop())}><span><strong>{result.item.titulo}</strong><small>{result.kind === "case" ? `${modules.find((m) => m.id === result.item.modulo)?.nombre} · ${categories.find((c) => c.id === result.item.categoria)?.nombre}` : result.kind === "tool" ? `${modules.find((m) => m.id === result.item.modulo)?.nombre} · Herramienta operativa` : result.kind === "urbanismo" ? "Policía Administrativa · Urbanismo" : `Seguridad Pública · ${seguridadPublicaBlockLabel(result.item.bloque)}`}</small></span><b aria-hidden="true">›</b></button>)}</div>}</section>}
    </div>}
    {view.library && <LibraryView key={String(Boolean(view.librarySources))} initialSection={view.librarySources ? "sources" : "documents"} onBack={goBack} />}
    {view.help && <HelpView />}
    {!selectedModule && !query && !view.library && !view.help && <section><div className="intro"><p>Selecciona un ámbito de actuación</p><span>Ámbito operativo: Policía Local de Torrent, Comunitat Valenciana. Cada ficha identifica si su norma es estatal, autonómica o local.</span><small>El estado interno «validado» indica publicación editorial y controles estructurales superados; no equivale a certificación jurídica completa ni sustituye la comprobación de vigencia y del caso concreto.</small></div><div className="modulegrid">{modules.filter((m) => m.activo).sort((a,b) => a.orden-b.orden).map((m) => { const count = m.id === "seguridad_publica" ? seguridadPublicaSearchEntries.length : validCases.filter((c) => c.modulo === m.id).length; return <button className={`modulecard module-${m.id}`} key={m.id} onClick={() => { setView({ moduleId: m.id }); setActiveSection("home"); scrollTop(); }}><span className="moduleicon" aria-hidden="true">{m.icono ?? "◆"}</span><span><strong>{m.nombre}</strong><small>{m.descripcion}</small><em>{count ? `${count} ${m.id === "seguridad_publica" ? "conceptos operativos" : "casos disponibles"}` : "Contenido en desarrollo"}</em></span><b aria-hidden="true">›</b></button>})}</div></section>}
    {selectedModule && !selectedCategory && <section className={`module-view-${selectedModule.id}`}><div className="sectionhead"><span className="kicker">MÓDULO</span><h2 className="icon-heading"><span className="heading-icon" aria-hidden="true">{selectedModule.icono}</span>{selectedModule.nombre}</h2><p>{selectedModule.descripcion}</p></div>{categories.some((c) => c.modulo === selectedModule.id && c.activo) ? <div className="listcards navigation-list">{categories.filter((c) => c.modulo === selectedModule.id && c.activo).sort((a,b) => a.orden-b.orden).map((c) => { const count = validCases.filter((item) => item.categoria === c.id).length; const isTool = c.id === "seguridad_vial_alcoholemia" || c.id === "seguridad_vial_vmp" || c.id === "policia_administrativa_urbanismo" || c.id === "policia_administrativa_establecimientos_actividades" || c.id.startsWith("seguridad_publica_"); return <button key={c.id} onClick={() => { setView({ moduleId: selectedModule.id, categoryId: c.id }); setActiveSection("home"); scrollTop(); }}><span className="nav-card-icon" aria-hidden="true">{c.icono ?? "◆"}</span><span><strong>{c.nombre}</strong><small>{c.descripcion}</small></span><em>{isTool ? "Herramienta operativa" : `${count} ${count === 1 ? "caso" : "casos"}`}</em><b aria-hidden="true">›</b></button>})}</div> : <Empty text="La arquitectura del módulo ya está preparada para incorporar categorías y casos publicados." />}</section>}
    {selectedCategory && !selectedCase && !selectedPermitGroup && (selectedCategory.id === "seguridad_vial_permisos" ? <PermitCategoryView category={selectedCategory} cases={validCases.filter((item) => item.categoria === selectedCategory.id) as PermitOperationalCase[]} groups={permisosGroups} onOpenCase={openCase} onOpenGroup={(group) => { setView({ moduleId: selectedModule?.id, categoryId: selectedCategory.id, permitGroupId: group.id }); window.scrollTo({ top: 0, behavior: "smooth" }); }} /> : selectedCategory.id === "seguridad_vial_alcoholemia" ? <AlcoholemiaView onBack={goBack} initialReading={view.alcoholReading} /> : selectedCategory.id === "seguridad_vial_vmp" ? <VmpGuideView key={view.vmpCase ?? view.vmpView} initialView={view.vmpView} initialCaseId={view.vmpCase} cases={validCases} onOpenCase={openVmpSharedCase} /> : selectedCategory.id === "policia_administrativa_urbanismo" ? <UrbanismoGuideView initialRouteId={view.urbanismoRouteId} /> : selectedCategory.id === "policia_administrativa_terrazas" ? <TerracesCategoryView cases={validCases.filter((item) => item.categoria === selectedCategory.id)} onOpenCase={openCase} /> : selectedCategory.id === "policia_administrativa_venta_no_sedentaria" ? <VentaNoSedentariaCategoryView cases={validCases.filter((item) => item.categoria === selectedCategory.id)} onOpenCase={openCase} /> : selectedCategory.id === "policia_administrativa_convivencia" ? <ConvivenciaCategoryView cases={validCases.filter((item) => item.categoria === selectedCategory.id)} onOpenCase={openCase} selectedGroup={view.convivenciaGroup} onSelectGroup={(group) => setView({ moduleId: view.moduleId, categoryId: selectedCategory.id, convivenciaGroup: group })} /> : selectedCategory.id === "policia_administrativa_establecimientos_actividades" ? <EstablishmentsInspectionView initialControl={view.inspectionControl} /> : seguridadPublicaBlockFromCategoryId(selectedCategory.id) ? <SeguridadPublicaView key={`${selectedCategory.id}-${view.securityPublicConceptId ?? "overview"}`} block={seguridadPublicaBlockFromCategoryId(selectedCategory.id)!} initialConceptId={view.securityPublicConceptId} onBack={goBack} /> : <section className={`module-view-${selectedModule?.id}`}><div className="sectionhead"><span className="kicker">{selectedModule?.nombre}</span><h2 className="icon-heading"><span className="heading-icon" aria-hidden="true">{selectedCategory.icono}</span>{selectedCategory.nombre}</h2><p>{selectedCategory.descripcion}</p></div><div className="listcards navigation-list">{validCases.filter((item) => item.categoria === selectedCategory.id).map((item) => <button key={item.id} onClick={() => openCase(item)}><span className="nav-card-icon nav-card-icon-neutral" aria-hidden="true">📋</span><span><strong>{item.titulo}</strong><small>{item.norma} · art. {item.articulo}</small></span>{item.alerta_penal && <em className="warningtag">Atención penal</em>}<b aria-hidden="true">›</b></button>)}</div>{!validCases.some((item) => item.categoria === selectedCategory.id) && <Empty title="Sin casos publicados" text="Los casos en borrador, revisión o bloqueados no se muestran como utilizables." />}</section>)}
    {selectedPermitGroup && !selectedCase && <PermitGroupView group={selectedPermitGroup} cases={validCases.filter((item) => item.categoria === "seguridad_vial_permisos") as PermitOperationalCase[]} onOpenCase={openCase} />}
    {selectedCase && <CaseSheet key={selectedCase.id} item={selectedCase} copied={copied} onNavigate={openSpecificRegulation} onCopy={() => copySummary(selectedCase.datos_adicionales?.variantes_arci?.length ? { ...selectedCase, textoDenuncia: undefined, calificacion: "Código e importe según la variante ARCI del tipo de vehículo" } : selectedCase)} />}
  </div><footer className="support-note"><b aria-hidden="true">⚠</b><span><strong>Herramienta de apoyo para Policía Local</strong>. Verificar siempre la normativa vigente, el ámbito competencial y las circunstancias concretas.</span></footer><BottomNavigation active={activeSection} onHome={openHome} onSearch={openSearch} onLibrary={openLibrary} onHelp={openHelp} /></main>;
}
function Empty({ title="Contenido en desarrollo", text }: { title?: string; text: string }) { return <div className="empty"><h3>{title}</h3><p>{text}</p></div> }
function HelpView() {
  return <section className="help-card"><div className="sectionhead"><span className="kicker">AYUDA OPERATIVA</span><h2>Cómo utilizar la Base</h2><p>Orientación breve para una consulta rápida y segura.</p></div><div className="help-grid"><article><h3>Navegación</h3><p>Usa Inicio para volver a los módulos y la barra inferior para acceder a las funciones principales.</p></article><article><h3>Búsqueda</h3><p>Localiza casos, materias, normas, artículos, conceptos y palabras clave desde un único buscador.</p></article><article><h3>Colores y estados</h3><p>Los colores separan materias y destacan advertencias. La conclusión escrita determina siempre la actuación.</p></article><article><h3>Versión y alcance</h3><p>Versión {APP_VERSION}. Herramienta de apoyo para Policía Local de Torrent, Comunitat Valenciana: revisa si la norma aplicable es estatal, autonómica o local. «Validado» es un estado editorial/estructural, no una certificación jurídica completa.</p></article></div></section>;
}
