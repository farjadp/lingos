import { AI_KEY_PAGE, AI_SERVICE, type AiService, type Answer, countRows, dateLabel, fa, missingLines, NEW_PER_DAY_OPTIONS, openOwnAi, parseBackup, serverAddress, SYNC_TEXT } from "@lingos/core";
import { router } from "expo-router";
import { useState } from "react";
import { Linking, View } from "react-native";
import { RefreshCw } from "@/icons";
import { useApp, useJob, useStore } from "@/lib/app";
import { exportAll, getPerDay, restoreAll, setPerDay, showHiddenAgain, wipeAll } from "@/lib/data";
import { ask, openTextFile, shareFile } from "@/lib/device";
import { safely, useSync } from "@/lib/sync";
import { Btn, Card, Field, H1, H2, Lead, LinkRow, Mix, Notice, Pick, Problem, Row, Screen, T } from "@/ui";

const SERVICES = (["openai", "gemini", "anthropic"] as const).map((v) => ({ v, t: AI_SERVICE[v] }));

function MyKey() {
  const { myAi, setMyAi } = useApp();
  const [service, setService] = useState<AiService>(myAi?.service ?? "openai");
  const [key, setKey] = useState("");
  const [msg, setMsg] = useState("");
  const { job, error, setError, run } = useJob();
  const name = AI_SERVICE[service];
  return (
    <Card>
      <H2>کلید هوش مصنوعی تو</H2>
      <T muted small style={{ marginBottom: 8 }}>گفت‌وگو، ترجمه، بازخورد، عکس و تبدیل صدا به متن با کلید <Mix>API</Mix> خودت کار می‌کنند. هزینه‌اش را همان سرویس از حساب خودت می‌گیرد. بقیهٔ برنامه بدون کلید کار می‌کند.</T>
      <Pick label="سرویس" value={service} options={SERVICES} onChange={(v) => { setService(v); setMsg(""); setError(""); }} />
      {service === "anthropic" && <T muted small>این سرویس صدا نمی‌گیرد. برای تبدیل صدا به متن، <Mix>OpenAI</Mix> یا <Mix>Gemini</Mix> را انتخاب کن.</T>}
      <Field label="کلید API" en secureTextEntry autoCapitalize="none" autoComplete="off" value={key} onChangeText={setKey}
        note={myAi?.service === service ? "یک کلید ذخیره است. فقط برای عوض کردنش بنویس." : "فقط در حافظهٔ امن همین گوشی می‌ماند و در پشتیبان نمی‌رود."} />
      <Row>
        <Btn disabled={!key.trim() || !!job} onPress={() => run("save", async () => {
          setMsg("");
          const next = await openOwnAi(service, key.trim());
          // A yes belongs to one service. It stays when only the key changes.
          await setMyAi({ ...next, agreed: myAi?.service === service && myAi.agreed });
          setKey("");
          setMsg("کلید درست بود و ذخیره شد.");
        })}>{job === "save" ? "در حال بررسی…" : "بررسی و ذخیره"}</Btn>
        <Btn kind="quiet" onPress={() => Linking.openURL(AI_KEY_PAGE[service]).catch(() => {})}>گرفتن کلید</Btn>
      </Row>
      {myAi && (
        <View style={{ marginTop: 8 }}>
          <T muted small>کلید ذخیره‌شده: <Mix>{AI_SERVICE[myAi.service]}</Mix></T>
          <T muted small>مدل‌ها: <Mix>{[...new Set(Object.values(myAi.models).filter(Boolean))].join(", ")}</Mix></T>
          {myAi.agreed && <T muted small>اجازه داده‌ای متن، عکس یا صدای هر درخواست به این سرویس برود.</T>}
          <Row>
            {myAi.agreed && <Btn kind="quiet" disabled={!!job} onPress={() => run("agree", async () => {
              await setMyAi({ ...myAi, agreed: false });
              setMsg("اجازه پس گرفته شد. دفعهٔ بعد دوباره می‌پرسیم.");
            })}>پس گرفتن اجازه</Btn>}
            <Btn kind="quiet" danger disabled={!!job} onPress={() => run("off", async () => {
              await setMyAi(null);
              setMsg("کلید از این گوشی پاک شد.");
            })}>پاک کردن کلید</Btn>
          </Row>
        </View>
      )}
      {msg !== "" && <T small alert>{msg}</T>}
      <Problem>{error}</Problem>
    </Card>
  );
}

