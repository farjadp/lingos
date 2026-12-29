"use client";

import { useState } from "react";
import { getAccessKey, setAccessKey } from "@/lib/ai";
import { useWiped } from "@/lib/wiped";

export default function AccessKey() {
  const [value, setValue] = useState("");
  const [has, setHas] = useState(() => getAccessKey() !== "");
  useWiped(() => { setHas(false); setValue(""); });
  return (
    <section className="card">
      <h2>هوش مصنوعی</h2>
      <p className="muted">
        ترجمه، گفت‌وگو، عکس و بازخورد به «کلید دسترسی» سرور نیاز دارند. {has ? "کلید در این مرورگر ذخیره است." : "هنوز کلیدی وارد نکرده‌ای."} این کلید در فایل پشتیبان نمی‌رود.
      </p>
      <form className="row" onSubmit={(e) => {
        e.preventDefault();
        setAccessKey(value);
        setHas(value.trim() !== "");
        setValue("");
      }}>
        <input type="password" className="en grow" dir="ltr" autoComplete="off" aria-label="کلید دسترسی" value={value} onChange={(e) => setValue(e.target.value)} />
        <button className="btn ghost" disabled={!value.trim()}>ذخیره</button>
        {has && <button type="button" className="btn quiet danger" onClick={() => { setAccessKey(""); setHas(false); }}>پاک کردن کلید</button>}
      </form>
    </section>
  );
}
