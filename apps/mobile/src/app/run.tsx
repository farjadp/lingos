import { fa, isTooSoon, nowIso, practiceQueue, practiceRows, SCORES, uid, type AiReply, type Attempt, type Exercise } from "@lingos/core";
import { router, useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { View } from "react-native";
import { NOT_SAVED, useAi, useJob, useStore } from "@/lib/app";
import { finishAttempt, saveFirstAnswer, updateAttempt } from "@/lib/data";
import { Btn, Card, En, Extra, Field, H1, H2, Label, Mix, Notice, Pick, Problem, Quote, Row, Screen, T, Tag, useSettled } from "@/ui";

function Feedback({ ex, attempt }: { ex: Exercise; attempt: Attempt }) {
  const s = useStore();
  const ai = useAi();
  const { job, error, run } = useJob();
  const [r, setR] = useState<AiReply<"feedback"> | null>(null);
  const transfer = ex.kind === "transfer";
  return (
    <Card>
      <H2>یک نکته از هوش مصنوعی</H2>
      {r ? (
        <>
          <T><T bold>شنونده این را می‌فهمد:</T> {r.understood}</T>
          <T><T bold>این را عوض کن:</T> {r.change} {r.why}</T>
          <Quote><En>{r.example}</En></Quote>
          {transfer && r.suggestedScore != null && (
            <T muted small>پیشنهاد مدل: {fa(r.suggestedScore)} از ۲. امتیاز را خودت می‌دهی، چون مدل هم اشتباه می‌کند.</T>
          )}
        </>
      ) : (
        <>
          <T muted small style={{ marginBottom: 8 }}>با زدن دکمه، سؤال، هدف و همین پاسخ به سرویس هوش مصنوعی فرستاده می‌شود. اختیاری است.</T>
          <Btn kind="ghost" disabled={!!job} onPress={() => run("ai", async () => {
            const out = await ai("feedback", { question: ex.question, goal: ex.goal, answer: attempt.firstAnswer, transfer });
            await updateAttempt(s, attempt.id, { usedAi: true });
            setR(out);
          })}>{job ? "در حال خواندن پاسخ…" : "یک نکته بگو"}</Btn>
          <Problem>{error}</Problem>
        </>
      )}
    </Card>
  );
}

/** A new exercise starts clean: nothing typed for the last one stays. */
export default function Page() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return <Run key={id} id={id} />;
}

