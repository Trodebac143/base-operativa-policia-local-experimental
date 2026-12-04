/**
 * Localiza la herramienta y conserva una lectura única, sin interpretar su resultado.
 * @param {string} text
 * @returns {{ kind: "alcoholemia", reading: string | null } | null}
 */
export function recognizeAlcoholemia(text) {
  const normalized = text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
  if (!/\b(?:alcohol(?:emia|imetro)?|alcoholemia|etilometro)\b/u.test(normalized)) return null;

  const readings = [...normalized.matchAll(/(?<![\p{L}\p{N}.,+−-])([0-9]{1,6}(?:[.,][0-9]{1,6})?)\s*mg\s*\/\s*l\b/gu)];
  const [reading] = readings;
  const before = reading ? normalized.slice(0, reading.index) : "";
  const after = reading ? normalized.slice(reading.index + reading[0].length) : "";
  const otherReading = /(?:\d\s*(?:[,;–-]|\b(?:y|e|o|a)\b)|[+−-])\s*$/u.test(before) ||
    /^\s*(?:[,;–-]|\b(?:y|e|o|a)\b)\s*\d/u.test(after);
  const requiresReview = /\b(?:sangre|limite|umbrales?|tasas? maxima?s?)\b/u.test(normalized);
  return { kind: "alcoholemia", reading: readings.length === 1 && !otherReading && !requiresReview
    ? reading[1].replace(".", ",")
    : null };
}
