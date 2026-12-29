"use client";

import { askConnect, codeProblem, otherServer, readCode, SYNC_TEXT, SyncError } from "@lingos/core";
import { useState } from "react";
import { ask } from "@/lib/ask";
import { syncClient, syncNow } from "@/lib/sync";
import { useWiped } from "@/lib/wiped";
import { Chips } from "./List";
import { problemOf } from "./SyncParts";
import VoiceInput from "./VoiceInput";

const T = SYNC_TEXT.connect;
type How = "code" | "first" | "recovery";
const FORMS = {
  code: { label: T.code, help: T.withCodeHelp },
  first: { label: T.setupCode, help: T.firstHelp },
  recovery: { label: T.recoveryCode, help: T.recoveryHelp },
};

function browserName() {
  const where = /Mac/.test(navigator.platform) ? "مک" : /Win/.test(navigator.platform) ? "ویندوز" : /Android/.test(navigator.userAgent) ? "اندروید" : "";
  return `مرورگر ${where}`.trim();
}

/** A code, or the pasted link of a connecting code. The learner sees what is wrong with it before anything is sent. */
function readTyped(how: How, typed: string, here: string): { code: string } | { error: string } {
  if (how === "code" && /^\s*lingos:/i.test(typed)) {
    const link = syncClient().readLink(typed);
    if (!link.ok) return { error: codeProblem(link) };
    return link.server === here ? { code: link.code.text } : { error: otherServer(link.server) };
  }
  const read = readCode(how === "code" ? "connect_full" : how === "first" ? "setup" : "recovery", typed);
  return read.ok ? { code: read.code.text } : { error: codeProblem(read) };
}

/** What the server says about itself, as a reason to stop. */
async function refusal(here: string, how: How, unfinished: boolean): Promise<string | undefined> {
  try {
    const { state } = await syncClient().look(here);
    if (state === "no_code") return T.noSetupCode;
    if (state === "new" && how !== "first") return T.notSetUp;
    // An unfinished claim may have arrived: then the server is ready, and the same step again finishes it.
    if (state === "ready" && how === "first" && !unfinished) return problemOf(new SyncError("already_set_up"));
  } catch (e) {
    // A host of plain files answers any address with a page of its own.
    return e instanceof SyncError && e.code === "server_busy" ? T.noServer : problemOf(e);
  }
}

/** Connecting this browser. The content policy lets it talk only to the server that it was opened from. */
export default function SyncConnect({ unfinished }: { unfinished: boolean }) {
  const [how, setHow] = useState<How>(unfinished ? "first" : "code");
  const [name, setName] = useState(browserName);
  const [typed, setTyped] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const here = location.origin;
  useWiped(() => setTyped(""));

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    setError("");
    if (!name.trim()) return setError(T.noName);
    const read = readTyped(how, typed, here);
    if ("error" in read) return setError(read.error);
    if (!(await ask({ title: T.askTitle, text: askConnect(here), yes: T.askYes }))) return;
    setBusy(true);
    try {
      const no = await refusal(here, how, unfinished);
      if (no) setError(no);
      else {
        const me = { name: name.trim(), kind: "web" as const }, c = syncClient();
        await (how === "first" ? c.claim(here, read.code, me) : how === "code" ? c.connect(here, read.code, me) : c.recover(here, read.code, me));
        void syncNow();
      }
    } catch (e) {
      setError(problemOf(e));
    }
    setBusy(false);
  }

  return (
    <form className="card" onSubmit={submit}>
      <h2>{T.title}</h2>
      <p className="muted">{SYNC_TEXT.nothingYet}</p>
      <Chips label={T.title} value={how} onChange={(v) => { setHow(v); setError(""); }}
        options={[{ v: "code", t: T.withCode }, { v: "first", t: T.first }, { v: "recovery", t: T.withRecovery }]} />
      <div className="field">
        <label className="label" htmlFor="sync-code">{FORMS[how].label}</label>
        <input id="sync-code" type="text" className="en" dir="ltr" autoComplete="off" autoCapitalize="characters" spellCheck={false} disabled={busy} value={typed} onChange={(e) => setTyped(e.target.value)} />
        <p className="muted small">{FORMS[how].help}</p>
      </div>
      <div className="field">
        <label className="label" htmlFor="sync-name">{T.deviceName}</label>
        <VoiceInput id="sync-name" voice={["fa", "en"]} dir="auto" maxLength={60} autoComplete="off" disabled={busy} value={name} onChange={(e) => setName(e.target.value)} />
        <p className="muted small">{T.deviceNameHelp}</p>
      </div>
      <button className="btn" disabled={busy || !typed.trim()}>{busy ? T.busy : T.submit}</button>
      {error && <p className="error" role="alert">{error}</p>}
    </form>
  );
}
