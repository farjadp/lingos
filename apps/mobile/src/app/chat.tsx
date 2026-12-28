import { uid, type AiReply, type Published } from "@lingos/core";
import { router, useLocalSearchParams } from "expo-router";
import { useRef, useState } from "react";
import { Platform, View, type ScrollViewInstance } from "react-native";
import { NOT_SAVED, useAi, useApp, useJob, usePartners, useStore } from "@/lib/app";
import { saveToDeck, saveTurn } from "@/lib/data";
import { Any, Btn, C, Card, En, Field, H2, Items, Label, LightCard, Problem, Quote, Row, Screen, Speak, T } from "@/ui";

function Conversation({ partner, openId }: { partner: Published<"partner">; openId?: string }) {
  const s = useStore();
  const { connection } = useApp();
  const ai = useAi();
  const [chatId] = useState(() => openId ?? uid());
  const [text, setText] = useState("");
  const [msg, setMsg] = useState("");
  const [coach, setCoach] = useState<AiReply<"coach"> | null>(null);
  const { job, error, run } = useJob();
  const scroll = useRef<ScrollViewInstance>(null);

  const saved = s.all("messages").filter((m) => m.chatId === chatId).sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  const messages = saved.length ? saved : [{ id: "opener", role: "partner" as const, text: partner.opener, correction: undefined }];
  const history = messages.map((m) => ({ role: m.role, text: m.text }));

  // The turn is saved only when it is complete. On failure the text stays in the box.
  const send = () => run("send", async () => {
    const message = text.trim();
    const r = await ai("chat", { partner, message, history: history.slice(-30) });
    await saveTurn(s, { chatId, partner, message, correction: r.correction ?? undefined, reply: r.reply });
    setText("");
    setTimeout(() => scroll.current?.scrollToEnd({ animated: true }), 100);
  });
  const keep = (back: string, front: string) => run("keep", async () =>
    setMsg(await saveToDeck(s, "گفت‌وگوها", { front, back, source: "chat", sourceId: chatId })), NOT_SAVED);

  return (
    <Screen dark back scrollRef={scroll}
      title={<View><Any bold style={{ textAlign: "right" }}>{partner.name}</Any><T muted style={{ fontSize: 13, lineHeight: 20 }}>{partner.role}. شخصیت ساختگی، جواب از هوش مصنوعی.</T></View>}
      footer={
        <>
          <Problem>{error}</Problem>
          {!connection && <Btn kind="ghost" onPress={() => router.push("/settings")}>وارد کردن نشانی سرور</Btn>}
          <View style={{ marginBottom: -8 }}>
            <Field label="جواب تو" en multiline maxLength={2000} value={text} onChangeText={setText} placeholder="Write, or use the microphone on your keyboard." />
          </View>
          <Row>
            <View style={{ flexGrow: 1 }}><Btn disabled={!text.trim() || !!job} onPress={send}>{job === "send" ? "در حال نوشتن…" : "ارسال"}</Btn></View>
            {saved.some((m) => m.role === "user") && (
              <Btn kind="quiet" disabled={!!job} onPress={() => run("coach", async () => {
                setCoach(await ai("coach", { partnerRole: partner.role, history: history.slice(-40) }));
                setTimeout(() => scroll.current?.scrollToEnd({ animated: true }), 100);
              })}>{job === "coach" ? "در حال خواندن…" : "نکتهٔ مربی"}</Btn>
            )}
          </Row>
        </>
      }>
      {messages.map((m) => m.role === "partner" ? (
        <Card key={m.id} style={{ alignSelf: "flex-start", maxWidth: "88%" }}>
          <En>{m.text}</En>
          <Row><Speak text={m.text} accent={partner.accent} /><Btn kind="quiet" onPress={() => keep(m.text, `${partner.role} این را چطور گفت؟`)}>ذخیره برای مرور</Btn></Row>
        </Card>
      ) : (
        <View key={m.id} style={{ alignSelf: "flex-end", maxWidth: "88%" }}>
          <View style={{ backgroundColor: C.paper, borderRadius: 16, padding: 16 }}><En style={{ color: C.ink }}>{m.text}</En></View>
          {m.correction && <T small style={{ color: C.warm, marginTop: 4 }}>{m.correction}</T>}
        </View>
      ))}
      {msg !== "" && <T small alert>{msg}</T>}
      <T muted small>
        پیام فقط با زدن ارسال فرستاده می‌شود.{Platform.OS === "web" ? "" : " میکروفن کیبورد، صدا را با سرویس خود گوشی به متن تبدیل می‌کند."}
      </T>
      {coach && (
        <LightCard>
          <H2>نکتهٔ مربی</H2>
          <T>{coach.idea}</T>
          {coach.rewrite && (
            <>
              <Label>تو گفتی</Label><Quote><En>{coach.rewrite.original}</En></Quote>
              <Label>طبیعی‌تر</Label><Quote><En>{coach.rewrite.better}</En></Quote>
              <T>{coach.rewrite.why}</T>
            </>
          )}
          <Items>{coach.phrases.map((p) => (
            <View key={p.en}><En bold>{p.en}</En><T>{p.fa}</T><Row><Btn kind="quiet" onPress={() => keep(p.en, p.fa)}>ذخیره برای مرور</Btn></Row></View>
          ))}</Items>
        </LightCard>
      )}
    </Screen>
  );
}

export default function Chat() {
  const p = useLocalSearchParams<{ partner?: string; chat?: string }>();
  const { store } = useApp();
  const partners = usePartners();
  const id = p.partner ?? store.get("chats", p.chat ?? "")?.partnerId;
  const partner = partners.find((x) => x.id === id);
  if (!partner)
    return <Screen back><Card><T>این هم‌صحبت دیگر در دسترس نیست.</T><Btn onPress={() => router.replace("/talk")}>انتخاب یکی دیگر</Btn></Card></Screen>;
  return <Conversation partner={partner} openId={p.chat} />;
}
