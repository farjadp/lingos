import type { Metadata } from "next";
import Link from "next/link";
import { getContact } from "@/server/contact";

/** Pages anyone can open with no login and no browser storage: privacy and support, in Persian and English. */

export type Lang = "fa" | "en";
type Page = "privacy" | "support";
const NAME: Record<Page, Record<Lang, string>> = {
  privacy: { fa: "حریم خصوصی", en: "Privacy policy" },
  support: { fa: "پشتیبانی", en: "Support" },
};
const ABOUT: Record<Page, Record<Lang, string>> = {
  privacy: { fa: "LingOS چه داده‌ای را کجا نگه می‌دارد و چه چیزی به هوش مصنوعی می‌رود.", en: "What LingOS keeps, where it stays and what goes to an AI service." },
  support: { fa: "جواب پرسش‌های رایج و راه تماس.", en: "Answers to common questions and how to contact us." },
};
const href = (page: Page, lang: Lang) => `/${page}${lang === "en" ? "/en" : ""}`;

/** With no contact address the page is not finished, so search engines are asked to leave it out. */
export const publicMetadata = (page: Page, lang: Lang): Metadata => ({
  title: `${NAME[page][lang]} · LingOS`,
  description: ABOUT[page][lang],
  robots: getContact().email ? undefined : { index: false },
});

export default function PublicPage({ page, lang, children }: { page: Page; lang: Lang; children: React.ReactNode }) {
  const other: Lang = lang === "fa" ? "en" : "fa";
  const beside: Page = page === "privacy" ? "support" : "privacy";
  return (
    <main className={`page doc${lang === "en" ? " en" : ""}`} lang={lang} dir={lang === "fa" ? "rtl" : "ltr"}>
      <header className="row between">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/logo.svg" alt="LingOS" width={128} height={31} />
        <Link className="link" href={href(page, other)} lang={other}>{other === "en" ? "English" : "فارسی"}</Link>
      </header>
      <h1>{NAME[page][lang]}</h1>
      {children}
      <footer><Link className="link" href={href(beside, lang)}>{NAME[beside][lang]}</Link></footer>
    </main>
  );
}

export function ContactInfo({ lang }: { lang: Lang }) {
  const { email, operator } = getContact();
  if (!email)
    return (
      <p className="notice">
        {lang === "fa"
          ? "صاحب این سرور هنوز نشانی تماس نگذاشته است. از همان کسی بپرس که نشانی سرور را به تو داده."
          : "The owner of this server has not added a contact address yet. Ask the person who gave you the server address."}
      </p>
    );
  return (
    <p>
      {operator && <><bdi>{operator}</bdi><br /></>}
      <a className="link" href={`mailto:${email}`} dir="ltr">{email}</a>
    </p>
  );
}
