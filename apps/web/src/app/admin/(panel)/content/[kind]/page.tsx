import { dateLabel, fa, isContentKind, type WordContent } from "@lingos/core";
import Link from "next/link";
import { notFound } from "next/navigation";
import ContentList from "@/components/admin/ContentList";
import { KIND_FA } from "@/components/admin/labels";
import Pager from "@/components/admin/Pager";
import WordsCsv from "@/components/admin/WordsCsv";
import { requireAdmin } from "@/server/auth";
import { listContent, listTitles, listTopics, PAGE, type Status } from "@/server/content";

export default async function ContentPage({ params, searchParams }: PageProps<"/admin/content/[kind]">) {
  const db = await requireAdmin();
  const { kind } = await params;
  if (!isContentKind(kind)) notFound();
  const s = await searchParams;
  const get = (k: string) => String(s[k] ?? "").slice(0, 100);
  const q = get("q");
  const status = (["draft", "published"].includes(get("status")) ? get("status") : "") as Status | "";
  const isWord = kind === "word";
  const topic = isWord ? get("topic") : "";
  const page = Math.max(1, Math.min(10000, Math.trunc(Number(get("page"))) || 1));
  const [{ rows, total }, topics, titles] = await Promise.all([
    listContent(db, kind, { search: q, status: status || undefined, topic, page }),
    isWord ? listTopics(db) : [], isWord ? listTitles(db, kind) : [],
  ]);
  const query = (p: number) => new URLSearchParams(Object.entries({ q, status, topic, page: p > 1 ? String(p) : "" }).filter(([, v]) => v)).toString();
  const t = KIND_FA[kind];
  const filtered = !!(q || status || topic);
  return (
    <>
      <div className="row between">
        <h1>{t.many}</h1>
        <Link className="btn" href={`/admin/content/${kind}/new`}>{t.one} تازه</Link>
      </div>
      <p className="lead">{t.about}</p>
      {isWord && <WordsCsv titles={titles} />}
      <form className="filters" role="search">
        <input className="grow" type="search" name="q" defaultValue={q} aria-label="جست‌وجو" placeholder="جست‌وجو در عنوان و متن" />
        <select name="status" aria-label="وضعیت" defaultValue={status}>
          <option value="">همهٔ وضعیت‌ها</option><option value="published">منتشرشده</option><option value="draft">پیش‌نویس</option>
        </select>
        {isWord && (
          <select name="topic" aria-label="موضوع" defaultValue={topic}>
            <option value="">همهٔ موضوع‌ها</option><option value="-">بدون موضوع</option>
            {topics.map((x) => <option key={x}>{x}</option>)}
          </select>
        )}
        <button className="btn ghost">پیدا کن</button>
        {filtered && <Link className="link small" href={`/admin/content/${kind}`}>پاک کردن</Link>}
      </form>
      {rows.length === 0 ? (
        <div className="card"><p className="nomargin">{filtered || page > 1 ? "چیزی پیدا نشد." : `هنوز ${t.one}ی نساخته‌ای.`}</p></div>
      ) : (
        <>
          <p className="muted small nomargin">{fa(total)} مورد، {q ? "نزدیک‌ترین عنوان اول" : "تازه‌ترین اول"}</p>
          <ContentList key={query(page)} kind={kind} topics={topics} from={query(page)} rows={rows.map((r) => ({
            id: r.id, title: r.title, published: r.status === "published",
            topic: isWord ? (r.data as WordContent).topic ?? "بدون موضوع" : undefined,
            note: isWord ? (r.data as WordContent).fa.join("، ") : dateLabel(r.updated_at.toISOString()),
          }))} />
        </>
      )}
      <Pager page={page} total={total} size={PAGE} href={(p) => `/admin/content/${kind}?${query(p)}`} />
    </>
  );
}
