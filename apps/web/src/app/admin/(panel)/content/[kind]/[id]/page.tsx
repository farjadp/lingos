import { isContentKind } from "@lingos/core";
import Link from "next/link";
import { notFound } from "next/navigation";
import ContentForm from "@/components/admin/ContentForm";
import { KIND_FA } from "@/components/admin/labels";
import { requireAdmin } from "@/server/auth";
import { getContent, listTitles } from "@/server/content";

export default async function EditContent({ params, searchParams }: PageProps<"/admin/content/[kind]/[id]">) {
  const db = await requireAdmin();
  const { kind, id } = await params;
  if (!isContentKind(kind)) notFound();
  const row = id === "new" ? null : await getContent(db, id);
  if (id !== "new" && row?.kind !== kind) notFound();
  // The list the owner came from, with its search and page.
  const from = String((await searchParams).from ?? "");
  const back = `/admin/content/${kind}${from ? `?${new URLSearchParams(from)}` : ""}`;
  const titles = !row && kind === "word" ? (await listTitles(db, kind)).map((t) => t.toLowerCase()) : [];
  return (
    <>
      <Link href={back} className="small muted">بازگشت به {KIND_FA[kind].many}</Link>
      <h1 dir="auto">{row ? row.title : `${KIND_FA[kind].one} تازه`}</h1>
      <ContentForm
        key={`${id}:${row?.version ?? 0}`}
        kind={kind}
        titles={titles}
        back={back}
        id={row?.id}
        version={row?.version}
        status={row?.status ?? "draft"}
        initial={row?.data}
      />
    </>
  );
}