function Run({ id }: { id: string }) {
  const s = useStore();
  const ex = s.get("exercises", id ?? "");
  const [startedAt] = useState(nowIso);
  const [attemptId] = useState(uid);
  const [answer, setAnswer] = useState("");
  const [usedHint, setUsedHint] = useState(false);
  const [showSample, setShowSample] = useState(false);
  const [f, setF] = useState({ focus: "", rewrite: "", reason: "", phrase: "", errTitle: "", errWhy: "" });
  const [score, setScore] = useState<0 | 1 | 2 | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const { job, error, run } = useJob();
  const settled = useSettled(s.get("attempts", attemptId) ? "rewrite" : "answer");
  const set = (k: keyof typeof f) => (v: string) => setF((o) => ({ ...o, [k]: v }));

  if (!ex)
    return <Screen back><Card><T>این تمرین پیدا نشد.</T><Btn onPress={() => router.replace("/practice")}>بازگشت به تمرین‌ها</Btn></Card></Screen>;

  const attempt = s.get("attempts", attemptId);
  const transfer = ex.kind === "transfer";
  const context = s.get("situations", ex.situationId)?.context;

  const first = (text: string) => run("save", async () => {
    await saveFirstAnswer(s, {
      id: attemptId, exerciseId: ex.id, situationId: ex.situationId, kind: ex.kind, questionVersion: ex.version, questionText: ex.question,
      firstAnswer: text, usedHint, usedSample: false, startedAt, createdAt: nowIso(), ...(text ? {} : { transferScore: 0 as const }),
    });
    set("rewrite")(text);
    if (!text) setDone(`${SCORES[0].t}.`);
  }, NOT_SAVED);

  if (done !== null) {
    const rows = practiceRows({ situations: s.all("situations"), exercises: s.all("exercises"), attempts: s.all("attempts") });
    const next = practiceQueue(rows).find((r) => r.situation.id !== ex.situationId)?.next;
    return (
      <Screen back>
        <Card>
          <H1>ثبت شد</H1>
          <T style={{ marginBottom: 16 }}>{done}</T>
          <Row>
            {next
              ? <Btn onPress={() => router.setParams({ id: next.id })}>تمرین بعدی</Btn>
              : <Btn onPress={() => router.replace("/practice")}>همهٔ تمرین‌ها</Btn>}
            <Btn kind="ghost" onPress={() => router.navigate("/")}>بس است</Btn>
            <Btn kind="quiet" onPress={() => router.replace("/insights")}>دیدن تاریخچه</Btn>
          </Row>
        </Card>
      </Screen>
    );
  }

  const question = (
    <View>
      <Label>{transfer ? "آزمون موقعیت تازه" : "تمرین"}{context ? ` · ${context}` : ""}</Label>
      <En bold style={{ fontSize: 22, lineHeight: 32, marginVertical: 4 }}>{ex.question}</En>
      <T muted>{ex.goal}</T>
    </View>
  );

  if (!attempt)
    return (
      <Screen back footer={
        <>
          <Problem>{error}</Problem>
          <Btn wide disabled={!answer.trim() || !!job} onPress={() => first(answer.trim())}>ثبت پاسخ</Btn>
        </>
      }>
        {question}
        {isTooSoon(ex, s.all("attempts")) && (
          <Notice>تمرین اصلی را کمتر از یک روز پیش انجام داده‌ای. برای سنجش واقعی، فردا این آزمون را بده. اگر می‌خواهی، الان هم می‌توانی ادامه بدهی.</Notice>
        )}
        <Field label="پاسخ تو" en tall value={answer} onChangeText={setAnswer} placeholder="Write what you would say." />
        {usedHint && ex.hint && <Notice>{ex.hint}</Notice>}
        {usedHint && <T muted small>این پاسخ با راهنما ثبت می‌شود.</T>}
        <Row>
          {ex.hint && !usedHint && <Btn kind="quiet" onPress={() => setUsedHint(true)}>راهنما می‌خواهم</Btn>}
          {transfer && <Btn kind="quiet" disabled={!!job} onPress={() => first("")}>جوابی ندارم</Btn>}
        </Row>
      </Screen>
    );

  return (
    <Screen back footer={
      <>
        <Problem>{error}</Problem>
        {transfer && score === null && <T muted small center>اول به پاسخت امتیاز بده.</T>}
        <Btn wide disabled={!!job || (transfer && score === null)} onPress={settled(() => run("save", async () => {
          const note = await finishAttempt(s, attemptId, { ...f, score });
          setDone(`${transfer && score !== null ? `${SCORES[score].t}.` : "پاسخ اول و بازنویسی‌ات کنار هم در تاریخچه مانده‌اند."} ${note}`.trim());
        }, NOT_SAVED))}>ثبت و پایان</Btn>
      </>
    }>
      {question}
      <Card>
        <Row><Label>پاسخ اول تو</Label>{attempt.usedHint && <Tag tone="red">با راهنما</Tag>}</Row>
        <Quote><En>{attempt.firstAnswer}</En></Quote>
        {!transfer && ex.sample && (showSample ? (
          <>
            <Label>نمونه</Label>
            <Quote><En>{ex.sample}</En></Quote>
            {ex.targetPhrase && <T muted small>الگو: <Mix>{ex.targetPhrase}</Mix></T>}
            <Btn kind="quiet" onPress={() => set("phrase")(ex.sample!)}>این جمله را برای مرور انتخاب کن</Btn>
          </>
        ) : (
          <Btn kind="ghost" onPress={() => run("save", async () => {
            await updateAttempt(s, attemptId, { usedSample: true });
            setShowSample(true);
          }, NOT_SAVED)}>نمونه را نشان بده</Btn>
        ))}
      </Card>
      <Feedback ex={ex} attempt={attempt} />
      {transfer && (
        <Card>
          <H2>به پاسخت امتیاز بده</H2>
          <T muted small>معیار: بدون دیدن الگو، هم دلیل گفتی و هم یک پیشنهاد روشن دادی؟ بیان طبیعیِ متفاوت هم قبول است.</T>
          <Pick label={attempt.usedHint ? "چون راهنما گرفتی، بیشترین امتیاز ۱ است." : "امتیاز"} value={score} onChange={setScore}
            options={SCORES.map((x) => ({ v: x.v, t: `${fa(x.v)}: ${x.t}`, disabled: x.v === 2 && attempt.usedHint }))} />
          <Field label="چرا این امتیاز؟" value={f.reason} onChangeText={set("reason")} placeholder="مثلاً: دلیل گفتم ولی پیشنهاد مشخص ندادم." />
        </Card>
      )}
      <Card>
        <H2>یک نکته را بهتر کن</H2>
        <Field label="کدام یک نکته را تغییر می‌دهی؟" value={f.focus} onChangeText={set("focus")} placeholder="مثلاً: تاریخ جایگزین را هم اضافه می‌کنم." />
        <Field label="بازنویسی" en tall value={f.rewrite} onChangeText={set("rewrite")} note="پاسخ اول تو دست‌نخورده می‌ماند." />
      </Card>
      <Extra title="برای بعد نگه دار (اختیاری)">
        <Field label="عبارتی که می‌خواهی یادت بماند (اختیاری)" en value={f.phrase} onChangeText={set("phrase")} />
        <Field label="خطایی که تکرار می‌کنی (اختیاری)" value={f.errTitle} onChangeText={set("errTitle")} placeholder="مثلاً: حذف a/the" />
        {f.errTitle.trim() !== "" && <Field label="چرا اشتباه است؟" value={f.errWhy} onChangeText={set("errWhy")} />}
        {f.errTitle.trim() !== "" && f.rewrite.trim() === attempt.firstAnswer && <T muted small>برای ثبت خطا، اول بازنویسی را تغییر بده.</T>}
      </Extra>
    </Screen>
  );
}
