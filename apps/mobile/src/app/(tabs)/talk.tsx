import { ACCENT_FA, CORRECTION_FA, CUSTOM_PARTNER_ID, dateLabel, fa, FORMALITY_FA, matches, ROWS } from "@lingos/core";
import { router } from "expo-router";
import { useState } from "react";
import { View } from "react-native";
import { useApp, useJob, usePartners, useStore } from "@/lib/app";
import { removeChat } from "@/lib/data";
import { ask } from "@/lib/device";
import { Any, Btn, Card, Field, Fold, H1, H2, Items, Lead, Notice, Problem, Row, Rows, Screen, T } from "@/ui";

export default function Talk() {
  const s = useStore();
  const { connection, myAi } = useApp();
  const partners = usePartners();
  const { error, run } = useJob();
  const [open, setOpen] = useState("");
  const [q, setQ] = useState("");
  const [last, setLast] = useState(3);
  const [rows, setRows] = useState(ROWS);
  const every = s.all("chats").sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  const chats = every.slice(0, last);
  // The learner's own partner is first.
  const list = [...partners].sort((a, b) => Number(b.id === CUSTOM_PARTNER_ID) - Number(a.id === CUSTOM_PARTNER_ID))
    .filter((p) => matches(q, p.name, p.role, p.city, p.about, ACCENT_FA[p.accent]));
  return (
    <Screen>
      <View><H1>با کی حرف می‌زنی؟</H1><Lead>همه شخصیت ساختگی‌اند و جواب‌ها را هوش مصنوعی می‌سازد. گفت‌وگو روی همین گوشی ذخیره می‌شود.</Lead></View>
      {!connection && !myAi && (
        <>
          <Notice>برای گفت‌وگو کلید هوش مصنوعی خودت لازم است. مرور، تمرین و واژه‌نامه بدون آن هم کار می‌کنند.</Notice>
          <Btn kind="ghost" onPress={() => router.push("/settings")}>وارد کردن کلید</Btn>
        </>
      )}
      <Problem>{error}</Problem>
      {chats.length > 0 && (
        <Card>
          <H2>ادامه بده</H2>
          <Items>{chats.map((c) => (
            <Row between key={c.id}>
              <View style={{ flexShrink: 1 }}><Any bold style={{ textAlign: "right" }}>{c.partnerName}</Any><T muted small>{dateLabel(c.updatedAt)}</T></View>
              <Row>
                <Btn kind="ghost" onPress={() => router.push(`/chat?chat=${c.id}`)}>باز کردن</Btn>
                <Btn kind="quiet" danger onPress={() => run("del", async () => {
                  if (await ask("این گفت‌وگو حذف شود؟", "پیام‌هایش هم از این گوشی پاک می‌شود.", "حذف")) await removeChat(s, c.id);
                }, "حذف نشد. دوباره امتحان کن.")}>حذف</Btn>
              </Row>
            </Row>
          ))}</Items>
          {every.length > last && <Btn kind="quiet" onPress={() => setLast(last + ROWS)}>گفت‌وگوهای قبلی ({fa(every.length - last)})</Btn>}
        </Card>
      )}
      {partners.length > 15 && <Field label="جست‌وجو: نام، نقش یا لهجه" value={q} onChangeText={(v) => { setQ(v); setRows(ROWS); }} autoCapitalize="none" autoCorrect={false} />}
      {q.trim() !== "" && list.length === 0 && <Card><T muted>کسی با این مشخصات نیست.</T></Card>}
      <Rows total={list.length} shown={rows} onMore={() => setRows(rows + ROWS)}>
        {list.slice(0, rows).map((p) => (
          <Fold key={p.id} title={p.name} note={`${p.role}${p.city ? `، ${p.city}` : ""}`} tag={ACCENT_FA[p.accent]} open={open === p.id} onToggle={() => setOpen(open === p.id ? "" : p.id)}>
            <T>{p.about}</T>
            <T muted small>لحن {FORMALITY_FA[p.formality]} · اصلاح: {CORRECTION_FA[p.correction]}</T>
            <Row>
              <Btn onPress={() => router.push(`/chat?partner=${p.id}`)}>شروع گفت‌وگو</Btn>
              {p.id === CUSTOM_PARTNER_ID && <Btn kind="quiet" onPress={() => router.push("/partner")}>ویرایش</Btn>}
            </Row>
          </Fold>
        ))}
      </Rows>
      {!partners.some((p) => p.id === CUSTOM_PARTNER_ID) && <Btn kind="ghost" onPress={() => router.push("/partner")}>ساختن هم‌صحبت</Btn>}
    </Screen>
  );
}
