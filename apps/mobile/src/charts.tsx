import { dayName, fa, type DayCount } from "@lingos/core";
import { useState } from "react";
import { Pressable, View } from "react-native";
import { C, Card, H2, Row, T } from "./ui";

/** One green ramp for every chart, from light to dark. Red stays for the mark and recording. */
const G = { 0: "#D5E6DB", 1: "#7DB894", 2: "#46895F", 3: "#1D5B34" };
const H = 120;

/** One column a day. Time goes from right to left, like the text. Tap a day to read it. */
export function Days({ title, unit, data, today, empty, future }: {
  title: string; unit: string; data: DayCount[]; today: number; empty: string; future?: boolean;
}) {
  const [at, setAt] = useState<number | null>(null);
  const max = Math.max(...data.map((d) => d.n));
  const top = data.findIndex((d) => d.n === max);
  const total = data.reduce((n, d) => n + d.n, 0);
  const name = (i: number) => (i === today ? "امروز" : i === today - 1 ? "دیروز" : i === today + 1 ? "فردا" : i < today ? `${dayName(data[i].date)}، ${fa(today - i)} روز پیش` : dayName(data[i].date));
  return (
    <Card>
      <H2>{title}</H2>
      <T muted small>{at === null ? `${fa(total)} ${unit} در ${fa(data.length)} روز` : `${name(at)}: ${fa(data[at].n)} ${unit}`}</T>
      {max === 0 ? <T muted>{empty}</T> : (
        <View style={{ flexDirection: "row", marginTop: 12 }}>
          {data.map((d, i) => (
            <Pressable key={d.date} accessibilityRole="button" accessibilityLabel={`${name(i)}: ${fa(d.n)} ${unit}`} onPress={() => setAt(at === i ? null : i)} style={{ flex: 1 }}>
              <View style={{ height: H + 24, justifyContent: "flex-end", alignItems: "center", borderBottomWidth: 1, borderBottomColor: C.line }}>
                {i === top && <T bold small center style={{ fontSize: 13, lineHeight: 22 }}>{fa(d.n)}</T>}
                {d.n > 0 && <View style={{ width: "68%", maxWidth: 24, height: Math.max(4, (d.n / max) * H), backgroundColor: G[future ? 2 : 3], borderTopLeftRadius: 4, borderTopRightRadius: 4, opacity: at === null || at === i ? 1 : 0.45 }} />}
              </View>
              {/* Seven days have room for a letter each. Fourteen only mark today. */}
              {data.length <= 7 && <T muted center style={{ fontSize: 12, lineHeight: 24 }}>{i === today ? "امروز" : dayName(d.date)[0]}</T>}
            </Pressable>
          ))}
        </View>
      )}
      {max > 0 && data.length > 7 && <Row between><T muted style={{ fontSize: 12, lineHeight: 24 }}>{fa(data.length)} روز پیش</T><T muted style={{ fontSize: 12, lineHeight: 24 }}>امروز</T></Row>}
    </Card>
  );
}

/** One whole in parts. The legend carries every number. */
export function Parts({ title, unit, parts }: { title: string; unit: string; parts: { label: string; n: number; tone: 1 | 2 | 3 }[] }) {
  const total = parts.reduce((n, p) => n + p.n, 0);
  return (
    <Card>
      <H2>{title}</H2>
      <T muted small>{fa(total)} {unit}</T>
      {total > 0 && (
        <View style={{ flexDirection: "row", gap: 2, height: 16, marginVertical: 12 }}>
          {parts.filter((p) => p.n > 0).map((p) => <View key={p.label} style={{ flexGrow: p.n, flexBasis: 4, borderRadius: 4, backgroundColor: G[p.tone] }} />)}
        </View>
      )}
      {parts.map((p) => (
        <Row key={p.label}><View style={{ width: 12, height: 12, borderRadius: 4, backgroundColor: G[p.tone] }} /><T small>{p.label}</T><T small bold>{fa(p.n)}</T></Row>
      ))}
    </Card>
  );
}

/** Names with a bar each, longest first. */
export function Ranks({ title, rows }: { title: string; rows: { key: string; label: string; n: number }[] }) {
  const max = Math.max(1, ...rows.map((r) => r.n));
  return (
    <Card>
      <H2>{title}</H2>
      {rows.map((r) => (
        <View key={r.key} style={{ marginTop: 8 }}>
          <T small>{r.label}</T>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
            <View style={{ width: `${(r.n / max) * 85}%`, height: 12, borderRadius: 4, backgroundColor: G[3] }} /><T small bold>{fa(r.n)}</T>
          </View>
        </View>
      ))}
    </Card>
  );
}

/** A share of a whole, with the count in words. */
export function Meter({ label, n, of, none }: { label: string; n: number; of: number; none: string }) {
  return (
    <Card>
      <T muted small>{label}</T>
      {of === 0 ? <T>{none}</T> : (
        <>
          <T bold style={{ fontSize: 28, lineHeight: 44 }}>{fa(n)} از {fa(of)}</T>
          <View style={{ height: 8, borderRadius: 4, backgroundColor: G[0], overflow: "hidden", flexDirection: "row" }}>
            <View style={{ width: `${(n / of) * 100}%`, backgroundColor: G[3], borderRadius: 4 }} />
          </View>
        </>
      )}
    </Card>
  );
}
