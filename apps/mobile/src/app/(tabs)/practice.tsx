import { fa } from "@lingos/core";
import { router } from "expo-router";
import { View } from "react-native";
import { useJob, useStore } from "@/lib/app";
import { removeSituation } from "@/lib/data";
import { ask } from "@/lib/device";
import { Btn, Card, En, H1, Items, Lead, Problem, Row, Screen, T, Tag } from "@/ui";

export default function Practice() {
  const s = useStore();
  const { error, run } = useJob();
  const situations = s.all("situations").sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const exercises = s.all("exercises");
  const attempts = s.all("attempts");

  const remove = (id: string) => run("del", async () => {
    const ex = exercises.filter((e) => e.situationId === id).length;
    const at = attempts.filter((a) => a.situationId === id).length;
    if (await ask("این موقعیت حذف شود؟", `${fa(ex)} تمرین و ${fa(at)} پاسخ ثبت‌شده هم حذف می‌شود. فایل‌های پشتیبان قبلی تغییر نمی‌کنند.`, "حذف"))
      await removeSituation(s, id);
  }, "حذف نشد. دوباره امتحان کن.");

  return (
    <Screen>
      <View>
        <H1>تمرین</H1>
        <Lead>اول خودت جواب بده. نمونه و راهنما تا وقتی نخواهی پنهان می‌مانند.</Lead>
        <Btn kind="ghost" onPress={() => router.push("/capture")}>ثبت یک موقعیت</Btn>
      </View>
      <Problem>{error}</Problem>
      {situations.length === 0 && <Card><T>هنوز موقعیتی نداری. اولین مورد را از جلسهٔ امروزت ثبت کن.</T></Card>}
      {situations.map((sit) => {
        const base = exercises.find((e) => e.situationId === sit.id && e.kind === "base");
        const tries = base ? attempts.filter((a) => a.exerciseId === base.id).length : 0;
        const tests = exercises.filter((e) => e.situationId === sit.id && e.kind === "transfer");
        return (
          <Card key={sit.id}>
            <Row between>
              <Row><Tag>{sit.context}</Tag>{sit.sourceType === "sample" && <Tag>مثال آماده</Tag>}</Row>
              <Btn kind="quiet" danger onPress={() => remove(sit.id)}>حذف</Btn>
            </Row>
            {base && <En bold style={{ fontSize: 20, lineHeight: 30, marginVertical: 8 }}>{base.question}</En>}
            <T muted>{sit.goal}</T>
            <Items>
              {[
                base && (
                  <Row between key="b">
                    <Row><T>تمرین اصلی</T>{tries > 0 && <Tag tone="ok">{fa(tries)} پاسخ</Tag>}</Row>
                    <Btn onPress={() => router.push(`/run?id=${base.id}`)}>{tries > 0 ? "دوباره تمرین کن" : "یک پاسخ تمرین کن"}</Btn>
                  </Row>
                ),
                ...tests.map((t) => {
                  const last = attempts.filter((a) => a.exerciseId === t.id).at(-1)?.transferScore;
                  return (
                    <Row between key={t.id}>
                      <Row><T>آزمون موقعیت تازه</T>{last !== undefined && <Tag tone={last === 2 ? "ok" : "red"}>امتیاز {fa(last)} از ۲</Tag>}</Row>
                      {tries > 0
                        ? <Btn kind="ghost" onPress={() => router.push(`/run?id=${t.id}`)}>شروع آزمون</Btn>
                        : <T muted small>بعد از تمرین اصلی باز می‌شود</T>}
                    </Row>
                  );
                }),
              ].filter(Boolean)}
            </Items>
          </Card>
        );
      })}
    </Screen>
  );
}
