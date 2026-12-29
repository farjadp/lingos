import {
  conflictLabel, conflictText, lastSeenLine, lastSyncedLine, lostLines, missingLines, removeTitle, SYNC_TEXT, SyncError, syncNotes, type Conflict, type DeviceList, type MissingAnswer,
} from "@lingos/core";
import { router } from "expo-router";
import { useCallback, useEffect, useState } from "react";
import { View } from "react-native";
import { useJob } from "@/lib/app";
import { ask } from "@/lib/device";
import { safely, useSync } from "@/lib/sync";
import { Any, Btn, Card, En, H1, H2, Items, Lead, Notice, Problem, Quote, Row, Rows, Screen, T, Tag } from "@/ui";

const X = SYNC_TEXT;
const PAGE = 20;

export default function SyncScreen() {
  const { client, status: s, now } = useSync();
  const { job, error, run } = useJob();
  const [msg, setMsg] = useState("");
  const [code, setCode] = useState<string>();
  const [devices, setDevices] = useState<DeviceList>();
  const [noList, setNoList] = useState(false);
  const [invite, setInvite] = useState<{ code: string; expiresAt: string }>();
  const [conflicts, setConflicts] = useState<Conflict[]>([]);
  const [shown, setShown] = useState(PAGE);
  /** After `lockOut`: the list, a new code on paper, a sync, and only then new keys. */
  const [stolen, setStolen] = useState(false);
  const on = s?.connection === "connected";
  const act = (name: string, work: () => Promise<void>) => run(name, async () => { setMsg(""); await safely(work); });

  const load = useCallback(() => client.devices().then((d) => { setDevices(d); setNoList(false); }, () => setNoList(true)), [client]);
  useEffect(() => { if (on) void load(); }, [on, load]);
  useEffect(() => { (s?.codeToWrite ? client.recoveryCode() : Promise.resolve(undefined)).then(setCode, () => {}); }, [client, s?.codeToWrite, job]);
  useEffect(() => { (s?.conflicts ? client.conflicts() : Promise.resolve([])).then(setConflicts, () => {}); }, [client, s?.conflicts]);
  // The code leaves the screen when it stops working.
  useEffect(() => {
    if (!invite) return;
    const t = setTimeout(() => { setInvite(undefined); setMsg(X.devices.inviteOver); }, Math.max(0, Date.parse(invite.expiresAt) - Date.now()));
    return () => clearTimeout(t);
  }, [invite]);

  if (!s) return <Screen back><H1>{X.title}</H1></Screen>;
  if (!on) return (
    <Screen back>
      <View><H1>{X.title}</H1><Lead>{X.intro}</Lead></View>
      {s.connection === "removed" && <Card><H2>{X.disconnect.removedTitle}</H2><T>{X.disconnect.removed}</T></Card>}
      <Card>
        {syncNotes(s).map((n) => <T key={n} small>{n}</T>)}
        <T muted small>{X.limits}</T>
        <T muted small style={{ marginBottom: 8 }}>{X.nothingYet}</T>
        <Btn wide onPress={() => router.push("/connect")}>{X.connect.title}</Btn>
      </Card>
    </Screen>
  );

  const question = s.question, notes = syncNotes(s);
  const answer = async (choice: MissingAnswer) => {
    if (!question) return;
    if (choice === "delete" && !(await ask(X.question.askTitle, `${missingLines(question).join("\n")}\n${X.question.removeHelp}`, X.question.askYes))) return;
    await act("answer", async () => void (await client.answer({ question, choice })));
  };
  const makeInvite = () => act("invite", async () => {
    const make = async (anyway: boolean) => {
      const made = await client.invite("full", anyway);
      setInvite({ code: made.code, expiresAt: made.expiresAt });
    };
    try {
      await make(false);
    } catch (e) {
      if (!(e instanceof SyncError) || e.code !== "new_code_needed") throw e;
      if (await ask(X.devices.anywayTitle, X.devices.anywayText, X.devices.anywayYes)) await make(true);
    }
  });
  const newCode = async () => {
    if (await ask(X.recovery.makeNewTitle, X.recovery.makeNewText, X.recovery.makeNewYes)) await act("code", () => client.newRecoveryCode());
  };
  const lockOut = (ids: string[]) => act("lock", async () => {
    setDevices(await client.lockOut(ids));
    setStolen(true);
    if (ids.length) setMsg(X.devices.removed);
  });
  /** Only from a phone that has everything, and never past a list of what would be lost without a yes. */
  const restart = () => run("restart", async () => {
    setMsg("");
    const x = await safely(() => client.sync());
    if (x.problem || x.waiting || x.question || x.codeToWrite) throw new Error(X.restart.syncFirst);
    if (!(await ask(X.restart.askTitle, X.restart.help, X.restart.yes))) return;
    const lost = await safely(() => client.restart());
    if (lost) {
      if (!(await ask(X.restart.lostTitle, `${lostLines(lost).join("\n")}\n${X.restart.lostText}`, X.restart.lostYes))) return;
      await safely(() => client.restart(true));
    }
    setStolen(false);
    setMsg(X.restart.done);
    void now();
    await load();
  });

  return (
    <Screen back footer={(msg || error) ? <>{msg !== "" && <Notice ok>{msg}</Notice>}<Problem>{error}</Problem></> : undefined}>
      <View><H1>{X.title}</H1><Lead>{X.intro}</Lead></View>
      {question && (
        <Card>
          <H2>{X.question.title}</H2>
          <T small>{X.question.text}</T>
          {missingLines(question).map((l) => <T key={l} bold>{l}</T>)}
          <T muted small>{X.question.restoreHelp}</T>
          <Row>
            <Btn disabled={!!job} onPress={() => answer("restore")}>{X.question.restore}</Btn>
            <Btn kind="ghost" danger disabled={!!job} onPress={() => answer("delete")}>{X.question.remove}</Btn>
          </Row>
        </Card>
      )}
      {s.newCodeNeeded && (
        <Card>
          <H2>{X.recovery.elsewhereTitle}</H2>
          <T style={{ marginBottom: 8 }}>{X.recovery.elsewhere}</T>
          <Row>
            <Btn kind="ghost" disabled={!!job} onPress={() => act("mine", () => client.codeIsMine())}>{X.recovery.mine}</Btn>
            <Btn kind="ghost" danger disabled={!!job} onPress={() => lockOut([])}>{X.recovery.notMine}</Btn>
          </Row>
        </Card>
      )}
      {code && (
        <Card>
          <H2>{X.recovery.title}</H2>
          <T bold>{X.recovery.show}</T>
          <Quote><Code>{code}</Code></Quote>
          <T muted small style={{ marginVertical: 8 }}>{X.recovery.warning}</T>
          <Btn disabled={!!job} onPress={async () => {
            if (!(await ask(X.recovery.writtenTitle, X.recovery.writtenText, X.recovery.writtenYes, false))) return;
            await act("written", async () => { await client.codeWritten(); setCode(undefined); await now(); });
          }}>{X.recovery.written}</Btn>
        </Card>
      )}
      {(stolen || s.unfinished === "restart") && !code && (
        <Card>
          <H2>{X.restart.title}</H2>
          <T>{X.restart.steps}</T>
          <T muted small style={{ marginBottom: 8 }}>{X.restart.help}</T>
          <Row>
            <Btn kind="ghost" danger disabled={!!job} onPress={restart}>{X.restart.button}</Btn>
            <Btn kind="quiet" disabled={!!job} onPress={() => setStolen(false)}>{X.restart.later}</Btn>
          </Row>
        </Card>
      )}
      <Card>
        <T bold alert>{s.syncing ? X.sync.running : lastSyncedLine(s)}</T>
        {!s.syncing && !notes.length && s.lastSynced && !question && <T muted small>{X.sync.allSent}</T>}
        {notes.map((n) => <T key={n} small>{n}</T>)}
        <Row style={{ marginTop: 8 }}><Btn disabled={s.syncing || !!job} onPress={() => run("sync", now)}>{X.sync.now}</Btn></Row>
      </Card>
      {conflicts.length > 0 && (
        <Card>
          <H2>{X.conflicts.title}</H2>
          <T muted small>{X.conflicts.text}</T>
          <Rows total={conflicts.length} shown={shown} onMore={() => setShown(shown + PAGE)}>
            {conflicts.slice(0, shown).map((c, i) => <Lost key={i} c={c} />)}
          </Rows>
          <Btn kind="quiet" disabled={!!job} onPress={() => act("seen", async () => { await client.conflictsSeen(); setConflicts([]); await now(); })}>{X.conflicts.seen}</Btn>
        </Card>
      )}
      <Card>
        <H2>{X.devices.title}</H2>
        {noList && <><Problem>{X.devices.noList}</Problem><Btn kind="quiet" onPress={() => void load()}>{X.devices.again}</Btn></>}
        {!!devices?.length && (
          <Items>
            {devices.map((d) => (
              <View key={d.id} style={{ paddingVertical: 8 }}>
                <Row between><View style={{ flexShrink: 1 }}><Any bold>{d.name}</Any></View>{d.current && <Tag tone="ok">{X.devices.current}</Tag>}</Row>
                <T muted small>{lastSeenLine(d.lastSeen)}</T>
                {d.role === "words" && <T muted small>{X.devices.onlyWords}</T>}
                {!d.current && (
                  <Row>
                    <Btn kind="quiet" danger disabled={!!job} label={`${X.devices.remove}: ${d.name}`} onPress={async () => {
                      if (await ask(removeTitle(d.name), X.devices.removeText, X.devices.removeYes)) await act("remove", async () => { setDevices(await client.removeDevice(d.id)); setMsg(X.devices.removed); });
                    }}>{X.devices.remove}</Btn>
                    <Btn kind="quiet" danger disabled={!!job} label={`${X.devices.lockOut}: ${d.name}`} onPress={async () => {
                      if (await ask(removeTitle(d.name), X.devices.lockOutText, X.devices.lockOutYes)) await lockOut([d.id]);
                    }}>{X.devices.lockOut}</Btn>
                  </Row>
                )}
              </View>
            ))}
          </Items>
        )}
        {invite ? (
          <View style={{ gap: 8 }}>
            <T small>{X.devices.inviteHelp}</T>
            <Quote><Code>{invite.code}</Code></Quote>
            <T muted small>{X.devices.inviteWarning}</T>
            <Btn kind="quiet" onPress={() => { setInvite(undefined); void load(); }}>{X.devices.close}</Btn>
          </View>
        ) : <Btn kind="ghost" disabled={!!job} onPress={makeInvite}>{X.devices.add}</Btn>}
        <Btn kind="quiet" disabled={!!job} onPress={newCode}>{X.recovery.makeNew}</Btn>
      </Card>
      <Card>
        <T muted small style={{ marginBottom: 8 }}>{X.limits}</T>
        <Btn kind="ghost" danger disabled={!!job} onPress={async () => {
          if (!(await ask(X.disconnect.title, `${X.disconnect.text}${s.codeToWrite ? `\n${X.disconnect.codeFirst}` : ""}`, X.disconnect.yes))) return;
          await act("off", async () => { await client.disconnect(); setDevices(undefined); setInvite(undefined); });
        }}>{X.disconnect.button}</Btn>
      </Card>
    </Screen>
  );
}

/** Large, and it can be selected to copy it. */
const Code = ({ children }: { children: string }) => <En bold selectable style={{ fontSize: 20, lineHeight: 32 }}>{children}</En>;

function Lost({ c }: { c: Conflict }) {
  return (
    <View style={{ gap: 4, paddingVertical: 8 }}>
      <T bold small>{conflictLabel(c)}</T>
      <T muted small>{X.conflicts.dropped}</T>
      <Any selectable>{conflictText(c.dropped)}</Any>
      <T muted small>{X.conflicts.kept}</T>
      {c.reason === "deleted" ? <T small>{X.conflicts.deleted}</T> : <Any selectable>{conflictText(c.kept)}</Any>}
    </View>
  );
}
