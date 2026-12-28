import "server-only";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";
import { SESSION_DAYS, sessionValid } from "./auth-core";
import { getDb } from "./db";

export const COOKIE = "lingos_admin";

export const isAdmin = cache(async () => {
  const token = (await cookies()).get(COOKIE)?.value;
  return token ? sessionValid(await getDb(), token) : false;
});

/** Call this first in every admin page, action and route. The layout alone is not a guard. */
export async function requireAdmin() {
  if (!(await isAdmin())) redirect("/admin/login");
  return getDb();
}

export async function clientAddress() {
  const h = await headers();
  return h.get("x-forwarded-for")?.split(",")[0].trim() || "local";
}

export async function setSession(token: string) {
  const https = (await headers()).get("x-forwarded-proto") === "https";
  (await cookies()).set(COOKIE, token, {
    httpOnly: true,
    // Safari refuses secure cookies on http://localhost.
    secure: https,
    sameSite: "strict",
    path: "/",
    maxAge: SESSION_DAYS * 86400,
  });
}
