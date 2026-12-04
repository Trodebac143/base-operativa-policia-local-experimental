import { buildCatalog } from "../supabase/functions/consultar-fichas/core.mjs";
import { operationalToolSearchEntries } from "../data/operational-tools.ts";
import { retrievalKeywordGroups, topicAliases } from "../data/assistant-topics.mjs";
import { containsInternalInterfaceLanguage, visibleTextList } from "../data/visibility.ts";

export function buildKnowledge(cases, categories) {
  const catalog = buildCatalog(cases);
  const published = new Set(catalog.map(({ id }) => id));
  const categoryNames = new Map(categories.map(({ id, nombre }) => [id, nombre]));
  const knowledge = [
    ...cases.filter(({ id }) => published.has(id)).map((item) => ({
      id: item.id,
      title: item.titulo,
      category: item.categoria,
      categoryTitle: categoryNames.get(item.categoria),
      keywords: [...new Set([...item.palabras_clave, ...(retrievalKeywordGroups[item.categoria] ?? [])
        .filter((group) => group.some((word) => item.palabras_clave.includes(word))).flat()])],
      checks: visibleTextList(item.que_comprobar),
      warnings: visibleTextList(item.advertencias),
      result: containsInternalInterfaceLanguage(item.resultado) ? undefined : item.resultado,
      conditional: Boolean(item.datos_adicionales && Object.keys(item.datos_adicionales).length),
      record: item,
    })),
    ...categories.filter(({ activo }) => activo).map((category) => ({
      id: category.id,
      title: category.nombre,
      category: category.id,
      categoryTitle: category.nombre,
      keywords: [...new Set([category.descripcion ?? "", ...(topicAliases[category.id] ?? []), ...operationalToolSearchEntries
        .filter((tool) => tool.categoria === category.id).flatMap(({ titulo, sinonimos }) => [titulo, ...sinonimos])])],
      checks: [],
      warnings: [],
      guided: true,
    })),
  ];
  return { catalog, knowledge };
}
