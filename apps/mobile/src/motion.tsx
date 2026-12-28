import { useEffect, useState, type ReactNode } from "react";
import { AccessibilityInfo, Animated, Easing, Platform, StyleSheet } from "react-native";

/** Movement for cards. Nothing moves when the phone asks for less motion. */
const native = Platform.OS !== "web";
let still = false;
AccessibilityInfo.isReduceMotionEnabled().then((v) => (still = v), () => {});
AccessibilityInfo.addEventListener("reduceMotionChanged", (v) => (still = v));

const play = (v: Animated.Value, toValue: number, duration: number) =>
  Animated.timing(v, { toValue, duration: still ? 0 : duration, easing: Easing.out(Easing.cubic), useNativeDriver: native }).start();

export type Way = "good" | "again";
export const EXIT = 180;
export const exitTime = () => new Promise<void>((done) => (still ? done() : setTimeout(done, EXIT)));

/** Comes in from the side, and leaves to one side or the other. Give it the card's id as its key. */
export function Deal({ leave, children }: { leave?: Way; children: ReactNode }) {
  const [inside] = useState(() => new Animated.Value(still ? 1 : 0));
  const [out] = useState(() => new Animated.Value(0));
  useEffect(() => play(inside, 1, 260), [inside]);
  useEffect(() => play(out, leave ? (leave === "good" ? 1 : -1) : 0, leave ? EXIT : 0), [leave, out]);
  return (
    <Animated.View style={{
      opacity: Animated.multiply(inside, out.interpolate({ inputRange: [-1, 0, 1], outputRange: [0, 1, 0] })),
      transform: [
        { translateX: Animated.add(inside.interpolate({ inputRange: [0, 1], outputRange: [-48, 0] }), out.interpolate({ inputRange: [-1, 1], outputRange: [-160, 160] })) },
        { rotate: out.interpolate({ inputRange: [-1, 1], outputRange: ["-5deg", "5deg"] }) },
      ],
    }}>{children}</Animated.View>
  );
}

/** The answer is on the back of the card. It is not drawn before the learner asks for it. */
export function Flip({ open, front, back }: { open: boolean; front: ReactNode; back: ReactNode }) {
  const [turn] = useState(() => new Animated.Value(0));
  useEffect(() => play(turn, open ? 1 : 0, 420), [open, turn]);
  const side = (from: string, to: string, seen: number[]) => ({
    opacity: turn.interpolate({ inputRange: [0, 0.49, 0.5, 1], outputRange: seen }),
    transform: [{ perspective: 1200 }, { rotateY: turn.interpolate({ inputRange: [0, 1], outputRange: [from, to] }) }],
  });
  return (
    <>
      <Animated.View aria-hidden={open} style={[side("0deg", "180deg", [1, 1, 0, 0]), open && { ...StyleSheet.absoluteFill, pointerEvents: "none" }]}>{front}</Animated.View>
      {open && <Animated.View style={side("-180deg", "0deg", [0, 0, 1, 1])}>{back}</Animated.View>}
    </>
  );
}

/** Rows of a list appear one after another. */
export function Rise({ order = 0, children }: { order?: number; children: ReactNode }) {
  const [v] = useState(() => new Animated.Value(still ? 1 : 0));
  useEffect(() => {
    const t = setTimeout(() => play(v, 1, 320), order * 60);
    return () => clearTimeout(t);
  }, [v, order]);
  return <Animated.View style={{ opacity: v, transform: [{ translateY: v.interpolate({ inputRange: [0, 1], outputRange: [10, 0] }) }] }}>{children}</Animated.View>;
}
