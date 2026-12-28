import type { ContentKind } from "@lingos/core";
import { BookOpen, Briefcase, Layers, Megaphone, Users, type LucideIcon } from "lucide-react";

export const KIND_ICON: Record<ContentKind, LucideIcon> = { situation: Briefcase, deck: Layers, word: BookOpen, intent: Megaphone, partner: Users };
