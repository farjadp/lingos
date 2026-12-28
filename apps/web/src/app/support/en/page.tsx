import { connection } from "next/server";
import PublicPage, { ContactInfo, publicMetadata } from "@/components/PublicPage";

export async function generateMetadata() {
  await connection();
  return publicMetadata("support", "en");
}

/** Keep in step with /support. */
export default async function SupportEn() {
  await connection();
  return (
    <PublicPage page="support" lang="en">
      <p className="lead">Look at the answers below first. If they do not help, write to us.</p>

      <section className="card">
        <h2>Contact</h2>
        <ContactInfo lang="en" />
        <p className="muted small nomargin">Tell us what you were doing, what you saw, and your phone model and system version. Do not send a backup file or an access key.</p>
      </section>

      <h2>What works without a server?</h2>
      <p>Card review, situation practice, words, the card editor, progress charts and backup. New translations, conversation, feedback, photos and speech to text need a server and an access key.</p>

      <h2>How do I connect to a server?</h2>
      <p>In the mobile app, open More (بیشتر), then Settings and data (تنظیمات و داده). Enter the server address and the access key, then press Save and connect (ذخیره و وصل شدن). Outside your home network the address must use https.</p>

      <h2>An AI button shows an error</h2>
      <p>The message gives the reason, for example no key was entered, today&apos;s limit is used up, or the service was slow. Your text stays on the screen so you can try again.</p>

      <h2>The microphone or camera does not open</h2>
      <p>Open the LingOS page in your phone&apos;s settings and allow the microphone or camera. If that does not help, type instead, or choose a photo you already have.</p>

      <h2>I am moving to a new phone</h2>
      <p>In Settings and data, press Get backup file (گرفتن فایل پشتیبان) and keep the file somewhere outside the phone. On the new phone, press Restore from file (بازیابی از فایل). Restoring replaces the data on that phone. The server address and key are not in the file, so enter them again.</p>

      <h2>I want to delete everything</h2>
      <p>In Settings and data, find Delete everything (پاک کردن همه چیز). To remove the server address and key as well, press Disconnect (قطع کردن) in the mobile app, or Delete key (پاک کردن کلید) on the web.</p>

      <h2>An AI answer was wrong or not suitable</h2>
      <p>AI makes mistakes, which is why you score your own answers. If you see an unsuitable answer, send us its text so we can look into it.</p>
    </PublicPage>
  );
}
