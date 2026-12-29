// Some waits in the browser tools have no time limit of their own. Without this, a stuck step runs until CI is cancelled.
import { readFileSync } from "node:fs";

/** E2E_STUCK_MS, when it is a number above 0 that a timer can hold. Anything else would end every run at once. */
const asked = Number(process.env.E2E_STUCK_MS);
const LIMIT = asked >= 1 && asked < 2 ** 31 ? asked : 120_000;

/** Call the result at every check. When no check comes for `limit` ms, name the one that is stuck and end the run. */
export function watch(onStuck, limit = LIMIT) {
  let last = "the start";
  let next = "the first check";
  let timer;
  const arm = () => {
    clearTimeout(timer);
    timer = setTimeout(() => {
      console.log(`STOPPED "${next}" is stuck: no result for ${limit / 1000} s after "${last}"`);
      try {
        onStuck();
      } finally {
        process.exit(1);
      }
    }, limit);
  };
  arm();
  return (name) => {
    last = name;
    // Two callers up: the line of the check itself. The stuck check is the next one in that file.
    const at = /(?:file:\/\/)?(\/[^():]+):(\d+):\d+/.exec(new Error().stack.split("\n")[3] ?? "");
    const rest = at ? readFileSync(decodeURIComponent(at[1]), "utf8").split("\n").slice(Number(at[2])).join("\n") : "";
    next = /\bok\((["'`])(.+?)\1,/.exec(rest)?.[2] ?? "the end";
    arm();
  };
}
