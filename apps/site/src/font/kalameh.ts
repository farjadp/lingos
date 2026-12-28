import { readFileSync } from "node:fs";
import path from "node:path";
import regular from "../../private-font/KalamehWeb-Regular.woff2";
import medium from "../../private-font/KalamehWeb-Medium.woff2";
import semiBold from "../../private-font/KalamehWeb-SemiBold.woff2";
import bold from "../../private-font/KalamehWeb-Bold.woff2";
import extraBold from "../../private-font/KalamehWeb-ExtraBold.woff2";
import black from "../../private-font/KalamehWeb-Black.woff2";
import { LICENCE, licenceNotice } from "./choose";

/** The bought font. next.config.ts puts this file in place of rubik.ts only when the font files are on this computer. */
const weights = { 400: regular, 500: medium, 600: semiBold, 700: bold, 800: extraBold, 900: black };

/** The licence asks for its notice, with the code, right before the font. The text stays in the private file and is read while building. */
const notice = licenceNotice(readFileSync(path.join(process.cwd(), "private-font", LICENCE), "utf8"), process.env.KALAMEH_LICENCE);

export const font = {
  name: "kalameh",
  // The headline and the body text. The others load when the page uses them.
  preload: [black, regular],
  css: `/*\n${notice}\n*/` + Object.entries(weights).map(([weight, url]) =>
    `@font-face{font-family:Kalameh;src:url(${url}) format("woff2");font-weight:${weight};font-display:swap}`).join(""),
};
