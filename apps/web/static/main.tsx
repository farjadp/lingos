import "./no-eval";
import "@fontsource-variable/inter";
import "@fontsource-variable/vazirmatn";
import "@/app/globals.css";
import { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import Shell from "@/components/Shell";
import { Link, usePathname } from "@/lib/nav";
import { screens } from "./screens";
import { keepOffline, startWithNewest, UpdateNotice } from "./update";

function Missing() {
  return (
    <div className="card">
      <h1>این صفحه پیدا نشد</h1>
      <Link className="btn" href="/">رفتن به امروز</Link>
    </div>
  );
}

/** A screen reader hears the name of the new screen. */
function Announce({ path }: { path: string }) {
  const [name, setName] = useState("");
  useEffect(() => {
    const t = setTimeout(() => setName(document.querySelector("main h1")?.textContent ?? ""), 300);
    return () => clearTimeout(t);
  }, [path]);
  return <p className="sr" aria-live="assertive">{name}</p>;
}

function App() {
  const path = usePathname();
  const Page = Object.hasOwn(screens, path) ? screens[path] : Missing;
  return (
    <>
      <Shell><Page key={path} /><UpdateNotice /></Shell>
      <Announce path={path} />
    </>
  );
}

function broken() {
  const box = document.createElement("main");
  box.className = "page";
  document.body.replaceChildren(box);
  createRoot(box).render(
    <div className="card">
      <h1>مشکلی پیش آمد</h1>
      <p>چیزهایی که ذخیره کرده‌ای سر جایشان است.</p>
      <button className="btn" onClick={() => { history.replaceState(null, "", "/"); location.reload(); }}>باز کردن دوباره</button>
    </div>,
  );
}

if (!(await startWithNewest())) {
  createRoot(document.getElementById("root")!, { onUncaughtError: (e) => { console.error(e); broken(); } }).render(<App />);
  keepOffline().catch(() => {});
}
