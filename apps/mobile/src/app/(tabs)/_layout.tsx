import { Tabs } from "expo-router/js-tabs";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { BookOpen, House, Layers, MessagesSquare, PencilLine } from "@/icons";
import { C } from "@/ui";

const TABS = [
  { name: "index", title: "امروز", Icon: House },
  { name: "practice", title: "تمرین", Icon: PencilLine },
  { name: "review", title: "مرور", Icon: Layers },
  { name: "words", title: "واژه‌ها", Icon: BookOpen },
  { name: "talk", title: "گفت‌وگو", Icon: MessagesSquare },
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
          title: t.title, tabBarIcon: ({ color, size }) => <t.Icon color={color as string} size={size} strokeWidth={1.75} />,
        }} />
      ))}
    </Tabs>
  );
}
