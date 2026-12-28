import { AI_SERVICE, countRows, dateLabel, fa, NEW_PER_DAY_OPTIONS, parseBackup, serverAddress } from "@lingos/core";
import { useState } from "react";
import { View } from "react-native";
import { useApp, useJob, useStore } from "@/lib/app";
import { exportAll, getPerDay, restoreAll, setPerDay, showHiddenAgain, wipeAll } from "@/lib/data";
import { ask, openTextFile, shareFile } from "@/lib/device";
import { Btn, Card, Field, H1, H2, Lead, Mix, Notice, Pick, Problem, Row, Screen, T } from "@/ui";

function Server() {
  const { connection, connect, agree } = useApp();
  const [address, setAddress] = useState(connection?.address ?? "");
  const [key, setKey] = useState("");
  const [msg, setMsg] = useState("");
  const { job, error, run } = useJob();
  return (
    <Card>
      <H2>سرور تو</H2>
      <T muted small style={{ marginBottom: 8 }}>محتوای تازه، ترجمه، گفت‌وگو و عکس از سروری می‌آید که خودت اجرا کرده‌ای. نشانی و کلید در فایل پشتیبان نمی‌روند.</T>
      <Field voice={[]} label="نشانی سرور" en autoCapitalize="none" autoComplete="off" keyboardType="url" value={address} onChangeText={setAddress} placeholder="192.168.1.10:3000" />
      <Field label="کلید دسترسی" en secureTextEntry autoCapitalize="none" autoComplete="off" value={key} onChangeText={setKey}
        note={connection?.key ? "یک کلید ذخیره است. فقط برای عوض کردنش بنویس." : "برای هوش مصنوعی لازم است. برای گرفتن محتوا نه."} />
      <Row>
        <Btn disabled={!address.trim() || !!job} onPress={() => run("save", async () => {
          setMsg("");
          const clean = serverAddress(address);
          if (!clean) throw new Error("این نشانی درست نیست. بیرون از شبکهٔ خانه فقط https قبول است.");
          // A saved key belongs to the server it was entered for. It is never sent to a new address.
          const old = connection?.address === clean ? connection.key : "";
          const ok = await connect({ address: clean, key: key.trim() || old });
          setAddress(clean);
          setKey("");
          setMsg(ok ? "وصل شد و محتوای تازه آمد." : "ذخیره شد، ولی سرور جواب نداد. ببین سرور روشن است و گوشی روی همان وای‌فای است.");
        })}>{job ? "در حال وصل شدن…" : "ذخیره و وصل شدن"}</Btn>
        {connection && <Btn kind="quiet" danger disabled={!!job} onPress={() => run("off", async () => {
          await connect(null);
          setAddress("");
          setMsg("نشانی و کلید از این گوشی پاک شد.");
        })}>قطع کردن</Btn>}
      </Row>
      {!!connection?.agreed?.length && (
        <View style={{ marginTop: 8 }}>
          <T muted small>اجازه داده‌ای متن، عکس یا صدای هر درخواست به <Mix>{connection.agreed.map((s) => AI_SERVICE[s]).join("، ")}</Mix> برود.</T>
          <Row><Btn kind="quiet" disabled={!!job} onPress={() => run("agree", async () => {
            await agree([]);
            setMsg("اجازه پس گرفته شد. دفعهٔ بعد دوباره می‌پرسیم.");
          })}>پس گرفتن اجازه</Btn></Row>
        </View>
      )}
      {msg !== "" && <T small alert>{msg}</T>}
      <Problem>{error}</Problem>
    </Card>
  );
}

