import { Inter_400Regular } from "@expo-google-fonts/inter/400Regular";
import { Inter_700Bold } from "@expo-google-fonts/inter/700Bold";
import { Vazirmatn_400Regular } from "@expo-google-fonts/vazirmatn/400Regular";
import { Vazirmatn_600SemiBold } from "@expo-google-fonts/vazirmatn/600SemiBold";
import { Vazirmatn_700Bold } from "@expo-google-fonts/vazirmatn/700Bold";
import { Vazirmatn_800ExtraBold } from "@expo-google-fonts/vazirmatn/800ExtraBold";
import { useFonts } from "expo-font";
import { Stack } from "expo-router";
import * as Splash from "expo-splash-screen";
import { useEffect } from "react";
import { Platform, View } from "react-native";
import { AppProvider } from "@/lib/app";
import { SyncProvider } from "@/lib/sync";
import { C, H1, T } from "@/ui";

Splash.preventAutoHideAsync().catch(() => {});
if (Platform.OS === "web") {
  document.documentElement.dir = "rtl";
  document.documentElement.lang = "fa";
}

function Hide() {
  useEffect(() => void Splash.hideAsync().catch(() => {}), []);
  return null;
}

export default function Layout() {
  // If a font fails to load, the app opens with the phone's own font.
  const [ready, fontError] = useFonts({
    Vazirmatn: Vazirmatn_400Regular, "Vazirmatn-SemiBold": Vazirmatn_600SemiBold, "Vazirmatn-Bold": Vazirmatn_700Bold,
    "Vazirmatn-ExtraBold": Vazirmatn_800ExtraBold, Inter: Inter_400Regular, "Inter-Bold": Inter_700Bold,
  });
  if (!ready && !fontError) return null;
  return (
    <AppProvider loading={null} failed={
      <View style={{ flex: 1, justifyContent: "center", padding: 24, backgroundColor: C.paper }}>
        <Hide />
        <H1>داده‌ها باز نشد</H1>
        <T>چیزی پاک نشده است. برنامه را ببند و دوباره باز کن. اگر باز هم نشد، فضای خالی گوشی را بررسی کن.</T>
      </View>
    }>
      <Hide />
      <SyncProvider>
        <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: C.paper } }} />
      </SyncProvider>
    </AppProvider>
  );
}
