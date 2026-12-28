import type { AiReply } from "@lingos/core";
import { useState } from "react";
import { Image, View } from "react-native";
import { NOT_SAVED, useAi, useApp, useJob } from "@/lib/app";
import { saveToDeck } from "@/lib/data";
import { pickPhoto } from "@/lib/device";
import { Btn, Card, Check, En, H1, Items, Lead, Notice, Pick, Problem, Quote, Row, Screen, Speak, T } from "@/ui";

export default function Photo() {
  const { store } = useApp();
  const ai = useAi();
  const [image, setImage] = useState("");
  const [mode, setMode] = useState<"object" | "text">("object");
  const [r, setR] = useState<AiReply<"photo"> | null>(null);
  const [picked, setPicked] = useState<number[]>([]);
  const [msg, setMsg] = useState("");
  const { job, error, setError, run } = useJob();

  const reset = () => { setImage(""); setR(null); setPicked([]); setError(""); };
  const choose = (from: "camera" | "library") => run("pick", async () => {
    setMsg("");
    const uri = await pickPhoto(from);
    if (uri) setImage(uri);
  });

  return (
    <Screen back footer={image && !r ? (
      <>
        <Problem>{error}</Problem>
        <Btn wide disabled={!!job} onPress={() => run("ai", async () => setR(await ai("photo", { image, mode })))}>{job === "ai" ? "در حال خواندن عکس…" : "ارسال عکس"}</Btn>
        <Btn kind="quiet" disabled={!!job} onPress={reset}>عکس دیگر</Btn>
      </>
    ) : r ? (
      <>
        <Problem>{error}</Problem>
        {r.words.length > 0 && <Btn wide disabled={!!job || !picked.length} onPress={() => run("save", async () => {
          await saveToDeck(store, "از عکس‌ها", ...r.words.filter((_, i) => picked.includes(i)).map((w) => (
            { front: w.fa, back: w.en, example: w.example ?? undefined, source: "photo" as const })));
          reset();
          setMsg("کلمه‌های انتخابی به دستهٔ «از عکس‌ها» رفت.");
        }, NOT_SAVED)}>افزودن انتخاب‌ها به مرور</Btn>}
        <Btn kind="quiet" onPress={reset}>فعلاً نه</Btn>
      </>
    ) : undefined}>
      <View><H1>اسم این چیست؟</H1><Lead>از یک وسیله، منو یا تابلو عکس بگیر و کلمه‌هایش را یاد بگیر.</Lead></View>
      {msg !== "" && <Notice ok>{msg}</Notice>}
      {!image && (
        <Card>
          <Row>
            <Btn disabled={!!job} onPress={() => choose("camera")}>گرفتن عکس</Btn>
            <Btn kind="ghost" disabled={!!job} onPress={() => choose("library")}>انتخاب از گالری</Btn>
          </Row>
          <T muted small style={{ marginTop: 8 }}>LingOS عکس را ذخیره نمی‌کند و تا دکمهٔ ارسال را نزنی، از گوشی‌ات بیرون نمی‌رود.</T>
          <Problem>{error}</Problem>
        </Card>
      )}
      {image !== "" && <Image source={{ uri: image }} accessibilityLabel="عکس انتخابی تو" resizeMode="contain" style={{ width: "100%", height: r ? 180 : 300, borderRadius: 16 }} />}
      {image !== "" && !r && (
        <Card>
          <Pick label="دنبال چه هستی؟" value={mode} onChange={setMode} options={[{ v: "object", t: "اسم وسیله‌ها" }, { v: "text", t: "متن داخل عکس" }]} />
          <T muted small>با ارسال، عکس به سرویس هوش مصنوعی می‌رود. عکس آدم‌ها، مدارک و اسناد کاری نفرست.</T>
        </Card>
      )}
      {r && (
        <Card>
          <T>{r.summaryFa}</T>
          {r.textEn && <Quote><En>{r.textEn}</En></Quote>}
          {r.words.length === 0 ? <T muted>کلمهٔ روشنی پیدا نشد.</T> : (
            <Items>{r.words.map((w, i) => (
              <View key={i}>
                <Row between>
                  <Check on={picked.includes(i)} onChange={(on) => setPicked((p) => (on ? [...p, i] : p.filter((x) => x !== i)))}>
                    <En bold>{w.en}</En><T muted small>{w.fa}</T>
                  </Check>
                  <Speak text={w.en} />
                </Row>
                {w.example && <En muted small>{w.example}</En>}
              </View>
            ))}</Items>
          )}
        </Card>
      )}
    </Screen>
  );
}
