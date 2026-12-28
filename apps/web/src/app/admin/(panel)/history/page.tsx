import { dateLabel } from "@lingos/core";
import RestoreButton from "@/components/admin/RestoreButton";
import { ACTION_FA, KIND_FA } from "@/components/admin/labels";
import { requireAdmin } from "@/server/auth";
import { listAudit } from "@/server/content";

export default async function HistoryPage() {
  const db = await requireAdmin();
  const rows = await listAudit(db);
  return (
    <>
      <h1>تاریخچه</h1>
      <p className="lead">۱۰۰ تغییر آخر. «برگرداندن» نسخهٔ قبل از همان تغییر را می‌آورد.</p>
      {rows.length === 0 ? <div className="card"><p>هنوز چیزی تغییر نکرده است.</p></div> : (
        <ul className="card list">
          {rows.map((r) => (
            <li key={r.id} className="row between">
              <div className="grow">
                <b dir="auto">{r.title}</b>
                <div className="small muted">{r.kind ? `${KIND_FA[r.kind].one} · ` : ""}{ACTION_FA[r.action] ?? r.action} · {dateLabel(r.at.toISOString())}</div>
              </div>
              {r.can_restore && <RestoreButton id={r.id} />}
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
