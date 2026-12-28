import type { Metadata } from "next";
import Link from "next/link";
import AdminNav from "@/components/admin/AdminNav";
import { requireAdmin } from "@/server/auth";
import { logoutAction } from "../actions";

export const metadata: Metadata = { title: "ادمین · LingOS", robots: { index: false } };

export default async function PanelLayout({ children }: LayoutProps<"/admin">) {
  await requireAdmin();
  return (
    <>
      <header className="top">
        <div className="top-in wide">
          <div className="row">
            <Link className="btn quiet" href="/">دیدن برنامه</Link>
            <form action={logoutAction}><button className="btn quiet">خروج</button></form>
          </div>
          <Link href="/admin" className="brand" aria-label="LingOS">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/logo.svg" alt="LingOS" width={128} height={31} />
          </Link>
        </div>
      </header>
      <div className="admin">
        <AdminNav />
        <main>{children}</main>
      </div>
    </>
  );
}
