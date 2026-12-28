import { fa } from "@lingos/core";
import Link from "next/link";

export default function Pager({ page, total, size, href }: { page: number; total: number; size: number; href: (page: number) => string }) {
  const pages = Math.ceil(total / size);
  if (pages < 2) return null;
  return (
    <nav className="row pager" aria-label="صفحه‌ها">
      {page > 1 && <Link className="btn ghost" href={href(page - 1)}>قبلی</Link>}
      <span className="small muted">صفحهٔ {fa(page)} از {fa(pages)}</span>
      {page < pages && <Link className="btn ghost" href={href(page + 1)}>بعدی</Link>}
    </nav>
  );
}
