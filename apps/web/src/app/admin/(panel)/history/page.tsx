import { dateLabel, fa } from "@lingos/core";
import Link from "next/link";
import { ACTION_FA, KIND_FA } from "@/components/admin/labels";
import Pager from "@/components/admin/Pager";
import RestoreButton from "@/components/admin/RestoreButton";
import { requireAdmin } from "@/server/auth";
import { listHistory, PAGE } from "@/server/content";

export default async function HistoryPage({ searchParams }: PageProps<"/admin/history">) {
  const db = await requireAdmin();
  const s = await searchParams;
  const whole = (v: unknown) => Math.max(0, Math.min(2e9, Math.trunc(Number(v)) || 0));
  const group = whole(s.group);
  const page = Math.min(10000, whole(s.page)) || 1;
  const rows = await listHistory(db, { group: group || undefined, page });
  return (
    <>
      {group > 0 && <Link href="/admin/history" className="small muted">بازگشت به تاریخچه</Link>}
      <h1>{group ? "تغییرهای با هم" : "تاریخچه"}</h1>
      <p className="lead">«برگرداندن» نسخهٔ قبل از همان تغییر را می‌آورد.</p>
      {rows.length === 0 ? <div className="card"><p className="nomargin">هنوز چیزی تغییر نکرده است.</p></div> : (
        <ul className="card list">
          {rows.map((r) => (
            <li key={r.id} className="row between">
              <div className="grow">
                {r.n > 1 ? <Link href={`/admin/history?group=${r.id}`}><b>{fa(r.n)} مورد با هم</b></Link> : <b dir="auto">{r.title}</b>}
                <div className="small muted">{r.kind && r.n === 1 ? `${KIND_FA[r.kind].one} · ` : ""}{ACTION_FA[r.action] ?? r.action} · {dateLabel(r.at.toISOString())}</div>
              </div>
              {r.can_restore && <RestoreButton id={r.id} />}
            </li>
          ))}
        </ul>
      )}
      <Pager page={page} total={rows[0]?.total ?? 0} size={PAGE} href={(p) => `/admin/history?${group ? `group=${group}&` : ""}page=${p}`} />
    </>
  );
}