export default function Settings() {
  const s = useStore();
  const { job, error, run } = useJob();
  const [msg, setMsg] = useState("");
  const n = (t: "cards" | "reviews" | "situations" | "attempts" | "errors" | "chats") => fa(s.all(t).length);
  const last = s.get("meta", "lastExport")?.value as string | undefined;
  const hidden = (s.get("meta", "hidden")?.value as string[] | undefined)?.length ?? 0;
  const all = `${n("cards")} کارت، ${n("reviews")} مرور، ${n("situations")} موقعیت و ${n("attempts")} پاسخ`;
  return (
    <Screen back footer={(msg || error) ? (
      <>
        {msg !== "" && <Notice ok>{msg}</Notice>}
        <Problem>{error}</Problem>
      </>
    ) : undefined}>
      <View><H1>تنظیمات و داده</H1><Lead>کارت‌ها، جواب‌ها و گفت‌وگوهایت فقط روی همین گوشی‌اند. متن، عکس یا صدا فقط وقتی برای هوش مصنوعی می‌رود که خودت دکمه‌اش را بزنی.</Lead></View>
      <Card>
        <H2>اندازهٔ هر روز</H2>
        <Pick label="چند واژه و کارت تازه در روز؟" value={getPerDay(s)} options={NEW_PER_DAY_OPTIONS.map((v) => ({ v, t: fa(v) }))}
          onChange={(v) => run("day", async () => { await setPerDay(s, v); }, "ذخیره نشد. دوباره امتحان کن.")} />
        <T muted small>کارت‌های قبلی همیشه سر وقت می‌آیند. عدد بزرگ یعنی مرور بیشتر در هفته‌های بعد.</T>
      </Card>
      <Server />
      <Card>
        <H2>پشتیبان</H2>
        <T muted>{all}، {n("errors")} خطا و {n("chats")} گفت‌وگو</T>
        <T muted small>آخرین پشتیبان: {last ? dateLabel(last) : "هنوز نگرفته‌ای"}</T>
        <T muted small style={{ marginBottom: 8 }}>همین فایل در نسخهٔ وب <Mix>LingOS</Mix> هم باز می‌شود. رمز ندارد، پس جای امنی نگهش دار.</T>
        <Row>
          <Btn disabled={!!job} onPress={() => run("export", async () => {
            const dump = exportAll(s);
            await shareFile(`lingos-backup-${dump.exportedAt.slice(0, 10)}.json`, JSON.stringify(dump, null, 2));
            await s.mutate((tx) => tx.put("meta", { key: "lastExport", value: dump.exportedAt }));
            setMsg("فایل پشتیبان ساخته شد. مطمئن شو جایی بیرون از این گوشی ذخیره شده است.");
          }, "فایل پشتیبان ساخته نشد. دوباره امتحان کن.")}>گرفتن فایل پشتیبان</Btn>
          <Btn kind="ghost" disabled={!!job} onPress={() => run("import", async () => {
            const text = await openTextFile();
            if (text === null) return;
            const dump = parseBackup(text);
            const c = countRows(dump);
            if (!(await ask("همهٔ دادهٔ فعلی جایگزین شود؟",
              `این فایل ${fa(c.cards)} کارت، ${fa(c.reviews)} مرور، ${fa(c.situations)} موقعیت و ${fa(c.attempts)} پاسخ دارد. دادهٔ فعلی این گوشی پاک می‌شود.`, "جایگزین کن"))) return;
            await restoreAll(s, dump);
            setMsg("بازیابی انجام شد.");
          })}>بازیابی از فایل</Btn>
        </Row>
      </Card>
      {hidden > 0 && (
        <Card>
          <H2>محتوای آماده</H2>
          <T muted style={{ marginBottom: 8 }}>{fa(hidden)} مورد آماده را حذف کرده‌ای و دیگر نمی‌آید.</T>
          <Btn kind="ghost" disabled={!!job} onPress={() => run("show", async () => { await showHiddenAgain(s); setMsg("محتوای آماده برگشت."); })}>آوردن دوباره</Btn>
        </Card>
      )}
      <Card>
        <H2>پاک کردن همه چیز</H2>
        <T muted style={{ marginBottom: 8 }}>کارت‌ها، مرورها، موقعیت‌ها، پاسخ‌ها، خطاها و گفت‌وگوها از این گوشی حذف می‌شوند.</T>
        <Btn kind="ghost" danger disabled={!!job} onPress={() => run("wipe", async () => {
          if (!(await ask("همه چیز پاک شود؟", `${all} پاک می‌شود و برنمی‌گردد. فایل‌های پشتیبان قبلی تغییر نمی‌کنند.`, "پاک کن"))) return;
          await wipeAll(s);
          setMsg("همه چیز از این گوشی پاک شد.");
        }, "پاک نشد. دوباره امتحان کن.")}>پاک کردن دادهٔ این گوشی</Btn>
      </Card>
    </Screen>
  );
}
