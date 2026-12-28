import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import LoginForm from "@/components/admin/LoginForm";
import { isAdmin } from "@/server/auth";
import { passwordConfigured } from "@/server/auth-core";

export const metadata: Metadata = { title: "ورود ادمین · LingOS", robots: { index: false } };

export default async function LoginPage() {
  await connection();
  if (await isAdmin()) redirect("/admin");
  return (
    <main className="page narrow">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/logo.svg" alt="LingOS" width={128} height={31} />
      <h1 className="section">ورود ادمین</h1>
      {passwordConfigured() ? (
        <LoginForm />
      ) : (
        <div className="notice">
          <p>پنل بسته است، چون هنوز رمزی تنظیم نشده. در پوشهٔ پروژه این دستور را اجرا کن و سرور را دوباره بالا بیاور:</p>
          <code dir="ltr" className="quote en">npm run admin:password</code>
        </div>
      )}
    </main>
  );
}
