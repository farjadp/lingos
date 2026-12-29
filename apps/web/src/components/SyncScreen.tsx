"use client";

import {
  conflictLabel, conflictText, lastSyncedLine, lostLines, missingLines, ROWS, SYNC_FAILED, SYNC_TEXT, syncNotes, type Conflict, type MissingAnswer, type SyncStatus,
} from "@lingos/core";
import { useEffect, useState } from "react";
import { ask } from "@/lib/ask";
import { syncClient, syncNow, useSync } from "@/lib/sync";
import { useWiped } from "@/lib/wiped";
import { More } from "./List";
import SyncConnect from "./SyncConnect";
import SyncDevices from "./SyncDevices";
import { CodeBox, problemOf } from "./SyncParts";

/** After a stolen device. It stays until it is done, also when the page is closed in between. */
const NEXT = "lingos-sync-next";

export default function SyncScreen() {
  const { status: s, failed } = useSync();
  const [msg, setMsg] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [locked, setLocked] = useState(() => localStorage.getItem(NEXT) !== null);
  /** Changes when the list of devices may be different, so it is asked for again. */
  const [round, setRound] = useState(0);
  useWiped(() => setLocked(false));

  if (!s) return failed ? <p className="notice" role="alert">{SYNC_FAILED}</p> : null;

  async function run(work: () => Promise<string | void>) {
    setBusy(true);
    setMsg("");
    setError("");
    try {
      setMsg((await work()) ?? "");
    } catch (e) {
      setError(problemOf(e));
    }
    setBusy(false);
  }
  const keepNext = (on: boolean) => {
    if (on) localStorage.setItem(NEXT, "1");
    else localStorage.removeItem(NEXT);
    setLocked(on);
  };
  const say = (
    <>
      <p className="small" role="status">{msg}</p>
      {error && <p className="error" role="alert">{error}</p>}
    </>
  );

  if (s.connection !== "connected") return (
    <>
      <p className="lead">{SYNC_TEXT.intro} {SYNC_TEXT.limits}</p>
      {s.connection === "removed" && <div className="notice"><b>{SYNC_TEXT.disconnect.removedTitle}</b><br />{SYNC_TEXT.disconnect.removed}</div>}
      {syncNotes(s).map((n) => <p key={n} className="notice small">{n}</p>)}
      {say}
      <SyncConnect unfinished={s.unfinished === "claim"} />
    </>
  );

  async function disconnect() {
    const text = `${s!.codeToWrite ? `${SYNC_TEXT.disconnect.codeFirst} ` : ""}${SYNC_TEXT.disconnect.text}`;
    if (!(await ask({ title: SYNC_TEXT.disconnect.title, text, yes: SYNC_TEXT.disconnect.yes, danger: true }))) return;
    await run(async () => { await syncClient().disconnect(); keepNext(false); return SYNC_TEXT.disconnect.done; });
  }
  async function makeCode() {
    const t = SYNC_TEXT.recovery;
    if (await ask({ title: t.makeNewTitle, text: t.makeNewText, yes: t.makeNewYes })) await run(() => syncClient().newRecoveryCode());
  }

  return (
    <>
      <section className="card">
        <p role="status">{s.syncing ? SYNC_TEXT.sync.running : lastSyncedLine(s)}</p>
        {!s.syncing && s.lastSynced && !s.waiting && !s.problem && !s.question && <p className="muted small">{SYNC_TEXT.sync.allSent}</p>}
        {failed && <p className="notice small">{SYNC_FAILED}</p>}
        {syncNotes(s).map((n) => <p key={n} className="notice small">{n}</p>)}
        <button type="button" className="btn" disabled={s.syncing} onClick={() => void syncNow()}>{SYNC_TEXT.sync.now}</button>
        {say}
      </section>

      {s.question && <Gone key={JSON.stringify(s.question)} question={s.question} />}
      {s.newCodeNeeded && (
        <section className="card">
          <h2>{SYNC_TEXT.recovery.elsewhereTitle}</h2>
          <p>{SYNC_TEXT.recovery.elsewhere}</p>
          <div className="row">
            <button type="button" className="btn ghost" disabled={busy} onClick={() => run(() => syncClient().codeIsMine())}>{SYNC_TEXT.recovery.mine}</button>
            <button type="button" className="btn ghost danger" disabled={busy} onClick={() => run(async () => { await syncClient().lockOut([]); keepNext(true); setRound(round + 1); })}>{SYNC_TEXT.recovery.notMine}</button>
          </div>
        </section>
      )}
      {s.codeToWrite && <Recovery key={round} />}
      {(locked || s.unfinished === "restart") && <Restart status={s} onDone={(text) => { keepNext(false); setMsg(text); setRound(round + 1); }} />}
      {s.conflicts > 0 && <Conflicts count={s.conflicts} />}

      <SyncDevices key={`devices${round}`} onLockedOut={() => keepNext(true)} />

      <section className="card">
        <p className="muted small">{SYNC_TEXT.limits}</p>
        <div className="row">
          {!s.codeToWrite && <button type="button" className="btn ghost" disabled={busy} onClick={makeCode}>{SYNC_TEXT.recovery.makeNew}</button>}
          <button type="button" className="btn quiet danger" disabled={busy} onClick={disconnect}>{SYNC_TEXT.disconnect.button}</button>
        </div>
      </section>
    </>
  );
}

