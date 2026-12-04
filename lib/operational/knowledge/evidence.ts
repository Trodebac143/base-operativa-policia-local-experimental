import { resolveSourceReferences } from "../../../data/sources";
import { visibleTextList } from "../../../data/visibility";
import type { Evidence, EvidenceKind } from "./types";

export const evidence = (kind: EvidenceKind, ...texts: Array<string | undefined>): Evidence[] =>
  [...new Set(visibleTextList(texts.filter((text): text is string => Boolean(text))))].map((text) => ({ kind, text }));

export const sourceIds = (references: string[]) => [...new Set(resolveSourceReferences(references).map(({ id }) => id))];
