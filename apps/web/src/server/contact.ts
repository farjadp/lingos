import "server-only";

/**
 * Who runs this server and how to reach them, for the public pages.
 * It comes from the environment only: this repository is public and holds no contact details.
 */
export interface Contact { email: string | null; operator: string | null }

/** Strict on purpose: the address goes into a `mailto:` link. */
const EMAIL = /^[a-z0-9._+-]+@[a-z0-9-]+(\.[a-z0-9-]+)+$/i;

export function getContact(env: Record<string, string | undefined> = process.env): Contact {
  const email = env.LINGOS_CONTACT_EMAIL?.trim() ?? "";
  return { email: EMAIL.test(email) ? email : null, operator: env.LINGOS_OPERATOR_NAME?.trim() || null };
}