function Server() {
  const { connection, connect, agree } = useApp();
  const [address, setAddress] = useState(connection?.address ?? "");
  const [key, setKey] = useState("");
  const [msg, setMsg] = useState("");
  const { job, error, run } = useJob();
  return (
    <Card>
      <H2>سرور شخصی (اختیاری)</H2>
      <T muted small style={{ marginBottom: 8 }}>اگر خودت سرور <Mix>LingOS</Mix> داری، محتوای تازه از آن می‌آید. وقتی کلید خودت را وارد نکرده باشی، هوش مصنوعی هم از راه همان سرور کار می‌کند.</T>
      <Field voice={[]} label="نشانی سرور" en autoCapitalize="none" autoComplete="off" keyboardType="url" value={address} onChangeText={setAddress} placeholder="192.168.1.10:3000" />
      <Field label="کلید دسترسی" en secureTextEntry autoCapitalize="none" autoComplete="off" value={key} onChangeText={setKey}
        note={connection?.key ? "یک کلید ذخیره است. فقط برای عوض کردنش بنویس." : "فقط برای هوش مصنوعی سرور لازم است. برای گرفتن محتوا نه."} />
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
  const { connect, setMyAi } = useApp();
  const { client, status, now } = useSync();
  const synced = status?.connection === "connected";
  const { job, error, run } = useJob();
  const [msg, setMsg] = useState("");
  /** Goes up after a wipe, so the fields start empty again. */
  const [wiped, setWiped] = useState(0);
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
      <View><H1>تنظیمات و داده</H1><Lead>{synced ? SYNC_TEXT.lead : "کارت‌ها، جواب‌ها و گفت‌وگوهایت فقط روی همین گوشی‌اند. متن، عکس یا صدا فقط وقتی برای هوش مصنوعی می‌رود که خودت دکمه‌اش را بزنی."}</Lead></View>
      <Card>
        <H2>اندازهٔ هر روز</H2>
        <Pick label="چند واژه و کارت تازه در روز؟" value={getPerDay(s)} options={NEW_PER_DAY_OPTIONS.map((v) => ({ v, t: fa(v) }))}
          onChange={(v) => run("day", async () => { await setPerDay(s, v); }, "ذخیره نشد. دوباره امتحان کن.")} />
        <T muted small>کارت‌های قبلی همیشه سر وقت می‌آیند. عدد بزرگ یعنی مرور بیشتر در هفته‌های بعد.</T>
      </Card>
      <Card style={{ padding: 0, overflow: "hidden" }}><LinkRow title={SYNC_TEXT.title} note={SYNC_TEXT.about} Icon={RefreshCw} onPress={() => router.push("/sync")} /></Card>
      <MyKey key={`key-${wiped}`} />
      <Server key={`server-${wiped}`} />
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
            // Read again and not from the screen: replacing everything on a connected phone would change every device.
            const t = SYNC_TEXT.backup, q = SYNC_TEXT.question;
            if ((await safely(() => client.status())).connection === "connected") {
              if (!(await ask(t.title, t.text, t.yes, false))) return;
              const add = (answer?: Answer) => safely(() => client.addBackup(dump, answer), { no_network: t.noNetwork, server_busy: t.noNetwork, daily_limit: t.noNetwork });
              // Things are gone here. The file is only in when no question comes back.
              for (let question = await add(); question;) {
                const lines = missingLines(question).join("\n");
                const choice = (await ask(t.askTitle, `${t.askText}\n${lines}`, q.restore, false)) ? "restore" : (await ask(q.askTitle, `${lines}\n${q.removeHelp}`, q.askYes)) ? "delete" : undefined;
                if (!choice) return setMsg(t.cancelled);
                question = await add({ question, choice });
              }
              setMsg(t.done);
              void now();
              return;
            }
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
        <T muted style={{ marginBottom: 8 }}>کارت‌ها، مرورها، موقعیت‌ها، پاسخ‌ها، خطاها و گفت‌وگوها، با کلید هوش مصنوعی و نشانی سرور از این گوشی حذف می‌شوند.</T>
        <Btn kind="ghost" danger disabled={!!job} onPress={() => run("wipe", async () => {
          if (!(await ask("همه چیز پاک شود؟", `${all} با کلید هوش مصنوعی و نشانی سرور پاک می‌شود و برنمی‌گردد. فایل‌های پشتیبان قبلی تغییر نمی‌کنند.${synced ? ` ${SYNC_TEXT.wipe.text}` : ""}`, "پاک کن"))) return;
          // Before anything is gone, so that sync can never take an empty phone for a wish to delete.
          await client.disconnect();
          // The keys first: if that fails, nothing else is gone and "not deleted" is true.
          await setMyAi(null);
          await connect(null);
          await wipeAll(s);
          setWiped(wiped + 1);
          setMsg("همه چیز از این گوشی پاک شد.");
        }, "پاک نشد. دوباره امتحان کن.")}>پاک کردن دادهٔ این گوشی</Btn>
      </Card>
    </Screen>
  );
}
