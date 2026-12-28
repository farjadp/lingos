/** How long a card takes to leave. Nothing moves, and nothing waits, when the learner asked for less motion. */
export const exitTime = () =>
  new Promise<void>((done) => (matchMedia("(prefers-reduced-motion: reduce)").matches ? done() : setTimeout(done, 180)));
