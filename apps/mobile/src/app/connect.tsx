import { askConnect, codeProblem, readCode, readLink, readServer, SYNC_TEXT, syncProblem } from "@lingos/core";
import Constants from "expo-constants";
import { router, useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { useJob } from "@/lib/app";
import { ask } from "@/lib/device";
import { safely, thisDevice, useSync } from "@/lib/sync";
import { Btn, Card, Field, H1, Lead, Pick, Problem, Screen, T } from "@/ui";

const X = SYNC_TEXT.connect;
type Way = "code" | "first" | "recovery";
const WAYS: { v: Way; t: string }[] = [{ v: "code", t: X.withCode }, { v: "first", t: X.first }, { v: "recovery", t: X.withRecovery }];
const FIELD = { code: { label: X.code, note: X.withCodeHelp }, first: { label: X.setupCode, note: X.firstHelp }, recovery: { label: X.recoveryCode, note: X.recoveryHelp } };
const text = (v: unknown) => (typeof v === "string" ? v : "");

/**
 * Connects this phone. A `lingos://connect` link opens this screen with the fields filled in, and does nothing more: any
 * app or page can open such a link, so only the button and the question with the address go on.
 */
export default function Connect() {
  const link = useLocalSearchParams<{ to?: string; code?: string }>();
  const { client, status, now } = useSync();
  const unfinished = status?.unfinished === "claim";
  const [way, setWay] = useState<Way>(unfinished ? "first" : "code");
  const [address, setAddress] = useState(text(link.to));
  const [code, setCode] = useState(text(link.code));
  const [name, setName] = useState((Constants.deviceName ?? "").slice(0, 60));
  const { job, error, setError, run } = useJob();

  const submit = () => run("connect", async () => {
    if (!name.trim()) throw new Error(X.noName);
    // The whole link can be pasted into the field for the code. It brings its own address.
    const pasted = way === "code" && code.includes("://") ? readLink("connect_full", code) : undefined;
    if (pasted && !pasted.ok) throw new Error(codeProblem(pasted));
    const server = pasted?.ok ? pasted.server : readServer(address);
    if (!server) throw new Error(syncProblem("wrong_address"));
    const read = pasted?.ok ? pasted : readCode(way === "code" ? "connect_full" : way === "first" ? "setup" : "recovery", code);
    if (!read.ok) throw new Error(codeProblem(read));
    setAddress(server);
    if (!(await ask(X.askTitle, askConnect(server), X.askYes, false))) return;
    // First what the server says about itself: a code never goes to something that is not a LingOS server.
    const { state } = await safely(() => client.look(server), { server_busy: X.noServer });
    if (state === "no_code") throw new Error(X.noSetupCode);
    if (state === "new" && way !== "first") throw new Error(X.notSetUp);
    // An unfinished claim may have arrived. Then the server is ready, and the same step again finishes it.
    if (state === "ready" && way === "first" && !unfinished) throw new Error(syncProblem("already_set_up"));
    const me = thisDevice(name), typed = read.code.text;
    await safely(() => (way === "code" ? client.connect(server, typed, me) : way === "first" ? client.claim(server, typed, me) : client.recover(server, typed, me)));
    setCode("");
    void now();
    router.replace("/sync");
  });

  if (status?.connection === "connected" && !job) return (
    <Screen back>
      <H1>{X.title}</H1>
      <Card><T>{syncProblem("already_connected")}</T><Btn onPress={() => router.replace("/sync")}>{SYNC_TEXT.title}</Btn></Card>
    </Screen>
  );
  return (
    <Screen back>
      <H1>{X.title}</H1>
      <Lead>{SYNC_TEXT.nothingYet}</Lead>
      <Card>
        {unfinished && <T small>{X.unfinished}</T>}
        <Pick label={X.title} value={way} options={WAYS} onChange={(v) => { setWay(v); setCode(""); setError(""); }} />
        <Field label={FIELD[way].label} note={FIELD[way].note} en voice={[]} autoCapitalize="none" autoComplete="off" spellCheck={false} value={code} onChangeText={setCode} />
        <Field label={X.address} note={X.addressHelp} en voice={[]} autoCapitalize="none" autoComplete="off" keyboardType="url" placeholder="https://lingos.example.workers.dev" value={address} onChangeText={setAddress} />
        <Field label={X.deviceName} note={X.deviceNameHelp} voice={[]} autoComplete="off" maxLength={60} value={name} onChangeText={setName} />
        <Problem>{error}</Problem>
        <Btn wide disabled={!!job || !code.trim()} onPress={submit}>{job ? X.busy : X.submit}</Btn>
      </Card>
    </Screen>
  );
}
