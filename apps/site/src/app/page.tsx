import { DEFAULT_CONTENT, GRADES } from "@lingos/core";
import { ArrowDown, BookOpen, BriefcaseBusiness, Camera, Languages, Layers, MessagesSquare, PenLine, TriangleAlert } from "lucide-react";
import type { Metadata } from "next";
import Image from "next/image";
import En from "@/components/En";
import TryExercise from "@/components/TryExercise";
import TryLink from "@/components/TryLink";
import { config, REPOSITORY } from "@/lib/config";
import today from "./today.webp";

export const metadata: Metadata = config.siteUrl ? { alternates: { canonical: `${config.siteUrl}/` } } : {};

/** The page shows the app's own content, so the two never say different things. A missing part stops the build. */
function must<T>(value: T | undefined, name: string): T {
  if (value === undefined) throw new Error(`The website uses "${name}", which is no longer in the default content.`);
  return value;
}
const byId = <T extends { id: string }>(list: T[], id: string) => must(list.find((x) => x.id === id), id);

const situation = byId(DEFAULT_CONTENT.situation, "sit-launch-date");
const { question } = situation.base;
const hint = must(situation.base.hint, "the hint of sit-launch-date");
const sample = must(situation.base.sample, "the sample of sit-launch-date");
const card = byId(byId(DEFAULT_CONTENT.deck, "deck-client-meeting").cards, "push-back");
const viable = byId(DEFAULT_CONTENT.word, "w-viable");
const feasible = byId(DEFAULT_CONTENT.word, "w-feasible");
const difference = (from: typeof viable, to: typeof viable) =>
  must(from.synonyms.find((s) => s.word === to.headword)?.difference, `${from.id} and ${to.id}`);

const { ashavidUrl, basePath, webAppUrl } = config;

/** The maker's other work. A link only when its address is configured. */
const AshaVid = () => ashavidUrl ? <a href={ashavidUrl}><En>AshaVid</En></a> : <En>AshaVid</En>;

/** The one main action: open the app when there is one, otherwise try the exercise. */
function Primary() {
  return webAppUrl
    ? <a className="btn" href={webAppUrl}>باز کردن نسخهٔ وب</a>
    : <TryLink className="btn">همین‌جا جواب بده <ArrowDown size={22} aria-hidden /></TryLink>;
}

