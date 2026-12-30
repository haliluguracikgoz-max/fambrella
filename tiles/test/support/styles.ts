import { LANGUAGES } from "../../src/languages.ts";
import { buildStyle } from "../../src/style/index.ts";
import { THEMES } from "../../src/style/palette.ts";

export const ADDRESSES = { publicUrl: "https://tiles.example.com", tileVersion: "1", assetVersion: "2", maxZoom: 15 };

/** Both themes in all languages. */
export function allStyles() {
  return THEMES.flatMap((theme) =>
    LANGUAGES.map((language) => ({ theme, language, label: `${theme} ${language}`, style: buildStyle(theme, language, ADDRESSES) })));
}
