import { CONTENT_KINDS, fa } from "@lingos/core";
import Link from "next/link";
import { KIND_FA } from "@/components/admin/labels";
import { getAiSettings, usageToday } from "@/server/ai";
import { requireAdmin } from "@/server/auth";
import { countContent } from "@/server/content";
import { keyStates, PROVIDER_LABEL, PROVIDERS } from "@/server/keys";

export default async function Dashboard() {
  const db = await requireAdmin();
  const [counts, ai, use, keys] = await Promise.all([countContent(db), getAiSettings(db), usageToday(db), keyStates(db)]);
  return (
    <>
      <h1>نمای کلی</h1>
      <p className="lead">اینجا محتوا را می‌سازی. تمرین‌ها و جواب‌های زبان‌آموز روی دستگاه خودش می‌ماند و اینجا دیده نمی‌شود.</p>
      <div className="tiles">
        {CONTENT_KINDS.map((k) => (
          <Link key={k} href={`/admin/content/${k}`} className="card tile">
            <h2>{KIND_FA[k].many}</h2>
            <p className="muted small">{KIND_FA[k].about}</p>
            <div className="row">
              <span className="tag ok">{fa(counts[k].published)} منتشرشده</span>
              {counts[k].draft > 0 && <span className="tag">{fa(counts[k].draft)} پیش‌نویس</span>}
            </div>
          </Link>
        ))}
      </div>
      <h2 className="section">وضعیت سرور</h2>
      <ul className="card list">
        <li className="row between"><span>دیتابیس</span><span>{db.engine === "postgres" ? "PostgreSQL" : "محلی، روی همین دستگاه"}</span></li>
        {PROVIDERS.map((p) => {
          const has = keys[p].from === "panel" || keys[p].from === "server";
          return (
            <li key={p} className="row between">
              <span>کلید {PROVIDER_LABEL[p]}</span>
              <span className={`tag ${has ? "ok" : ""}`}>{has ? "تنظیم شده" : "ندارد"}</span>
            </li>
          );
        })}
        <li className="row between"><span>هوش مصنوعی برای زبان‌آموز</span><Link href="/admin/ai">{ai.enabled ? "روشن" : "خاموش"}</Link></li>
        <li className="row between">
          <span>درخواست‌های ۲۴ ساعت گذشته</span>
          <span>{fa(use.calls)} از {fa(ai.dailyLimit)}{use.failed > 0 && `، ${fa(use.failed)} ناموفق`}{use.ms !== null && `، زمان میانه ${fa(use.ms)} میلی‌ثانیه`}</span>
        </li>
      </ul>
    </>
  );
}
