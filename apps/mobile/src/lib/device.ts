import type { AiService, OwnAi, PartnerContent, SecretStore } from "@lingos/core";
import { createAudioPlayer, setAudioModeAsync } from "expo-audio";
import { File, Paths } from "expo-file-system";
import { ImageManipulator, SaveFormat } from "expo-image-manipulator";
import * as Picker from "expo-image-picker";
import * as Documents from "expo-document-picker";
import * as SecureStore from "expo-secure-store";
import * as Sharing from "expo-sharing";
import * as Speech from "expo-speech";
import { Alert, Platform } from "react-native";

/** Everything that touches the phone itself. The web branches are only for browser tests. */
const web = Platform.OS === "web";

// The server address and all keys stay in the phone's secure storage. They never go into a backup.
/** `agreed`: the AI services the learner allowed for this server. */
export interface Connection { address: string; key: string; agreed?: AiService[] }
/** The learner's own AI key. `agreed`: they said yes to sending requests to this service. */
export type MyAi = OwnAi & { agreed?: boolean };
const secret = <T,>(slot: string) => ({
  async load(): Promise<T | null> {
    try {
      const raw = web ? localStorage.getItem(slot) : await SecureStore.getItemAsync(slot);
      return raw ? (JSON.parse(raw) as T) : null;
    } catch {
      return null;
    }
  },
  async save(v: T | null) {
    if (web) return v ? localStorage.setItem(slot, JSON.stringify(v)) : localStorage.removeItem(slot);
    // Not copied to another phone, even through a backup of the whole phone.
    try {
      if (v) await SecureStore.setItemAsync(slot, JSON.stringify(v), { keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY });
      else await SecureStore.deleteItemAsync(slot);
    } catch {
      throw new Error("حافظهٔ امن گوشی جواب نداد و چیزی عوض نشد. دوباره امتحان کن.");
    }
  },
});
export const savedConnection = secret<Connection>("lingos-connection");
export const savedAi = secret<MyAi>("lingos-ai");

const SYNC = "lingos-sync";
/**
 * The key and the token of sync, as one text. An error here must stay an error: "no answer" is not "no key", or the app
 * would connect again and leave its old place behind. Readable after the first unlock, so that a sync that is running
 * when the phone locks can finish. Not copied to another phone.
 */
export const syncSecrets: SecretStore = {
  read: async () => (web ? localStorage.getItem(SYNC) : await SecureStore.getItemAsync(SYNC)) ?? undefined,
  write: async (text) => {
    if (web) localStorage.setItem(SYNC, text);
    else await SecureStore.setItemAsync(SYNC, text, { keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY });
  },
  clear: async () => {
    if (web) localStorage.removeItem(SYNC);
    else await SecureStore.deleteItemAsync(SYNC);
  },
};

const LANG = { US: "en-US", UK: "en-GB", AU: "en-AU" } as const;
/** A voice from the phone. Nothing is sent by LingOS. */
export function speak(text: string, accent: PartnerContent["accent"] = "US", rate = 0.95) {
  Speech.stop();
  Speech.speak(text, { language: LANG[accent], rate });
}

export function ask(title: string, text: string, yes: string, risky = true): Promise<boolean> {
  if (web) return Promise.resolve(window.confirm(`${title}\n${text}`));
  return new Promise((done) =>
    Alert.alert(title, text, [
      { text: "نه", style: "cancel", onPress: () => done(false) },
      { text: yes, style: risky ? "destructive" : "default", onPress: () => done(true) },
    ], { cancelable: true, onDismiss: () => done(false) }));
}

/**
 * Take or choose a photo. It is made smaller and saved again as JPEG, which also
 * drops the location inside the file. Returns null if the learner cancels.
 */
export async function pickPhoto(from: "camera" | "library", max = 1280): Promise<string | null> {
  if (from === "camera") {
    const p = await Picker.requestCameraPermissionsAsync();
    if (!p.granted) throw new Error("اجازهٔ دوربین داده نشد. از تنظیمات گوشی فعالش کن یا عکس آماده انتخاب کن.");
  }
  const options: Picker.ImagePickerOptions = { mediaTypes: ["images"], quality: 1, exif: false };
  const r = from === "camera" ? await Picker.launchCameraAsync(options) : await Picker.launchImageLibraryAsync(options);
  if (r.canceled) return null;
  const a = r.assets[0];
  try {
    const work = ImageManipulator.manipulate(a.uri);
    if (Math.max(a.width, a.height) > max) work.resize(a.width >= a.height ? { width: max } : { height: max });
    const out = await (await work.renderAsync()).saveAsync({ format: SaveFormat.JPEG, compress: 0.8, base64: true });
    for (const uri of [a.uri, out.uri]) remove(uri);
    if (!out.base64) throw new Error();
    return `data:image/jpeg;base64,${out.base64.replace(/^data:[^,]*,/, "")}`;
  } catch {
    throw new Error("این عکس خوانده نشد. یک عکس دیگر انتخاب کن.");
  }
}
/** Remove our own temporary copy. The photo in the learner's gallery is never touched. */
function remove(uri: string) {
  if (web || !uri.startsWith(Paths.cache.uri)) return;
  try {
    new File(uri).delete();
  } catch {
    // The phone clears its cache by itself.
  }
}