/** Things are gone here. Nothing travels until the learner has chosen. */
function Gone({ question }: { question: NonNullable<SyncStatus["question"]> }) {
  const t = SYNC_TEXT.question;
  const [busy, setBusy] = useState(false);
  const lines = missingLines(question);
  const choose = async (choice: MissingAnswer) => {
    if (choice === "delete" && !(await ask({ title: t.askTitle, text: `${lines.join("، ")}. ${t.removeHelp}`, yes: t.askYes, danger: true }))) return;
    setBusy(true);
    await syncNow(() => syncClient().answer({ question, choice }));
    setBusy(false);
  };
  return (
    <section className="card">
      <h2>{t.title}</h2>
      <ul>{lines.map((l) => <li key={l}>{l}</li>)}</ul>
      <p>{t.text}</p>
      <p className="muted small">«{t.restore}»: {t.restoreHelp}<br />«{t.remove}»: {t.removeHelp}</p>
      <div className="row">
        <button type="button" className="btn" disabled={busy} onClick={() => choose("restore")}>{t.restore}</button>
        <button type="button" className="btn ghost danger" disabled={busy} onClick={() => choose("delete")}>{t.remove}</button>
      </div>
    </section>
  );
}

function Recovery() {
  const t = SYNC_TEXT.recovery;
  const [code, setCode] = useState("");
  const [error, setError] = useState("");
  useEffect(() => {
    let on = true;
    syncClient().recoveryCode().then((c) => { if (on) setCode(c ?? ""); }, (e) => { if (on) setError(problemOf(e)); });
    return () => { on = false; };
  }, []);
  const written = async () => {
    if (await ask({ title: t.writtenTitle, text: t.writtenText, yes: t.writtenYes })) await syncClient().codeWritten().then(() => syncNow(), (e) => setError(problemOf(e)));
  };
  return (
    <section className="card">
      <h2>{t.title}</h2>
      <p>{t.show}</p>
      {code && <CodeBox code={code} label={t.title} copy={t.copy} copied={t.copied} notCopied={t.notCopied} />}
      <p className="notice small section-sm">{t.warning}</p>
      <button type="button" className="btn" disabled={!code} onClick={written}>{t.written}</button>
      {error && <p className="error" role="alert">{error}</p>}
    </section>
  );
}

/** The last step after a stolen device: only with the new code on paper and everything here in sync. */
function Restart({ status, onDone }: { status: SyncStatus; onDone: (text: string) => void }) {
  const t = SYNC_TEXT.restart;
  const [busy, setBusy] = useState(false);
  const [lost, setLost] = useState<string[]>();
  const [error, setError] = useState("");
  const go = async (anyway: boolean) => {
    if (!anyway && !(await ask({ title: t.askTitle, text: t.help, yes: t.yes, danger: true }))) return;
    setBusy(true);
    setError("");
    try {
      const s = await syncNow();
      if (!s || s.problem || s.question || s.waiting) setError(t.syncFirst);
      else {
        const left = await syncClient().restart(anyway);
        if (left) setLost(lostLines(left));
        else {
          onDone(t.done);
          void syncNow();
        }
      }
    } catch (e) {
      // What would be lost may be different now, so the next try asks again.
      setLost(undefined);
      setError(problemOf(e));
    }
    setBusy(false);
  };
  return (
    <section className="card">
      <h2>{t.title}</h2>
      <p>{t.steps}</p>
      <p className="muted small">{t.help}</p>
      {lost && <div className="notice"><b>{t.lostTitle}</b><ul>{lost.map((l) => <li key={l}>{l}</li>)}</ul>{t.lostText}</div>}
      <div className="row">
        {lost
          ? <button type="button" className="btn ghost danger" disabled={busy} onClick={() => go(true)}>{t.lostYes}</button>
          : <button type="button" className="btn" disabled={busy || status.codeToWrite || status.newCodeNeeded} onClick={() => go(false)}>{t.button}</button>}
        <button type="button" className="btn quiet" disabled={busy} onClick={() => onDone("")}>{t.later}</button>
      </div>
      {error && <p className="error" role="alert">{error}</p>}
    </section>
  );
}

function Conflicts({ count }: { count: number }) {
  const t = SYNC_TEXT.conflicts;
  const [list, setList] = useState<Conflict[]>([]);
  const [shown, setShown] = useState(ROWS);
  const [error, setError] = useState("");
  useEffect(() => {
    let on = true;
    syncClient().conflicts().then((c) => { if (on) setList(c); }, (e) => { if (on) setError(problemOf(e)); });
    return () => { on = false; };
  }, [count]);
  return (
    <section className="card">
      <h2>{t.title}</h2>
      <p className="muted">{t.text}</p>
      <ul className="list">
        {list.slice(0, shown).map((c, i) => (
          <li key={i}>
            <b>{conflictLabel(c)}</b>
            <p className="muted small">{t.dropped}</p>
            <div className="quote" dir="auto">{conflictText(c.dropped)}</div>
            <p className="muted small">{c.reason === "deleted" ? t.deleted : t.kept}</p>
            {c.reason === "changed" && <div className="quote" dir="auto">{conflictText(c.kept)}</div>}
          </li>
        ))}
      </ul>
      <More shown={shown} total={list.length} onMore={() => setShown(shown + ROWS)} />
      <button type="button" className="btn ghost" onClick={() => syncClient().conflictsSeen().catch((e) => setError(problemOf(e)))}>{t.seen}</button>
      {error && <p className="error" role="alert">{error}</p>}
    </section>
  );
}
