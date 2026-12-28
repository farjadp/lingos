"use client";

import { useState } from "react";
import { restoreAction } from "@/app/admin/actions";

export default function RestoreButton({ id }: { id: number }) {
  const [state, setState] = useState<"" | "busy" | "done" | "failed">("");
  if (state === "done") return <span className="tag ok">برگشت</span>;
  return (
    <button className="btn quiet" disabled={state === "busy"} onClick={async () => {
      if (!confirm("نسخهٔ قبل از این تغییر برگردد؟")) return;
      setState("busy");
      setState(await restoreAction(id).then((r) => (r.ok ? "done" : "failed"), () => "failed" as const));
    }}>{state === "failed" ? "نشد. دوباره" : "برگرداندن"}</button>
  );
}
