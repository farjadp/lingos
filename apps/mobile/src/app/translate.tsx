import { AUDIENCES, findIntent, type AiReply } from "@lingos/core";
import { useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { View } from "react-native";
import { NOT_SAVED, useAi, useApp, useContent, useJob } from "@/lib/app";
import { saveToDeck } from "@/lib/data";
import { Any, Btn, Card, En, Field, H1, H2, Items, Lead, Pick, Problem, Row, Screen, Speak, T, Tag } from "@/ui";

type Variant = AiReply<"translate">["alternatives"][number] & { tone?: string; note?: string };

function Save({ front, back, fa }: { front: string; back: string; fa?: string }) {
  const { store } = useApp();
  const { job, error, run } = useJob();
  const [msg, setMsg] = useState("");
  return (
    <View>
      <Row>
        <Speak text={back} />
        <Btn kind="quiet" disabled={!!job} onPress={() => run("save", async () => setMsg(await saveToDeck(store, "جمله‌ها", { front, back, fa, source: "word" })), NOT_SAVED)}>افزودن به مرور</Btn>
      </Row>
      {msg !== "" && <T small alert>{msg}</T>}
      <Problem>{error}</Problem>
    </View>
  );
}
const Variants = ({ list }: { list: Variant[] }) => (
  <Items>{list.map((v, i) => (
    <View key={i}>
      <Row><T bold>{v.audience}</T>{v.tone && <Tag>{v.tone}</Tag>}</Row>
      <En bold>{v.en}</En>
      <T>{v.fa}</T>
      <T muted small>{v.why} {v.note ?? ""}</T>
      <Save front={`${v.fa} (به ${v.audience})`} back={v.en} fa={v.why} />
    </View>
  ))}</Items>
);

export default function Translate() {
  const p = useLocalSearchParams<{ text?: string }>();
  const { intent } = useContent();
  const ai = useAi();
  const [text, setText] = useState(p.text ?? "");
  const [audience, setAudience] = useState("");
  const [r, setR] = useState<{ for: string; out: AiReply<"translate"> } | null>(null);
  const { job, error, run } = useJob();
  const local = findIntent(intent, text);
  const toEn = r?.out.direction === "fa-en";

  return (
    <Screen back footer={
      <>
        <Problem>{error}</Problem>
        <Btn wide disabled={!!job || !text.trim()} onPress={() => run("ai", async () => {
          const out = await ai("translate", { text, audience: audience || undefined });
          setR({ for: text.trim(), out });
        })}>{job ? "در حال ترجمه…" : "ترجمه با هوش مصنوعی"}</Btn>
      </>
    }>
      <View><H1>چطور بگویم؟</H1><Lead>یک منظور، برای هر آدم یک جمله. فارسی یا انگلیسی بنویس.</Lead></View>
      <Card>
        <Field voice={["fa", "en"]} label="متن" tall maxLength={1000} value={text} onChangeText={setText} placeholder="می‌خواهم پاستا بخورم" />
        <Pick label="به کی می‌گویی؟ (اختیاری)" value={audience} options={AUDIENCES.map((a) => ({ v: a, t: a }))} onChange={(v) => setAudience(v === audience ? "" : v)} />
        <T muted small>متن فقط با زدن دکمهٔ ترجمه فرستاده می‌شود. نام مشتری و اطلاعات محرمانه ننویس.</T>
      </Card>
      {r && (
        <Card>
          <Any muted small>{r.for}</Any>
          <Any bold style={{ fontSize: 20, lineHeight: 34 }}>{r.out.translation}</Any>
          {r.out.note && <T muted>{r.out.note}</T>}
          <Save key={r.out.translation} front={toEn ? r.for : r.out.translation} back={toEn ? r.out.translation : r.for} fa={r.out.note ?? undefined} />
          {r.out.alternatives.length > 0 && <><H2>برای آدم‌های دیگر</H2><Variants list={r.out.alternatives} /></>}
        </Card>
      )}
      {local && (
        <Card>
          <H2>{local.title}</H2>
          <T muted small>از محتوای آماده. چیزی فرستاده نشد.</T>
          <Variants list={local.variants} />
        </Card>
      )}
      {!local && !r && intent.length > 0 && (
        <Card><H2>نمونه‌های آماده</H2><Row>{intent.map((i) => <Btn key={i.id} kind="ghost" onPress={() => setText(i.title)}>{i.title}</Btn>)}</Row></Card>
      )}
    </Screen>
  );
}
