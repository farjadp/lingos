"use client";

import { CONTENT_SCHEMAS, fa, uid, type ContentKind } from "@lingos/core";
import { useRouter } from "next/navigation";
import { useEffect, useId, useState } from "react";
import { deleteAction, saveAction } from "@/app/admin/actions";
import CsvImport from "./CsvImport";
import { blank, clean, FIELDS, type Data, type Field } from "./fields";

type Status = "draft" | "published";
type Errors = Record<string, string>;

function Input({ f, value, path, errors, onChange }: {
  f: Field; value: unknown; path: string; errors: Errors; onChange: (v: unknown) => void;
}) {
  const id = useId();
  const error = errors[path];
  if (f.type === "group")
    return (
      <fieldset className="card">
        <legend>{f.label}</legend>
        <Fields fields={f.fields} data={(value ?? {}) as Data} path={`${path}.`} errors={errors} onChange={onChange} />
      </fieldset>
    );
  if (f.type === "list") {
    const items = (value ?? []) as Data[];
    const set = (i: number, d: Data) => onChange(items.map((x, j) => (j === i ? d : x)));
    const move = (i: number, by: number) => {
      const next = [...items];
      [next[i], next[i + by]] = [next[i + by], next[i]];
      onChange(next);
    };
    return (
      <fieldset className="card">
        <legend>{f.label}{items.length > 0 && ` (${fa(items.length)})`}</legend>
        {f.help && <p className="muted small">{f.help}</p>}
        {error && <p className="error">{error}</p>}
        {items.map((item, i) => (
          <div key={(item.id as string) ?? i} className="item">
            <div className="row between">
              <b>{f.one} {fa(i + 1)}</b>
              <div className="row">
                <button type="button" className="btn quiet" disabled={i === 0} onClick={() => move(i, -1)} aria-label={`بالا بردن ${f.one} ${fa(i + 1)}`}>↑</button>
                <button type="button" className="btn quiet" disabled={i === items.length - 1} onClick={() => move(i, 1)} aria-label={`پایین بردن ${f.one} ${fa(i + 1)}`}>↓</button>
                <button type="button" className="btn quiet danger" onClick={() => onChange(items.filter((_, j) => j !== i))}>حذف</button>
              </div>
            </div>
            <Fields fields={f.fields} data={item} path={`${path}.${i}.`} errors={errors} onChange={(d) => set(i, d as Data)} />
          </div>
        ))}
        <button
          type="button"
          className="btn ghost"
          onClick={() => onChange([...items, { ...(f.ids ? { id: uid().slice(0, 8) } : {}), ...blank(f.fields) }])}
        >
          اضافه کردن {f.one}
        </button>
      </fieldset>
    );
  }
  if (f.type === "check")
    return (
      <label className="field row">
        <input type="checkbox" checked={value === true} onChange={(e) => onChange(e.target.checked)} />
        {f.label}
      </label>
    );
  const common = {
    id,
    "aria-invalid": error ? true : undefined,
    "aria-describedby": error || f.help ? `${id}-note` : undefined,
    ...(f.en ? { dir: "ltr", lang: "en", className: "en" } : { dir: "auto" }),
  };
  return (
    <div className="field">
      <label className="label" htmlFor={id}>{f.label}{f.optional && " (اختیاری)"}</label>
      {f.type === "select" ? (
        <select id={id} value={String(value ?? "")} onChange={(e) => onChange(e.target.value)}>
          {!(String(value) in f.options) && <option value={String(value ?? "")}>{String(value ?? "")}</option>}
          {Object.entries(f.options).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
        </select>
      ) : f.type === "area" ? (
        <textarea {...common} value={String(value ?? "")} onChange={(e) => onChange(e.target.value)} />
      ) : f.type === "lines" ? (
        <textarea {...common} value={((value ?? []) as string[]).join("\n")} onChange={(e) => onChange(e.target.value.split("\n"))} />
      ) : (
        <input type="text" {...common} value={String(value ?? "")} onChange={(e) => onChange(e.target.value)} />
      )}
      {(error || f.help) && <p id={`${id}-note`} className={error ? "error" : "muted small"}>{error ?? f.help}</p>}
    </div>
  );
}

function Fields({ fields, data, path, errors, onChange }: {
  fields: Field[]; data: Data; path: string; errors: Errors; onChange: (v: unknown) => void;
}) {
  return fields.map((f) => (
    <Input key={f.name} f={f} value={data[f.name]} path={`${path}${f.name}`} errors={errors}
      onChange={(v) => onChange({ ...data, [f.name]: v })} />
  ));
}

function check(kind: ContentKind, data: Data): Errors {
  const p = CONTENT_SCHEMAS[kind].safeParse(data);
  if (p.success) return {};
  // A problem inside "fa.0" is shown on the "fa" box.
  return Object.fromEntries(p.error.issues.flatMap((i) => {
    const path = i.path.join(".");
    return [[path.replace(/\.\d+$/, ""), i.message], [path, i.message]];
  }));
}

export default function ContentForm({ kind, id, version, status, initial, titles = [], back }: {
  /** Words that are already there, to warn about a second copy. */
  titles?: string[]; back?: string;
  kind: ContentKind; id?: string; version?: number; status: Status; initial?: Data;
}) {
  const router = useRouter();
  const fields = FIELDS[kind];
  const [data, setData] = useState<Data>(() => ({ ...blank(fields), ...initial }));
  /** After a failed save the form is checked on every change, so a fixed field turns clean at once. */
  const [strict, setStrict] = useState(false);
  const errors = strict ? check(kind, clean(fields, data)) : {};
  const [note, setNote] = useState("");
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  const change = (d: unknown) => {
    setData(d as Data);
    setDirty(true);
    setNote("");
  };

  async function save(next: Status, another = false) {
    setBusy(true);
    setNote("");
    try {
      const r = await saveAction({ id, kind, version, status: next, data: clean(fields, data) });
      if (r.ok) {
        setDirty(false);
        setStrict(false);
        setNote("ذخیره شد.");
        if (another) {
          // The next word is often about the same topic.
          setData({ ...blank(fields), ...(data.topic ? { topic: data.topic } : {}) });
          setNote(`«${String(data.headword ?? data.name ?? data.title ?? "مورد")}» ذخیره شد. بعدی را بنویس.`);
          window.scrollTo(0, 0);
        } else if (id) router.refresh();
        else router.replace(`/admin/content/${kind}/${r.id}`);
      } else if (r.reason === "invalid") {
        setStrict(true);
        setNote(`ذخیره نشد. ${fa(r.errors.length)} بخش را درست کن.`);
      } else if (r.reason === "conflict") {
        setNote("ذخیره نشد. این مورد در پنجرهٔ دیگری تغییر کرده است. متن خودت را کپی کن و صفحه را تازه کن.");
      } else setNote("این مورد دیگر وجود ندارد.");
    } catch {
      setNote("ذخیره نشد. اتصال یا ورودت قطع شده است. متن همین‌جا مانده است.");
    }
    setBusy(false);
  }

  async function remove() {
    if (!id || !confirm("حذف شود؟ از تاریخچه می‌توانی برش گردانی.")) return;
    setBusy(true);
    await deleteAction(id);
    router.replace(back ?? `/admin/content/${kind}`);
  }

  const twin = !id && kind === "word" && titles.includes(String(data.headword ?? "").trim().toLowerCase());

  return (
    <form onSubmit={(e) => { e.preventDefault(); save(status); }} className="section-sm">
      {twin && <p className="notice small" role="alert">این کلمه از قبل در واژه‌نامه هست. اگر معنی دیگری دارد ادامه بده.</p>}
      <Fields fields={fields} data={data} path="" errors={errors} onChange={change} />
      {kind === "deck" && (
        <CsvImport
          existing={(data.cards as { front: string; back: string }[]) ?? []}
          onAdd={(cards) => change({ ...data, cards: [...((data.cards as Data[]) ?? []), ...cards.map((c) => ({ id: uid().slice(0, 8), ...c }))] })}
        />
      )}
      <div className="savebar">
        <div className="row">
          {status === "published" ? (
            <>
              <button className="btn" disabled={busy}>ذخیره و انتشار</button>
              <button type="button" className="btn ghost" disabled={busy} onClick={() => save("draft")}>برداشتن از انتشار</button>
            </>
          ) : (
            <>
              <button type="button" className="btn" disabled={busy} onClick={() => save("published")}>انتشار</button>
              <button className="btn ghost" disabled={busy}>ذخیرهٔ پیش‌نویس</button>
              {!id && <button type="button" className="btn ghost" disabled={busy} onClick={() => save("published", true)}>انتشار و بعدی</button>}
            </>
          )}
          {id && <button type="button" className="btn quiet danger" disabled={busy} onClick={remove}>حذف</button>}
        </div>
        <span role="status" className="small">{note || (dirty ? "تغییر ذخیره‌نشده داری." : "")}</span>
      </div>
    </form>
  );
}
