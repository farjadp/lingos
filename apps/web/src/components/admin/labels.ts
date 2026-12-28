import type { ContentKind } from "@lingos/core";

export const KIND_FA: Record<ContentKind, { many: string; one: string; about: string }> = {
  situation: { many: "موقعیت‌ها", one: "موقعیت", about: "یک لحظهٔ واقعی، تمرین اصلی و سؤال تازه برای سنجش انتقال." },
  deck: { many: "بسته‌های کارت", one: "بسته", about: "کارت‌های آمادهٔ مرور. از فایل CSV هم می‌شود اضافه کرد." },
  word: { many: "واژه‌نامه", one: "واژه", about: "معنی، تلفظ، مثال و فرق با کلمه‌های نزدیک." },
  intent: { many: "یک حرف، چند مخاطب", one: "منظور", about: "یک منظور ثابت و جملهٔ مناسب برای هر مخاطب." },
  partner: { many: "هم‌صحبت‌ها", one: "هم‌صحبت", about: "شخصیت، لهجه، لحن و زمان اصلاح." },
};

export const ACTION_FA: Record<string, string> = {
  create: "ساخته شد",
  update: "ویرایش شد",
  publish: "منتشر شد",
  unpublish: "پیش‌نویس شد",
  delete: "حذف شد",
  restore: "برگردانده شد",
  import: "وارد شد",
  settings: "تغییر کرد",
};