const readBlob = (b: Blob) => new Promise<string>((done, fail) => {
  const r = new FileReader();
  r.onload = () => done(String(r.result).replace(/^data:([^;,]+)[^,]*,/, "data:$1;base64,"));
  r.onerror = fail;
  r.readAsDataURL(b);
});
/** The recording as a data URL. The file on the phone is removed at once. */
export async function readRecording(uri: string): Promise<string> {
  if (web) {
    const b = await (await fetch(uri)).blob();
    URL.revokeObjectURL(uri);
    return readBlob(b);
  }
  const f = new File(uri);
  const data = await f.base64();
  remove(uri);
  return `data:audio/m4a;base64,${data}`;
}

/** A sound this long is still small enough for the backup file. */
const MAX_SOUND = 4_000_000;
/** Phones name the same kind of sound in several ways. Browsers know this one. */
export const soundData = (data: string) => data.replace(/^data:audio\/(x-)?m4a/, "data:audio/mp4");
export async function pickSound(): Promise<string | null> {
  const r = await Documents.getDocumentAsync({ type: "audio/*", copyToCacheDirectory: true });
  if (r.canceled) return null;
  const a = r.assets[0];
  if ((a.size ?? 0) > MAX_SOUND) {
    remove(a.uri);
    throw new Error("این فایل صدا بزرگ است. حداکثر ۴ مگابایت انتخاب کن.");
  }
  if (web) return a.file ? readBlob(a.file) : null;
  try {
    const data = await new File(a.uri).base64();
    const ext = a.name.split(".").pop()?.toLowerCase() ?? "";
    return soundData(`data:${a.mimeType?.startsWith("audio/") ? a.mimeType : `audio/${ext === "mp3" ? "mpeg" : ext || "mp4"}`};base64,${data}`);
  } finally {
    remove(a.uri);
  }
}
/** Plays a data URL. The phone's player needs a file, so there is one while it plays. Returns a way to stop. */
export async function playSound(data: string, onEnd: (ok: boolean) => void): Promise<() => void> {
  let file: File | undefined;
  let ended = false;
  let player: ReturnType<typeof createAudioPlayer> | undefined;
  const end = (ok: boolean) => {
    if (ended) return;
    ended = true;
    player?.remove();
    if (file) remove(file.uri);
    onEnd(ok);
  };
  try {
    Speech.stop();
    if (!web) {
      const [, type, body] = /^data:audio\/([^;,]+)[^,]*,(.*)$/s.exec(data)!;
      file = new File(Paths.cache, `sound-${Date.now()}.${({ mp4: "m4a", mpeg: "mp3", "x-wav": "wav" } as Record<string, string>)[type] ?? type}`);
      file.create({ overwrite: true });
      file.write(body, { encoding: "base64" });
      await setAudioModeAsync({ playsInSilentMode: true, allowsRecording: false });
    }
    player = createAudioPlayer(file?.uri ?? data);
    player.addListener("playbackStatusUpdate", (s) => {
      if (s.didJustFinish) end(true);
      else if (s.error) end(false);
    });
    player.play();
  } catch {
    end(false);
  }
  return () => end(true);
}

export async function shareFile(name: string, text: string) {
  if (web) {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([text], { type: "application/json" }));
    a.download = name;
    a.click();
    return;
  }
  const f = new File(Paths.cache, name);
  f.create({ overwrite: true });
  f.write(text);
  await Sharing.shareAsync(f.uri, { mimeType: "application/json", UTI: "public.json" });
}

export async function openTextFile(): Promise<string | null> {
  const r = await Documents.getDocumentAsync({ type: ["application/json", "text/plain", "application/octet-stream"], copyToCacheDirectory: true });
  if (r.canceled) return null;
  const a = r.assets[0];
  if (web) return a.file ? a.file.text() : null;
  const text = await new File(a.uri).text();
  remove(a.uri);
  return text;
}
