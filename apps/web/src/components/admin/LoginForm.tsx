"use client";

import { useActionState } from "react";
import { loginAction } from "@/app/admin/actions";

export default function LoginForm() {
  const [error, action, busy] = useActionState(loginAction, "");
  return (
    <form action={action} className="card">
      <div className="field">
        <label className="label" htmlFor="password">رمز</label>
        <input id="password" name="password" type="password" autoComplete="current-password" required autoFocus dir="ltr" />
      </div>
      {error && <p className="error" role="alert">{error}</p>}
      <button className="btn" disabled={busy}>{busy ? "کمی صبر کن…" : "ورود"}</button>
    </form>
  );
}
