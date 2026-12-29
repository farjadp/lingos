"use client";

import { fa, lastSeenLine, removeTitle, ROWS, SYNC_TEXT, SyncError, type DeviceList } from "@lingos/core";
import { useEffect, useState } from "react";
import { ask } from "@/lib/ask";
import { syncClient } from "@/lib/sync";
import { useWiped } from "@/lib/wiped";
import { More } from "./List";
import { CodeBox, problemOf, Qr } from "./SyncParts";

const T = SYNC_TEXT.devices;
type Invite = Awaited<ReturnType<ReturnType<typeof syncClient>["invite"]>>;

/** `onLockedOut`: a stolen device is out and there is a new recovery code. The screen then leads on. */
export default function SyncDevices({ onLockedOut }: { onLockedOut: () => void }) {
  const [list, setList] = useState<DeviceList>();
  const [shown, setShown] = useState(ROWS);
  const [invite, setInvite] = useState<Invite>();
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const [error, setError] = useState("");
  useWiped(() => setInvite(undefined));

  async function run(work: () => Promise<void>) {
    setBusy(true);
    setMsg("");
    setError("");
    try {
      await work();
    } catch (e) {
      setError(problemOf(e));
    }
    setBusy(false);
  }
  const load = () => run(async () => setList(await syncClient().devices()));
  useEffect(() => {
    let on = true;
    syncClient().devices().then((d) => { if (on) setList(d); }, (e) => { if (on) setError(problemOf(e)); });
    return () => { on = false; };
  }, []);
  useEffect(() => {
    if (!invite) return;
    const t = setTimeout(() => { setInvite(undefined); setMsg(T.inviteOver); }, Math.max(0, Date.parse(invite.expiresAt) - Date.now()));
    return () => clearTimeout(t);
  }, [invite]);

  const add = () => run(async () => {
    try {
      setInvite(await syncClient().invite("full"));
    } catch (e) {
      if (!(e instanceof SyncError) || e.code !== "new_code_needed") throw e;
      if (await ask({ title: T.anywayTitle, text: T.anywayText, yes: T.anywayYes, danger: true })) setInvite(await syncClient().invite("full", true));
    }
  });
  const remove = async (d: DeviceList[number]) => {
    if (!(await ask({ title: removeTitle(d.name), text: T.removeText, yes: T.removeYes, danger: true }))) return;
    await run(async () => { setList(await syncClient().removeDevice(d.id)); setMsg(T.removed); });
  };
  const lockOut = async (d: DeviceList[number]) => {
    if (!(await ask({ title: removeTitle(d.name), text: T.lockOutText, yes: T.lockOutYes, danger: true }))) return;
    await run(async () => { setList(await syncClient().lockOut([d.id])); setMsg(T.removed); onLockedOut(); });
  };

  return (
    <section className="card">
      <h2>{T.title}{list && <span className="muted small"> {fa(list.length)}</span>}</h2>
      {!list && error && <p>{T.noList} <button type="button" className="link" disabled={busy} onClick={load}>{T.again}</button></p>}
      {list && (
        <ul className="list">
          {[...list].sort((a, b) => Number(b.current) - Number(a.current) || b.lastSeen.localeCompare(a.lastSeen)).slice(0, shown).map((d) => (
            <li key={d.id}>
              <b><bdi>{d.name}</bdi></b> {d.current && <span className="tag ok">{T.current}</span>} {d.role === "words" && <span className="tag">{T.onlyWords}</span>}
              <br /><span className="muted small">{lastSeenLine(d.lastSeen)}</span>
              {!d.current && (
                <div className="row">
                  <button type="button" className="btn quiet danger" disabled={busy} aria-label={`${T.remove} ${d.name}`} onClick={() => remove(d)}>{T.remove}</button>
                  <button type="button" className="btn quiet danger" disabled={busy} aria-label={`${d.name}: ${T.lockOut}`} onClick={() => lockOut(d)}>{T.lockOut}</button>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
      {list && <More shown={shown} total={list.length} onMore={() => setShown(shown + ROWS)} />}
      {invite ? (
        <div className="section-sm">
          <p>{T.inviteHelp}</p>
          <CodeBox code={invite.code} text={invite.link} label={SYNC_TEXT.connect.code} copy={T.copyLink} copied={T.linkCopied} notCopied={T.linkNotCopied} />
          <p className="section-sm">{T.qrHelp}</p>
          <Qr text={invite.link} label={T.qrLabel} />
          <p className="notice small">{T.inviteWarning}</p>
          <button type="button" className="btn ghost" onClick={() => { setInvite(undefined); void load(); }}>{T.close}</button>
        </div>
      ) : (
        <div className="section-sm"><button type="button" className="btn ghost" disabled={busy} onClick={add}>{T.add}</button></div>
      )}
      <p className="small" role="status">{msg}</p>
      {error && <p className="error" role="alert">{error}</p>}
    </section>
  );
}
