/** Everything that changes between a preview, a published site and the release. Read once, when the site is built. */
export interface SiteConfig {
  /** Public address with no slash at the end, or null while there is none. It may have a path. */
  siteUrl: string | null;
  /** The path of that address, such as "/lingos". Empty at the root of a domain. */
  basePath: string;
  /** Address of the web app, or null before the release. */
  webAppUrl: string | null;
  /** The maker's venture. Without an address its name is plain text. */
  ashavidUrl: string | null;
  /** Search engines are asked to stay away until this is asked for, and there is an address and a contact. */
  indexable: boolean;
}

type Env = Record<string, string | undefined>;

export const REPOSITORY = "https://github.com/farjadp/lingos";

function httpsUrl(env: Env, name: string): URL | null {
  const value = env[name]?.trim();
  if (!value) return null;
  const url = URL.canParse(value) ? new URL(value) : null;
  if (url?.protocol !== "https:") throw new Error(`${name} must be a full https address, such as https://example.com.`);
  return url;
}

export function readConfig(env: Env): SiteConfig {
  const site = httpsUrl(env, "SITE_URL");
  if (site?.search || site?.hash) throw new Error("SITE_URL must be an address with no ? or #.");
  const listed = env.SITE_LISTED?.trim() || "false";
  if (listed !== "true" && listed !== "false") throw new Error("SITE_LISTED must be true or false.");
  const basePath = site?.pathname.replace(/\/+$/, "") ?? "";
  return {
    siteUrl: site && site.origin + basePath,
    basePath,
    webAppUrl: httpsUrl(env, "LINGOS_WEB_APP_URL")?.href ?? null,
    ashavidUrl: httpsUrl(env, "ASHAVID_URL")?.href ?? null,
    indexable: Boolean(listed === "true" && site && env.LINGOS_CONTACT_EMAIL?.trim()),
  };
}

export const config = readConfig(process.env);

/** Pages for search engines. Privacy and support are added to the site by scripts/assemble.mjs. */
export const PAGES = ["/", "/privacy/", "/privacy/en/", "/support/", "/support/en/"];
