import { Link } from "@/lib/nav";

/** Pages about this server. The static build has no such pages and puts its own links here. */
export default function AboutLinks() {
  return (
    <>
      <Link className="link" href="/privacy">حریم خصوصی</Link>
      <Link className="link" href="/support">پشتیبانی</Link>
    </>
  );
}
