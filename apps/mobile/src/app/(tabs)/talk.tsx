import { ACCENT_FA, CORRECTION_FA, CUSTOM_PARTNER_ID, dateLabel, FORMALITY_FA } from "@lingos/core";
import { router } from "expo-router";
import { View } from "react-native";
import { useApp, useJob, usePartners, useStore } from "@/lib/app";
import { removeChat } from "@/lib/data";
import { ask } from "@/lib/device";
import { Any, Btn, Card, H1, H2, Items, Lead, Notice, Problem, Row, Screen, T, Tag } from "@/ui";

export default function Talk() {
  const s = useStore();
  const { connection } = useApp();
  const partners = usePartners();
  const { error, run } = useJob();
  const chats = s.all("chats").sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)).slice(0, 20);
  return (
    <Screen>
      <View><H1>با کی حرف می‌زنی؟</H1><Lead>همه شخصیت ساختگی‌اند و جواب‌ها را هوش مصنوعی می‌سازد. گفت‌وگو روی همین گوشی ذخیره می‌شود.</Lead></View>
      {!connection && (
        <>
          <Notice>برای گفت‌وگو باید به سرور خودت وصل شوی. مرور، تمرین و واژه‌نامه بدون سرور هم کار می‌کنند.</Notice>
          <Btn kind="ghost" onPress={() => router.push("/settings")}>وارد کردن نشانی سرور</Btn>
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
        </Card>
      )}
      {partners.map((p) => (
        <Card key={p.id}>
          <Any bold style={{ fontSize: 20, lineHeight: 32, textAlign: "right" }}>{p.name}</Any>
          <T muted small>{p.role}{p.city ? `، ${p.city}` : ""}</T>
          <T>{p.about}</T>
          <Row style={{ marginVertical: 8 }}><Tag>{ACCENT_FA[p.accent]}</Tag><Tag>{FORMALITY_FA[p.formality]}</Tag><T muted small>اصلاح: {CORRECTION_FA[p.correction]}</T></Row>
          <Row>
            <Btn kind="ghost" onPress={() => router.push(`/chat?partner=${p.id}`)}>شروع گفت‌وگو</Btn>
            {p.id === CUSTOM_PARTNER_ID && <Btn kind="quiet" onPress={() => router.push("/partner")}>ویرایش</Btn>}
          </Row>
        </Card>
      ))}
      {!partners.some((p) => p.id === CUSTOM_PARTNER_ID) && (
        <Card>
          <H2>هم‌صحبت خودت</H2>
          <T style={{ marginBottom: 8 }}>نام، نقش، لهجه و لحن را خودت انتخاب کن.</T>
          <Btn kind="ghost" onPress={() => router.push("/partner")}>ساختن هم‌صحبت</Btn>
        </Card>
      )}
    </Screen>
  );
}
