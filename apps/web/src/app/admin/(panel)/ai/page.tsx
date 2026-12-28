import AiForm from "@/components/admin/AiForm";
import { getAiSettings, hasKey } from "@/server/ai";
import { requireAdmin } from "@/server/auth";

export default async function AiPage() {
  const db = await requireAdmin();
  return (
    <>
      <h1>هوش مصنوعی</h1>
      <p className="lead">کلیدها فقط در تنظیمات سرور هستند. اینجا نه دیده می‌شوند و نه ذخیره.</p>
      <AiForm
        initial={await getAiSettings(db)}
        keys={{ openai: hasKey("openai"), gemini: hasKey("gemini") }}
        accessKey={(process.env.LINGOS_ACCESS_KEY ?? "").length >= 16}
      />
    </>
  );
}
