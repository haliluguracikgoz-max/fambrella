/**
 * Which name a label shows.
 *
 * First the name in the reader's language. Without one, the local name if the reader can read its
 * script, else the English name, else the local name as it is. Places add the local name on a
 * second line when it is written in another script, because that is what the signs there say.
 *
 * The tiles mark scripts: `script` is missing for Latin names and set for all others. A name that
 * is given in several scripts is split into `name`, `name2` and `name3`.
 */
import type { ExpressionSpecification } from "@maplibre/maplibre-gl-style-spec";
import type { Language } from "../languages.ts";

const PARTS = [["name", "script"], ["name2", "script2"], ["name3", "script3"]] as const;

/** Scripts that need no reordering or joining of letters beyond what MapLibre does on every platform. */
const DRAWABLE = [
  "Arabic", "Armenian", "Cyrillic", "Georgian", "Greek", "Han", "Hangul", "Hebrew", "Hiragana", "Katakana",
  "Mixed-Japanese",
];

export function readableName(language: Language): ExpressionSpecification {
  const readable = (script: string): ExpressionSpecification =>
    language === "ar" ? ["==", ["get", script], "Arabic"] : ["!", ["has", script]];
  const branches = PARTS.flatMap(([name, script]) => [
    ["all", ["has", name], readable(script)],
    ["get", name],
  ]);
  const latin = language === "ar" ? [["!", ["has", "script"]], ["get", "name"]] : [];
  return [
    "case",
    ["has", `name:${language}`],
    ["get", `name:${language}`],
    ...branches,
    ...latin,
    ["coalesce", ["get", "name:en"], ["get", "name"]],
  ] as unknown as ExpressionSpecification;
}

/** The readable name, and below it the local one when that is in another script. */
export function placeName(language: Language, softer: string): ExpressionSpecification {
  const name = readableName(language);
  const otherScript: ExpressionSpecification =
    language === "ar"
      ? ["any", ["!", ["has", "script"]], ["in", ["get", "script"], ["literal", DRAWABLE]]]
      : ["in", ["coalesce", ["get", "script"], ""], ["literal", DRAWABLE]];
  return [
    "case",
    ["all", otherScript, ["!=", name, ["get", "name"]]],
    ["format", name, {}, "\n", {}, ["get", "name"], { "font-scale": 0.86, "text-color": softer }],
    ["format", name, {}],
  ] as unknown as ExpressionSpecification;
}

/** Streets show one line; abroad, where only the world data exists, at least their first number. */
export function streetName(language: Language): ExpressionSpecification {
  const numbers: ExpressionSpecification = ["get", "ref"];
  return [
    "case",
    ["has", "name"],
    readableName(language),
    ["in", ";", ["coalesce", numbers, ""]],
    ["slice", numbers, 0, ["index-of", ";", numbers]],
    numbers,
  ];
}
