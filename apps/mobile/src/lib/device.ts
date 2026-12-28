import type { PartnerContent } from "@lingos/core";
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

// The server address and its key stay in the phone's secure storage. They never go into a backup.
export interface Connection { address: string; key: string }
const SLOT = "lingos-connection";
export async function loadConnection(): Promise<Connection | null> {
  try {
    const raw = web ? localStorage.getItem(SLOT) : await SecureStore.getItemAsync(SLOT);
    return raw ? (JSON.parse(raw) as Connection) : null;
  } catch {
    return null;
  }
}
export async function saveConnection(c: Connection | null) {
  if (web) return c ? localStorage.setItem(SLOT, JSON.stringify(c)) : localStorage.removeItem(SLOT);
  if (c) await SecureStore.setItemAsync(SLOT, JSON.stringify(c));
  else await SecureStore.deleteItemAsync(SLOT);
}

const LANG = { US: "en-US", UK: "en-GB", AU: "en-AU" } as const;
/** A voice from the phone. Nothing is sent by LingOS. */
export function speak(text: string, accent: PartnerContent["accent"] = "US", rate = 0.95) {
  Speech.stop();
  Speech.speak(text, { language: LANG[accent], rate });
}

export function ask(title: string, text: string, yes: string): Promise<boolean> {
  if (web) return Promise.resolve(window.confirm(`${title}\n${text}`));
  return new Promise((done) =>
    Alert.alert(title, text, [
      { text: "نه", style: "cancel", onPress: () => done(false) },
      { text: yes, style: "destructive", onPress: () => done(true) },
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

/** The recording as a data URL. The file on the phone is removed at once. */
export async function readRecording(uri: string): Promise<string> {
  if (web) {
    const b = await (await fetch(uri)).blob();
    URL.revokeObjectURL(uri);
    return new Promise((done, fail) => {
      const r = new FileReader();
      r.onload = () => done(String(r.result).replace(/^data:([^;,]+)[^,]*,/, "data:$1;base64,"));
      r.onerror = fail;
      r.readAsDataURL(b);
    });
  }
  const f = new File(uri);
  const data = await f.base64();
  remove(uri);
  return `data:audio/m4a;base64,${data}`;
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
