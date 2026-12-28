import { isContentKind } from "@lingos/core";
import Link from "next/link";
import { notFound } from "next/navigation";
import ContentForm from "@/components/admin/ContentForm";
import { KIND_FA } from "@/components/admin/labels";
import { requireAdmin } from "@/server/auth";
import { getContent } from "@/server/content";

export default async function EditContent({ params }: PageProps<"/admin/content/[kind]/[id]">) {
  const db = await requireAdmin();
  const { kind, id } = await params;
  if (!isContentKind(kind)) notFound();
  const row = id === "new" ? null : await getContent(db, id);
  if (id !== "new" && row?.kind !== kind) notFound();
  return (
    <>
      <Link href={`/admin/content/${kind}`} className="small muted">{KIND_FA[kind].many}</Link>
      <h1 dir="auto">{row ? row.title : `${KIND_FA[kind].one} تازه`}</h1>
      <ContentForm
        key={`${id}:${row?.version ?? 0}`}
        kind={kind}
        id={row?.id}
        version={row?.version}
        status={row?.status ?? "draft"}
        initial={row?.data}
      />
    </>
  );
}
