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
        <p className="muted small nomargin">Tell us what you were doing, what you saw, and your phone model and system version. Do not send a backup file or any key.</p>
      </section>

      <h2>What works without AI?</h2>
      <p>Card review, situation practice, words, the card editor, progress charts and backup. New translations, conversation, feedback, photos and speech to text need AI.</p>

      <h2>How do I turn on AI in the mobile app?</h2>
      <p>With your own API key from OpenAI, Google (Gemini) or Anthropic (Claude). Open More (بیشتر), then Settings and data (تنظیمات و داده). Choose the service, enter the key and press Check and save (بررسی و ذخیره). The Get a key (گرفتن کلید) button opens the page of that service.</p>
      <p>That service charges your own account. It is separate from a subscription to an app such as ChatGPT. Claude does not take sound, so speech to text needs an OpenAI or Gemini key.</p>

      <h2>How do I connect to my own server?</h2>
      <p>This is optional, and only for people who run a LingOS server. In the mobile app, open More (بیشتر), then Settings and data (تنظیمات و داده). Enter the server address and the access key, then press Save and connect (ذخیره و وصل شدن). Outside your home network the address must use https.</p>

      <h2>An AI button shows an error</h2>
      <p>The message gives the reason, for example no key was entered, your account has no quota left, or the service was slow. Your text stays on the screen so you can try again.</p>

      <h2>The microphone or camera does not open</h2>
      <p>Open the LingOS page in your phone&apos;s settings and allow the microphone or camera. If that does not help, type instead, or choose a photo you already have.</p>

      <h2>I am moving to a new phone</h2>
      <p>In Settings and data, press Get backup file (گرفتن فایل پشتیبان) and keep the file somewhere outside the phone. On the new phone, press Restore from file (بازیابی از فایل). Restoring replaces the data on that phone. Your AI key and the server address and key are not in the file, so enter them again.</p>

      <h2>I want to delete everything</h2>
      <p>In Settings and data, find Delete everything (پاک کردن همه چیز). In the mobile app this removes the keys and the server address too. On the web, also press Delete key (پاک کردن کلید).</p>

      <h2>An AI answer was wrong or not suitable</h2>
      <p>AI makes mistakes, which is why you score your own answers. If you see an unsuitable answer, send us its text so we can look into it.</p>
    </PublicPage>
  );
}
