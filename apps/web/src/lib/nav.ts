"use client";

/**
 * Links and navigation for the learner screens. They import from here, never from `next/*`,
 * so the static build can put its own small version in this place.
 */
export { default as Link } from "next/link";
export { usePathname, useRouter, useSearchParams } from "next/navigation";
