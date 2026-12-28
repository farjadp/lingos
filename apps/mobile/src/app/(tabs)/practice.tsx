import { fa, matches, PRACTICE_STATE_FA, PRACTICE_STATES, practiceQueue, practiceRows, ROWS, type PracticeRow, type PracticeState } from "@lingos/core";
import { router } from "expo-router";
import { useState } from "react";
import { useJob, useStore } from "@/lib/app";
import { removeSituation } from "@/lib/data";
import { ask } from "@/lib/device";
import { Btn, Card, Chips, En, Field, Fold, H1, H2, Label, Problem, Row, Rows, Screen, T } from "@/ui";

const TONE: Partial<Record<PracticeState, "ok" | "red">> = { draft: "red", test: "red", done: "ok" };

export default function Practice() {
  const s = useStore();
  const { error, run } = useJob();
  const [skip, setSkip] = useState(0);
  const [q, setQ] = useState("");
  const [state, setState] = useState<"all" | PracticeState>("all");
  const [context, setContext] = useState("");
  const [shown, setShown] = useState(ROWS);
  const [open, setOpen] = useState("");
  const rows = practiceRows({ situations: s.all("situations"), exercises: s.all("exercises"), attempts: s.all("attempts") });
  const contexts = [...new Set(rows.map((r) => r.situation.context))].sort((a, b) => a.localeCompare(b, "fa"));
  const where = contexts.includes(context) ? context : "";
  const queue = practiceQueue(rows, where);
  const pick = queue[skip % (queue.length || 1)];
  const inContext = rows.filter((r) => !where || r.situation.context === where);
  const list = inContext.filter((r) => (state === "all" || r.state === state)
    && matches(q, r.base?.question, r.situation.goal, r.situation.text, ...r.tests.map((t) => t.question)));
  const start = (id: string) => router.push(`/run?id=${id}`);

  const remove = (r: PracticeRow) => run("del", async () => {
    const id = r.situation.id;
    const ex = r.tests.length + (r.base ? 1 : 0);
    const at = s.all("attempts").filter((a) => a.situationId === id).length;
    if (await ask("این موقعیت حذف شود؟", `${fa(ex)} تمرین و ${fa(at)} پاسخ ثبت‌شده هم حذف می‌شود. فایل‌های پشتیبان قبلی تغییر نمی‌کنند.`, "حذف"))
      await removeSituation(s, id);
  }, "حذف نشد. دوباره امتحان کن.");

  return (
    <Screen>
      <Row between><H1>تمرین</H1><Btn kind="ghost" onPress={() => router.push("/capture")}>ثبت یک موقعیت</Btn></Row>
      <Problem>{error}</Problem>
      <Card>
        {pick ? (
          <>
            <Label>{pick.state === "test" ? "آزمون موقعیت تازه" : "تمرین بعدی"} · {pick.situation.context}</Label>
            <En bold style={{ fontSize: 22, lineHeight: 32, marginVertical: 8 }}>{pick.next.question}</En>
            <T muted>{pick.next.goal}</T>
            <Row style={{ marginTop: 16 }}>
              <Btn onPress={() => start(pick.next.id)}>شروع</Btn>
              {queue.length > 1 && <Btn kind="quiet" onPress={() => setSkip(skip + 1)}>یکی دیگر</Btn>}
            </Row>
          </>
        ) : <T>{rows.length === 0 ? "هنوز موقعیتی نداری. اولین مورد را از جلسهٔ امروزت ثبت کن."
          : where ? `در «${where}» تمرین تازه‌ای نمانده.` : "همهٔ تمرین‌های آماده را جواب داده‌ای. یک لحظه از کار خودت ثبت کن."}</T>}
      </Card>
      {rows.length > 0 && <H2>همهٔ موقعیت‌ها</H2>}
      {rows.length > 5 && <Field label="جست‌وجو در موقعیت‌ها" value={q} onChangeText={(v) => { setQ(v); setShown(ROWS); }} autoCapitalize="none" autoCorrect={false} />}
      <Chips label="وضعیت" value={state} onChange={(v) => { setState(v); setShown(ROWS); }}
        options={[{ v: "all" as const, t: "همه", n: inContext.length }, ...PRACTICE_STATES.map((v) => ({ v, t: PRACTICE_STATE_FA[v], n: inContext.filter((r) => r.state === v).length }))]} />
      {contexts.length > 1 && <Chips label="کجا" value={where} onChange={(v) => { setContext(v); setSkip(0); setShown(ROWS); }}
        options={[{ v: "", t: "همه جا" }, ...contexts.map((c) => ({ v: c, t: c }))]} />}
      {rows.length > 0 && list.length === 0 && <Card><T muted>چیزی پیدا نشد.</T></Card>}
      <Rows total={list.length} shown={shown} onMore={() => setShown(shown + ROWS)}>
        {list.slice(0, shown).map((r) => (
          <Fold key={r.situation.id} title={r.base?.question ?? r.situation.text} note={`${r.situation.context}${r.situation.sourceType === "manual" ? " · از کار خودت" : ""}`}
            tag={r.state === "done" && r.lastScore !== undefined ? `${fa(r.lastScore)} از ۲` : PRACTICE_STATE_FA[r.state]}
            tone={r.state === "done" && (r.lastScore ?? 2) < 2 ? undefined : TONE[r.state]}
            open={open === r.situation.id} onToggle={() => setOpen(open === r.situation.id ? "" : r.situation.id)}>
            {r.base && <En bold>{r.base.question}</En>}
            <T muted>{r.situation.goal || r.situation.text}</T>
            {r.state === "wait" && <T muted small>آزمون موقعیت تازه از فردا معنی دارد. امروز جواب هنوز در ذهنت است.</T>}
            <Row>
              {r.state === "draft" && <Btn onPress={() => router.push(`/capture?id=${r.situation.id}`)}>کاملش کن</Btn>}
              {r.state === "new" && <Btn onPress={() => start(r.base!.id)}>یک پاسخ تمرین کن</Btn>}
              {(r.state === "test" || r.state === "wait") && <Btn kind={r.state === "wait" ? "ghost" : "main"} onPress={() => start(r.next!.id)}>شروع آزمون</Btn>}
              {r.tries > 0 && r.base && <Btn kind="ghost" onPress={() => start(r.base!.id)}>تمرین اصلی، دوباره</Btn>}
              {r.state === "done" && r.tests.map((t) => <Btn key={t.id} kind="ghost" onPress={() => start(t.id)}>آزمون، دوباره</Btn>)}
              <Btn kind="quiet" danger onPress={() => remove(r)}>حذف</Btn>
            </Row>
          </Fold>
        ))}
      </Rows>
    </Screen>
  );
}
