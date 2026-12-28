import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { chooseFont, KALAMEH, LICENCE, licenceNotice } from "./choose";

const root = mkdtempSync(path.join(tmpdir(), "site-font-"));
const NOTICE = "Made up for this test.\r\n\r\nCode: (.....)";
/** Files with the right names and nothing real in them. The real ones are never needed for a test. */
function folder(name: string, files: string[]) {
  const dir = mkdtempSync(path.join(root, name));
  for (const file of files) writeFileSync(path.join(dir, file), file === LICENCE ? `${NOTICE}\r\n\r\nMore text (.....)` : "");
  return dir;
}
const none = folder("none", ["README.md"]);
const full = folder("full", KALAMEH);
const SITE_URL = "https://example.com";
afterAll(() => rmSync(root, { recursive: true }));

describe("the font of the site", () => {
  it("is Rubik without the bought files, also for a public address", () => {
    expect(chooseFont({}, none)).toBe("rubik");
    expect(chooseFont({ SITE_URL, KALAMEH_LICENCE: "" }, none)).toBe("rubik");
    expect(chooseFont({}, path.join(root, "no-folder"))).toBe("rubik");
  });

  it("is Kalameh when its files are here", () => {
    expect(chooseFont({}, full)).toBe("kalameh");
    expect(chooseFont({ SITE_FONT: "rubik" }, full)).toBe("rubik");
  });

  it("stops a public build with Kalameh until its licence code is given", () => {
    for (const KALAMEH_LICENCE of [undefined, "", " "]) expect(() => chooseFont({ SITE_URL, KALAMEH_LICENCE }, full)).toThrow("for the public (SITE_URL) and contains Kalameh");
    for (const KALAMEH_LICENCE of ["yes", "true", ".....", "*/ {}"]) expect(() => chooseFont({ SITE_URL, KALAMEH_LICENCE }, full)).toThrow("6 characters");
    expect(chooseFont({ SITE_URL, KALAMEH_LICENCE: "000000" }, full)).toBe("kalameh");
    expect(chooseFont({ SITE_URL, SITE_FONT: "rubik" }, full)).toBe("rubik");
    // Each setting of a public site is enough, also without the address.
    expect(() => chooseFont({ SITE_LISTED: "true" }, full)).toThrow("(SITE_LISTED)");
    expect(() => chooseFont({ LINGOS_WEB_APP_URL: "https://app.example.com" }, full)).toThrow("(LINGOS_WEB_APP_URL)");
    expect(chooseFont({ SITE_LISTED: "false", LINGOS_WEB_APP_URL: " " }, full)).toBe("kalameh");
  });

  it("takes the notice from the licence file, and stops when it is not there", () => {
    expect(licenceNotice(`${NOTICE}\r\nMore (.....)`)).toBe(NOTICE);
    expect(licenceNotice(`${NOTICE}\r\nMore (.....)`, "000000")).toBe(NOTICE.replace(".....", "000000"));
    const dir = folder("no-notice", KALAMEH);
    for (const text of ["", "Some other text", "*/ (.....)", "(.....)"]) {
      writeFileSync(path.join(dir, LICENCE), text);
      expect(() => chooseFont({}, dir)).toThrow("The notice is missing");
      expect(chooseFont({ SITE_FONT: "rubik" }, dir)).toBe("rubik");
    }
    rmSync(path.join(dir, LICENCE));
    expect(() => chooseFont({}, dir)).toThrow(`Missing: ${LICENCE}`);
  });

  it("stops on a half filled folder and on a wrong name", () => {
    expect(() => chooseFont({}, folder("half", KALAMEH.slice(1)))).toThrow(KALAMEH[0]);
    expect(() => chooseFont({ SITE_FONT: "kalameh" }, full)).toThrow("SITE_FONT");
  });
});