export default function Home() {
  return (
    <>
      {config.indexable && (
        <script type="application/ld+json" dangerouslySetInnerHTML={{
          __html: JSON.stringify({ "@context": "https://schema.org", "@type": "WebSite", name: "LingOS", url: `${config.siteUrl}/`, inLanguage: "fa" }),
        }} />
      )}
      <a className="skip" href="#main">رفتن به متن</a>
      <header className="wrap top">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={`${basePath}/logo.svg`} alt="LingOS" width={132} height={32} />
        <nav aria-label="بخش‌های صفحه">
          <a href="#how">روش کار</a>
          <a href="#ai">هوش مصنوعی</a>
          <a href="#where">کجا کار می‌کند</a>
        </nav>
        {webAppUrl ? <a className="btn" href={webAppUrl}>باز کردن نسخهٔ وب</a> : <TryLink className="btn line">امتحان کن</TryLink>}
      </header>

      <main id="main" tabIndex={-1}>
        <section className="wrap hero">
          <h1><span>جلسه تمام شد.</span> <span>جمله تازه یادت آمد.</span></h1>
          <div>
            <p><En>LingOS</En> تمرین انگلیسی برای فارسی‌زبان‌هاست. از لحظه‌های کار خودت شروع می‌کند و اول از خودت جواب می‌خواهد.</p>
            <Primary />
            {!webAppUrl && <p className="fine">هنوز منتشر نشده، ولی تمرین همین صفحه کار می‌کند.</p>}
          </div>
        </section>

        <section className="try" id="try" aria-labelledby="try-title">
          <div className="wrap">
            <div className="step">
              <h2 id="try-title">۱. اول خودت جواب بده</h2>
              <p className="muted">در جلسه، مشتری می‌پرسد</p>
            </div>
            <En as="p" className="ask">{question}</En>
            <TryExercise goal={situation.goal} hint={hint} sample={sample} webAppUrl={webAppUrl} />
          </div>
        </section>

        <section className="wrap next" id="how">
          <h2>بعد از جواب تو این می‌آید.</h2>
          <ol>
            <li>
              <div>
                <h3>۲. یک نکته را بهتر کن</h3>
                <p>نمونه را کنار جوابت می‌بینی و فقط یک چیز را عوض می‌کنی. جواب اولت دست‌نخورده می‌ماند.</p>
              </div>
              <div>
                <En as="p" className="was">September is difficult for us.</En>
                <En as="p" className="big">September is tight because testing needs another week.</En>
              </div>
            </li>
            <li>
              <div>
                <h3>۳. جملهٔ به‌دردبخور را مرور کن</h3>
                <p>عبارتی را که می‌خواهی یادت بماند کارت می‌کنی. هر بار می‌گویی چقدر یادت بود و زمان مرور بعدی از روی همان تعیین می‌شود.</p>
              </div>
              <div>
                <En as="p" className="big">{card.back}</En>
                <p className="card-front">روی کارت: {card.front}</p>
                <ul className="grades" aria-label="چهار جواب ممکن">
                  {GRADES.map((g) => <li key={g.label}>{g.fa}</li>)}
                </ul>
              </div>
            </li>
            <li>
              <div>
                <h3>۴. در موقعیتی تازه امتحانش کن</h3>
                <p>همان مهارت، سؤالی دیگر. بهتر است دست‌کم یک روز فاصله بیندازی. امتیازش را خودت می‌دهی. اگر راهنما بگیری، امتیاز کامل نمی‌گیری.</p>
              </div>
              <En as="p" className="big">{situation.transfers[0].question}</En>
            </li>
          </ol>
        </section>

        <section className="day">
          <div className="wrap">
            <div className="copy">
              <h2>هر روز می‌دانی از کجا شروع کنی.</h2>
              <p>صفحهٔ اول چند کارت، چند واژه و یک موقعیت از کار می‌چیند و می‌گوید حدوداً چند دقیقه طول می‌کشد. هفت روز بعد را هم می‌بینی.</p>
              <p>تعداد واژه و کارت تازهٔ هر روز را خودت انتخاب می‌کنی. هر جا خواستی توقف کن.</p>
            </div>
            <figure>
              <Image src={today} unoptimized alt="صفحهٔ «برنامهٔ امروز» در اپ موبایل: مرور ۳ کارت، ۵ واژهٔ تازه و یک موقعیت از کار، حدود ۷ دقیقه." />
            </figure>
          </div>
        </section>

        <section className="wrap words">
          <h2>فرق کلمه‌های نزدیک را هم می‌بینی.</h2>
          <div className="duo">
            {[[viable, feasible], [feasible, viable]].map(([word, other]) => (
              <div key={word.id}>
                <En as="p" className="headword">{word.headword}</En>
                <p className="meaning">{word.fa.join("، ")}</p>
                {/* The difference is stored on the other word, where this one is its synonym. */}
                <p>{difference(other, word)}</p>
              </div>
            ))}
          </div>
        </section>

        <section className="ai" id="ai">
          <div className="wrap">
            <h2>هوش مصنوعی بعد از تو حرف می‌زند.</h2>
            <p className="measure">در تمرین، پیش از جواب اولت چیزی نشان نمی‌دهد و به جایت امتیاز نمی‌دهد. بدون آن هم تمرین، مرور و واژه‌ها کار می‌کنند.</p>
            <div className="duo">
              <div>
                <h3>بدون هوش مصنوعی</h3>
                <ul>
                  <li><BriefcaseBusiness size={22} aria-hidden />تمرین موقعیت‌های کار، آماده یا از خودت</li>
                  <li><Layers size={22} aria-hidden />مرور کارت‌ها با عکس، صدا و جای خالی</li>
                  <li><BookOpen size={22} aria-hidden />واژه‌ها با تلفظ و مثال</li>
                  <li><TriangleAlert size={22} aria-hidden />دفتر خطاهایی که تکرار می‌کنی</li>
                </ul>
              </div>
              <div>
                <h3>با هوش مصنوعی، اگر بخواهی</h3>
                <ul>
                  <li><MessagesSquare size={22} aria-hidden />گفت‌وگو با هم‌صحبت‌های ساختگی</li>
                  <li><Languages size={22} aria-hidden />یک منظور، برای هر مخاطب یک جمله</li>
                  <li><PenLine size={22} aria-hidden />یک پیشنهاد دربارهٔ جوابت</li>
                  <li><Camera size={22} aria-hidden />واژه‌های داخل یک عکس</li>
                </ul>
                <p className="fine">در اپ موبایل برای این بخش کلید خودت از <En>OpenAI</En>، <En>Google (Gemini)</En> یا <En>Anthropic (Claude)</En> لازم است و همان شرکت هزینه را از حسابت می‌گیرد. هوش مصنوعی اشتباه هم می‌کند.</p>
              </div>
            </div>
            <p className="measure">متن، صدا یا عکس فقط وقتی به هوش مصنوعی می‌رود که خودت دکمه‌اش را بزنی. جزئیات در <a href={`${basePath}/privacy/`}>حریم خصوصی</a> است.</p>
          </div>
        </section>

        <section className="wrap where" id="where">
          <div>
            <h2>{webAppUrl ? "در مرورگر بازش کن." : "هنوز منتشر نشده."}</h2>
            <p>{webAppUrl ? "چیزی نصب نمی‌کنی." : <>فعلاً تمرین بالای همین صفحه را امتحان کن یا <a href="#setup">خودت راهش بینداز</a>.</>}</p>
            {webAppUrl ? <a className="btn" href={webAppUrl}>باز کردن نسخهٔ وب</a> : <TryLink className="btn">امتحان کن</TryLink>}
          </div>
          <dl>
            <div>
              <dt>وب</dt>
              <dd>{webAppUrl ? "آماده است. با مرورگر گوشی یا کامپیوتر." : "ساخته شده، ولی هنوز نشانی عمومی ندارد."}</dd>
            </div>
            <div>
              <dt>آیفون و اندروید</dt>
              <dd>داریم برای انتشار آماده‌اش می‌کنیم. هنوز در فروشگاه‌ها نیست.</dd>
            </div>
          </dl>
        </section>

        <section className="project">
          <div className="wrap">
            <h2>یک پروژهٔ شخصی و رایگان است.</h2>
            <div className="duo">
              <p><En>LingOS</En> سرویس یک شرکت نیست و چیزی نمی‌فروشد. سازنده‌اش همان سازندهٔ <AshaVid /> است.</p>
              <div id="setup">
                <h3>خودت راهش بینداز</h3>
                <p>کد <En>LingOS</En> در گیت‌هاب است. نسخهٔ وب و پنل ادمین با <En>Docker</En> یا <En>Node.js</En> روی کامپیوتر خودت اجرا می‌شوند. باید کمی با خط فرمان آشنا باشی. راهنما به انگلیسی است.</p>
                <p>هوش مصنوعی اختیاری است و کلید خودت را می‌خواهد.</p>
                <p>همه می‌توانند کد را به کار ببرند و تغییر دهند، به شرط اینکه نام سازنده و متن <a href={`${REPOSITORY}/blob/main/LICENSE`}>مجوز <En>MIT</En></a> کنارش بماند.</p>
                <a className="btn line" href={`${REPOSITORY}#readme`}>راهنمای نصب در گیت‌هاب</a>
              </div>
            </div>
          </div>
        </section>
      </main>

      <footer>
        <div className="wrap duo">
          <div>
            <nav aria-label="پیوندهای پایین صفحه">
              <a href={`${basePath}/privacy/`}>حریم خصوصی</a>
              <a href={`${basePath}/support/`}>پشتیبانی و تماس</a>
            </nav>
            <p className="muted">موقعیت‌ها و آدم‌های این صفحه ساختگی‌اند.</p>
          </div>
          <div dir="ltr" lang="en" className="en">
            <nav aria-label="English pages">
              <a href={`${basePath}/privacy/en/`}>Privacy</a>
              <a href={`${basePath}/support/en/`}>Support</a>
            </nav>
            <p className="muted">LingOS is a free, personal project: English practice for Persian speakers. The interface is in Persian.</p>
          </div>
        </div>
      </footer>
    </>
  );
}
