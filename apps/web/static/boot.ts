import { broken, startWithNewest } from "./start";

if (!(await startWithNewest())) {
  try {
    await import("./main");
  } catch (e) {
    console.error(e);
    broken();
  }
}
