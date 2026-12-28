import "server-only";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";
import { clientFrom, DEVICE_DAYS, loginClient, SESSION_DAYS, sessionValid } from "./auth-core";
import { getDb } from "./db";

export const COOKIE = "lingos_admin";
/** Marks a browser that has signed in before. It opens nothing: strangers just cannot use up its tries. */
const DEVICE = "lingos_admin_device";

export const isAdmin = cache(async () => {
  const token = (await cookies()).get(COOKIE)?.value;
  return token ? sessionValid(await getDb(), token) : false;
});

/** Call this first in every admin page, action and route. The layout alone is not a guard. */
export async function requireAdmin() {
  if (!(await isAdmin())) redirect("/admin/login");
  return getDb();
}

const forwarded = async () => (await headers()).get("x-forwarded-for");
export const clientAddress = async () => clientFrom(await forwarded(), process.env.LINGOS_PROXY_HOPS);

/** Who is signing in: the address to count, and the browser if it is known. */
export const loginFrom = async () => ({
  client: loginClient(await forwarded(), process.env.LINGOS_PROXY_HOPS),
  device: (await cookies()).get(DEVICE)?.value,
});

export async function setSession(token: string, device: string) {
  const options = {
    httpOnly: true,
    // Safari refuses secure cookies on http://localhost.
    secure: (await headers()).get("x-forwarded-proto") === "https",
    sameSite: "strict",
  } as const;
  const jar = await cookies();
  jar.set(COOKIE, token, { ...options, path: "/", maxAge: SESSION_DAYS * 86400 });
  jar.set(DEVICE, device, { ...options, path: "/admin", maxAge: DEVICE_DAYS * 86400 });
}
