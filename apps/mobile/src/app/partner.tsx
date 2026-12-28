import { ACCENT_FA, BLANK_PARTNER, completePartner, CORRECTION_FA, FORMALITY_FA, partnerSchema, type PartnerContent } from "@lingos/core";
import { router } from "expo-router";
import { useState } from "react";
import { useApp, useJob } from "@/lib/app";
import { Btn, Card, Check, Field, H1, Pick, Problem, Screen, T } from "@/ui";

const list = <K extends string>(o: Record<K, string>) => (Object.entries(o) as [K, string][]).map(([v, t]) => ({ v, t }));

export default function Partner() {
  const { store } = useApp();
  const { job, error, run } = useJob();
  const [p, setP] = useState<PartnerContent>(() => {
    const own = partnerSchema.safeParse(store.get("meta", "customPartner")?.value);
    return own.success ? own.data : BLANK_PARTNER;
  });
  const set = <K extends keyof PartnerContent>(k: K) => (v: PartnerContent[K]) => setP((o) => ({ ...o, [k]: v }));
  return (
    <Screen back footer={
      <>
        <Problem>{error}</Problem>
        <Btn wide disabled={!!job} onPress={() => run("save", async () => {
          const r = partnerSchema.safeParse(completePartner(p));
          if (!r.success) throw new Error("نام و نقش را بنویس.");
          await store.mutate((tx) => tx.put("meta", { key: "customPartner", value: r.data }));
          router.back();
        })}>ذخیره</Btn>
      </>
    }>
      <H1>هم‌صحبت خودت</H1>
      <T muted small>شخصیت ساختگی بساز. نام و مشخصات آدم واقعی یا مشتری را ننویس.</T>
      <Card>
        <Field label="نام" value={p.name} onChangeText={set("name")} />
        <Field label="نقش" value={p.role} onChangeText={set("role")} placeholder="مثلاً: مدیر خرید" />
        <Pick label="لهجه" value={p.accent} options={list(ACCENT_FA)} onChange={set("accent")} />
        <Pick label="لحن" value={p.formality} options={list(FORMALITY_FA)} onChange={set("formality")} />
        <Pick label="کی اصلاح کند؟" value={p.correction} options={list(CORRECTION_FA)} onChange={set("correction")} />
        <Check on={p.slang} onChange={set("slang")}><T>از اصطلاح خودمانی استفاده کند</T></Check>
        <Field label="علاقه‌ها (اختیاری)" value={p.interests ?? ""} onChangeText={set("interests")} />
        <Field label="چطور حرف بزند؟ (اختیاری)" tall value={p.instructions} onChangeText={set("instructions")} placeholder="مثلاً: سخت‌گیر باش و دربارهٔ قیمت چانه بزن." />
      </Card>
    </Screen>
  );
}
