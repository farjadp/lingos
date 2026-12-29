import type { RichAction } from "@lingos/core";

/**
 * Each rich field on the phone is a page of its own. When the learner leaves it, that page still thinks its field has
 * the cursor, so coming back would say nothing and the tools would stay on the other field. It must let go first.
 */
export function moved<N extends string>(boxes: Partial<Record<N, { current: { act: (a: RichAction) => unknown } | null }>>, from: string, to: string) {
  if (from !== to) boxes[from as N]?.current?.act("blur");
}
