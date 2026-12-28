/** Everything that changes between a preview, the first launch and the release. Read once, when the site is built. */
export interface SiteConfig {
  /** Public address with no slash at the end, or null while there is no domain. */
  siteUrl: string | null;
  /** Address of the web app, or null before the release. */
  webAppUrl: string | null;
  /** Search engines are asked to stay away until there is a domain and a contact address. */
  indexable: boolean;
}

type Env = Record<string, string | undefined>;

function httpsUrl(env: Env, name: string): URL | null {
  const value = env[name]?.trim();
  if (!value) return null;
  const url = URL.canParse(value) ? new URL(value) : null;
  if (url?.protocol !== "https:") throw new Error(`${name} must be a full https address, such as https://example.com.`);
  return url;
}

export function readConfig(env: Env): SiteConfig {
  const site = httpsUrl(env, "SITE_URL");
  if (site && site.href !== `${site.origin}/`) throw new Error("SITE_URL must be a domain with no path.");
  return {
    siteUrl: site?.origin ?? null,
    webAppUrl: httpsUrl(env, "LINGOS_WEB_APP_URL")?.href ?? null,
    indexable: Boolean(site && env.LINGOS_CONTACT_EMAIL?.trim()),
  };
}

export const config = readConfig(process.env);

/** Pages for search engines. Privacy and support are added to the site by scripts/assemble.mjs. */
export const PAGES = ["/", "/privacy/", "/privacy/en/", "/support/", "/support/en/"];
