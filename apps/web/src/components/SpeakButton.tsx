"use client";

import { Volume2 } from "lucide-react";
import type { PartnerContent } from "@lingos/core";
import { canSpeak, speak } from "@/lib/speech";

export default function SpeakButton({ text, accent, label = "شنیدن" }: {
  text: string; accent?: PartnerContent["accent"]; label?: string;
}) {
  if (!canSpeak()) return null;
  return <button type="button" className="btn quiet" onClick={() => speak(text, accent)}><Volume2 size={18} aria-hidden />{label}</button>;
}
