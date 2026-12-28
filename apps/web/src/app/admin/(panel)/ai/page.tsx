import { headers } from "next/headers";
import AiForm from "@/components/admin/AiForm";
import { getAiSettings } from "@/server/ai";
import { requireAdmin } from "@/server/auth";
import { canStoreKeys, keyStates } from "@/server/keys";

export default async function AiPage() {
  const db = await requireAdmin();
  const h = await headers();
  const safe = h.get("x-forwarded-proto") === "https" || /^(localhost|127\.0\.0\.1|\[::1\])(:|$)/.test(h.get("host") ?? "");
  return (
    <>
      <h1>هوش مصنوعی</h1>
      <p className="lead">یک کلید کافی است. کلید رمزنگاری می‌شود و بعد از ذخیره دیگر نشان داده نمی‌شود.</p>
      {!safe && (
        <p className="card">این صفحه با http و از روی شبکه باز شده است. برای وارد کردن کلید، همین صفحه را روی خود کامپیوتر سرور با نشانی localhost باز کن.</p>
      )}
      <AiForm initial={await getAiSettings(db)} initialKeys={await keyStates(db)} accessKey={canStoreKeys()} />
    </>
  );
}
