import Ionicons from "@expo/vector-icons/Ionicons";
import { Tabs } from "expo-router/js-tabs";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { C } from "@/ui";

const TABS = [
  { name: "index", title: "امروز", icon: "today-outline" },
  { name: "practice", title: "تمرین", icon: "create-outline" },
  { name: "review", title: "مرور", icon: "albums-outline" },
  { name: "words", title: "واژه‌ها", icon: "book-outline" },
  { name: "talk", title: "گفت‌وگو", icon: "chatbubbles-outline" },
] as const;

export default function TabLayout() {
  const { bottom } = useSafeAreaInsets();
  return (
    <Tabs screenOptions={{
      headerShown: false, tabBarActiveTintColor: C.voiceDark, tabBarInactiveTintColor: C.muted, tabBarHideOnKeyboard: true,
      tabBarLabelStyle: { fontFamily: "Vazirmatn-SemiBold", fontSize: 12, lineHeight: 20 },
      tabBarStyle: { backgroundColor: C.white, borderTopColor: C.line, height: 64 + bottom, paddingTop: 4 },
    }}>
      {TABS.map((t) => (
        <Tabs.Screen key={t.name} name={t.name} options={{
          title: t.title, tabBarIcon: ({ color, size }) => <Ionicons name={t.icon} color={color as string} size={size} />,
        }} />
      ))}
    </Tabs>
  );
}
