import ImportForm from "@/components/admin/ImportForm";
import { requireAdmin } from "@/server/auth";

export default async function TransferPage() {
  await requireAdmin();
  return (
    <>
      <h1>ورود و خروج داده</h1>
      <p className="lead">فقط محتوای ادمین. پشتیبان تمرین‌ها در تنظیمات خود برنامه است.</p>
      <div className="card">
        <h2>خروجی</h2>
        <p>همهٔ محتوا، همراه پیش‌نویس‌ها، در یک فایل JSON. کلید و تنظیمات سرور در آن نیست.</p>
        <a className="btn ghost" href="/admin/export" download>گرفتن فایل</a>
      </div>
      <ImportForm />
    </>
  );
}
