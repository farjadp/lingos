import { MAX_VOICE_SECONDS, type AiService, type VoiceLang } from "@lingos/core";
import { requestRecordingPermissionsAsync, RecordingPresets, setAudioModeAsync, useAudioRecorder } from "expo-audio";
import { useCallback, useEffect, useRef, useState } from "react";
import { Pressable } from "react-native";
import { LoaderCircle, Mic as MicIcon, Square } from "./icons";
import { messageOf, useAi, useApp, useConsent } from "./lib/app";
import { readRecording } from "./lib/device";

export type MicState = { state: "" | "on" | "busy"; error: string };
const QUIET: MicState = { state: "", error: "" };
/** One channel and a lower rate are enough for speech: two minutes stay under one megabyte. */
const SPEECH = { ...RecordingPresets.HIGH_QUALITY, numberOfChannels: 1, bitRate: 64000 };

/** Lives only while recording, so a page with ten fields does not open ten recorders. */
export function Recorder({ stopping, onDone, onFail }: { stopping: boolean; onDone: (uri: string) => void; onFail: (m: string) => void }) {
  const r = useAudioRecorder(SPEECH);
  const ready = useRef<Promise<boolean> | null>(null);
  const ended = useRef(false);
  const end = useCallback(async () => {
    if (ended.current) return;
    ended.current = true;
    try {
      if (!(await ready.current)) return;
      await r.stop();
      await setAudioModeAsync({ allowsRecording: false });
      if (!r.uri) throw new Error();
      onDone(r.uri);
    } catch {
      onFail("ضبط صدا انجام نشد. دوباره امتحان کن یا بنویس.");
    }
  }, [r, onDone, onFail]);
  useEffect(() => {
    // The ref keeps one start, even when React runs the effect twice.
    ready.current ??= (async () => {
      try {
        if (!(await requestRecordingPermissionsAsync()).granted) {
          onFail("اجازهٔ میکروفن داده نشد. از تنظیمات گوشی فعالش کن یا بنویس.");
          return false;
        }
        await setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true });
        await r.prepareToRecordAsync();
        r.record();
        return true;
      } catch {
        onFail("میکروفن باز نشد. دوباره امتحان کن یا بنویس.");
        return false;
      }
    })();
    const timer = setTimeout(end, MAX_VOICE_SECONDS * 1000);
    return () => clearTimeout(timer);
  }, [r, end, onFail]);
  useEffect(() => {
    if (stopping) end();
  }, [stopping, end]);
  return null;
}

/** Records, sends the sound to the learner's own server and gives back text. Nothing is sent before the second tap. */
export function Mic({ lang, color, small, onText, onState }: { lang: VoiceLang; color: string; small?: boolean; onText: (t: string) => void; onState: (s: MicState) => void }) {
  const { connection } = useApp();
  const ai = useAi();
  const consent = useConsent();
  const service = useRef<AiService | undefined>(undefined);
  const asking = useRef(false);
  const [state, setState] = useState<"" | "on" | "stopping" | "busy">("");
  const latest = useRef({ onText, onState, ai });
  const gone = useRef(false);
  useEffect(() => void (latest.current = { onText, onState, ai }));
  useEffect(() => {
    gone.current = false;
    return () => void (gone.current = true);
  }, []);
  const say = useCallback((s: typeof state, error = "") => {
    if (gone.current) return;
    setState(s);
    latest.current.onState({ state: s === "stopping" ? "busy" : s, error });
  }, []);
  const fail = useCallback((m: string) => say("", m), [say]);
  const done = useCallback(async (uri: string) => {
    say("busy");
    try {
      const audio = await readRecording(uri);
      const { text } = await latest.current.ai("transcribe", { audio, lang }, service.current);
      if (gone.current) return;
      if (text.trim()) latest.current.onText(text.trim());
      say("", text.trim() ? "" : "صدایی شنیده نشد. دوباره امتحان کن.");
    } catch (e) {
      say("", messageOf(e));
    }
  }, [lang, say]);

  // Asked before the recording, so nobody speaks for a minute and then says no.
  const start = async () => {
    if (asking.current) return;
    if (!connection) return fail("برای تبدیل صدا به متن، اول از «تنظیمات و داده» به سرور وصل شو. تا آن وقت میکروفن خود کیبورد کار می‌کند.");
    asking.current = true;
    try {
      service.current = await consent("transcribe");
      say("on");
    } catch (e) {
      fail(messageOf(e));
    } finally {
      asking.current = false;
    }
  };

  const on = state === "on";
  const busy = state === "busy" || state === "stopping";
  return (
    <>
      <Pressable accessibilityRole="button" disabled={busy} hitSlop={small ? 4 : 0}
        accessibilityLabel={on ? "پایان ضبط" : lang === "fa" ? "با صدا بگو، فارسی" : "با صدا بگو، انگلیسی"}
        onPress={() => on ? say("stopping") : start()}
        style={({ pressed }) => ({
          width: small ? 36 : 48, height: small ? 36 : 48, borderRadius: small ? 8 : 12, alignItems: "center", justifyContent: "center", opacity: pressed || busy ? 0.6 : 1,
          backgroundColor: on ? "#FC2A00" : "transparent",
        })}>
        {busy ? <LoaderCircle size={small ? 18 : 22} color={color} /> : on ? <Square size={small ? 14 : 18} color="#080808" fill="#080808" /> : <MicIcon size={small ? 18 : 22} color={color} />}
      </Pressable>
      {(on || state === "stopping") && <Recorder stopping={state === "stopping"} onDone={done} onFail={fail} />}
    </>
  );
}
export { QUIET };
