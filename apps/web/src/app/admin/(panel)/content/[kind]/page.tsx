import { dateLabel, fa, isContentKind } from "@lingos/core";
import Link from "next/link";
import { notFound } from "next/navigation";
import { KIND_FA } from "@/components/admin/labels";
import { requireAdmin } from "@/server/auth";
import { listContent } from "@/server/content";

export default async function ContentList({ params, searchParams }: PageProps<"/admin/content/[kind]">) {
  const db = await requireAdmin();
  const { kind } = await params;
  if (!isContentKind(kind)) notFound();
  const q = String((await searchParams).q ?? "").slice(0, 100);
  const rows = await listContent(db, kind, q);
  const t = KIND_FA[kind];
  return (
    <>
      <div className="row between">
        <h1>{t.many}</h1>
        <Link className="btn" href={`/admin/content/${kind}/new`}>{t.one} تازه</Link>
      </div>
      <p className="lead">{t.about}</p>
      <form className="row field" role="search">
        <input className="grow" type="text" name="q" defaultValue={q} aria-label="جست‌وجو" placeholder="جست‌وجو در عنوان و متن" />
        <button className="btn ghost">جست‌وجو</button>
      </form>
      {rows.length === 0 ? (
        <div className="card"><p>{q ? "چیزی پیدا نشد." : `هنوز ${t.one}ی نساخته‌ای.`}</p></div>
      ) : (
        <ul className="card list">
          {rows.map((r) => (
            <li key={r.id} className="row between">
              <div className="grow">
                <Link href={`/admin/content/${kind}/${r.id}`} dir="auto"><b>{r.title}</b></Link>
                <div className="muted small">نسخهٔ {fa(r.version)} · {dateLabel(r.updated_at.toISOString())}</div>
              </div>
              <span className={`tag ${r.status === "published" ? "ok" : ""}`}>{r.status === "published" ? "منتشرشده" : "پیش‌نویس"}</span>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
