import { existsSync, readFileSync } from "node:fs";
import path from "node:path";

export const LICENCE = "FontLicense.txt";

/** Everything the bought font needs. The files stay in private-font, outside Git. */
export const KALAMEH = [
  ...["Regular", "Medium", "SemiBold", "Bold", "ExtraBold", "Black"].map((weight) => `KalamehWeb-${weight}.woff2`),
  LICENCE,
];

/** The top of the licence file, down to the dots in brackets where the code belongs. */
export function licenceNotice(text: string, code?: string) {
  const notice = text.replace(/^\uFEFF/, "").match(/^[^]*?\w[^]*?\(\.{5}\)/)?.[0].trim();
  if (!notice || /\*\/|</.test(notice)) throw new Error(`The notice is missing from apps/site/private-font/${LICENCE}. Copy the file again from the font's package, unchanged.`);
  return code?.trim() ? notice.replace("(.....)", `(${code.trim()})`) : notice;
}

/** Kalameh when its files are here, otherwise Rubik. A build for the public stops until Kalameh is allowed there. */
export function chooseFont(env: Record<string, string | undefined>, folder: string): "kalameh" | "rubik" {
  const wanted = env.SITE_FONT?.trim();
  if (wanted && wanted !== "rubik") throw new Error("SITE_FONT can only be rubik. Leave it empty to use Kalameh when its files are here.");
  if (wanted) return "rubik";

  const missing = KALAMEH.filter((file) => !existsSync(path.join(folder, file)));
  if (missing.length === KALAMEH.length) return "rubik";
  if (missing.length) throw new Error(`apps/site/private-font is not complete. Missing: ${missing.join(", ")}.`);

  licenceNotice(readFileSync(path.join(folder, LICENCE), "utf8"));

  const code = env.KALAMEH_LICENCE?.trim();
  if (code && !/^[0-9a-z]{6}$/i.test(code)) throw new Error("KALAMEH_LICENCE must be the 6 characters of the licence code.");
  const listed = env.SITE_LISTED?.trim();
  const isPublic = [env.SITE_URL?.trim() && "SITE_URL", listed && listed !== "false" && "SITE_LISTED", env.LINGOS_WEB_APP_URL?.trim() && "LINGOS_WEB_APP_URL"].filter(Boolean);
  if (isPublic.length && !code)
    throw new Error(
      `This build is for the public (${isPublic.join(", ")}) and contains Kalameh, a bought font. `
      + "To publish with it, set KALAMEH_LICENCE to the licence code issued for this site. To publish with the free font, set SITE_FONT=rubik. "
      + "See apps/site/private-font/README.md.",
    );
  return "kalameh";
}
