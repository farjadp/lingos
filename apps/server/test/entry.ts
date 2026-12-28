/**
 * Only for tests: the real server with a clock that can be moved, and two ways to fail.
 * `x-test-throw` fails as Cloudflare does, before the server's code runs. `x-test-break` fails in the middle of its work.
 */
import worker, { type Env } from "../src/index";
import { Vault as Real } from "../src/vault";

export class Vault extends Real {
  private later = 0;
  private broken: string | null = null;
  protected now() {
    if (this.broken) throw new Error(this.broken);
    return Date.now() + this.later;
  }
  async fetch(req: Request) {
    const error = req.headers.get("x-test-throw");
    if (error) throw new Error(error);
    this.broken = req.headers.get("x-test-break");
    this.later = Number(req.headers.get("x-test-later") ?? this.later);
    return super.fetch(req);
  }
}
export default { fetch: (req: Request, env: Env) => worker.fetch(req, env) };
