import { Link } from "@/lib/nav";

/** Takes the place of `src/components/AboutLinks.tsx`: this copy has an owner, not an operator to ask. */
export default function AboutLinks() {
  return (
    <>
      <Link className="link" href="/privacy">داده‌ات کجاست؟</Link>
      <a className="link" href="https://github.com/farjadp/lingos" target="_blank" rel="noreferrer">راهنما و کد برنامه</a>
    </>
  );
}
