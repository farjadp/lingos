/** The few parts of Cloudflare's runtime that are used here. */
declare module "cloudflare:workers" {
  type Value = string | number | null | ArrayBuffer;
  export interface State {
    storage: {
      sql: { exec<T = Record<string, Value>>(query: string, ...values: Value[]): { toArray(): T[] }; readonly databaseSize: number };
      /** All or nothing. What is thrown inside comes out, and nothing is saved. */
      transactionSync<T>(run: () => T): T;
    };
  }
  export class DurableObject<E> {
    constructor(state: State, env: E);
    protected ctx: State;
    protected env: E;
  }
}
