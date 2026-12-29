/// <reference types="vite/types/importMeta.d.ts" />
import type { ComponentType } from "react";
import Privacy from "./Privacy";

/**
 * Every learner screen, straight from the web app. One file for all, so an open page never needs a file of an older version.
 * Not in main.tsx: Vite moves these imports to the top of their file, above `no-eval`.
 */
const files = import.meta.glob<ComponentType>("../src/app/(learner)/**/page.tsx", { eager: true, import: "default" });
export const screens: Record<string, ComponentType> = { "/privacy": Privacy };
for (const [file, Page] of Object.entries(files)) screens[file.replace(/^.*\(learner\)/, "").replace(/\/page\.tsx$/, "") || "/"] = Page;
