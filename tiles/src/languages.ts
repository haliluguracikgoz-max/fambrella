/** The languages of the product, and the script each one is read in. */
export const LANGUAGES = ["tr", "en", "fr", "de", "es", "pt", "ar"] as const;
export type Language = (typeof LANGUAGES)[number];

/** `tr`, `TR` and `tr-TR` all mean Turkish. Anything unknown is English. */
export function pickLanguage(requested: string | null | undefined): Language {
  const code = requested?.toLowerCase().split(/[-_]/)[0];
  return LANGUAGES.find((language) => language === code) ?? "en";
}
