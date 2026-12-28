import { connection } from "next/server";
import PublicPage, { ContactInfo, publicMetadata } from "@/components/PublicPage";

export async function generateMetadata() {
  await connection();
  return publicMetadata("privacy", "en");
}

/** Keep in step with /privacy. */
export default async function PrivacyEn() {
  await connection();
  return (
    <PublicPage page="privacy" lang="en">
      <p className="lead">Last changed: 28 December 2026. This page covers the LingOS mobile app, the web version and its server.</p>

      <section className="card">
        <h2>In short</h2>
        <ul>
          <li>There are no accounts. We do not ask for your name, email or phone number.</li>
          <li>Your cards, answers and chats stay on your own device.</li>
          <li>Text, a photo or sound goes to an AI service only when you press the button for it.</li>
          <li>There are no ads, no analytics tools and no tracking.</li>
        </ul>
      </section>

      <h2>What stays on your device</h2>
      <p>Cards and review history, the situations you save, your answers, your list of mistakes, chats, your own words, pictures and sounds on cards, and settings. We cannot see any of these.</p>
      <p>If you back up your phone, for example with iCloud, that backup may include them. The backup file you make inside the app has no password, so anyone who has the file can read it.</p>
      <p>On a phone, your own AI key, the server address and the access key are kept in the phone&apos;s secure storage. Your AI key is sent only to the service it belongs to, and we never see it. The web version has only the key, and it stays in your browser. They are never in the backup file.</p>

      <h2>What goes to an AI service</h2>
      <ul>
        <li><b>Translation:</b> the text you wrote and the audience you chose.</li>
        <li><b>Feedback on an exercise:</b> the question, the goal and your first answer.</li>
        <li><b>Conversation:</b> your message, the partner&apos;s profile and earlier messages of the same chat. For the coach&apos;s note, the partner&apos;s role and the messages of that chat.</li>
        <li><b>Photo:</b> a smaller copy of that photo, without its location.</li>
        <li><b>Speech to text:</b> the recording you made and its language. Two minutes at most.</li>
      </ul>
      <p>The request goes to one of three companies: OpenAI, Google (Gemini) or Anthropic (Claude).</p>
      <p><b>With your own key in the mobile app:</b> the phone connects directly to that company. Nothing reaches our server. The requests belong to your own account there.</p>
      <p><b>On the web, or in a mobile app that is connected to a LingOS server and has no key of its own:</b> the request goes to that server first, and the server passes it to the company. It sends the answer back to you and does not store the text, photo or sound.</p>
      <p>Before the first request to each company, the mobile app names it and asks for your permission. If you say no, your text, photo or sound is not sent, and review, practice and words still work. The web version does not ask this question. It sends the request when you press the button.</p>
      <p>On the web, if your browser turns speech into text itself, the sound does not reach our server. The browser may send it to the company that makes it.</p>

      <h2>What those companies do with a request</h2>
      <p>Each company has its own rules and may keep a request for some time, for example to prevent abuse. If the key, yours or the server owner&apos;s, is from a free Gemini account, Google may use the text to improve its products, and people may read it.</p>
      <ul>
        <li><a href="https://developers.openai.com/api/docs/guides/your-data">OpenAI: Your data</a></li>
        <li><a href="https://ai.google.dev/gemini-api/terms">Google: Gemini API terms</a></li>
        <li><a href="https://privacy.claude.com/en/articles/7996866-how-long-do-you-store-my-organization-s-data">Anthropic: Data retention</a></li>
      </ul>
      <p>Do not send client names, documents, photos of people or confidential information.</p>

      <h2>What the server keeps</h2>
      <p>Nothing, when you use your own key. For each AI request that goes through a server, that server saves one row: the time, the kind of task, the service and model, whether it worked, how long it took and the size of the text. Next to it is a code made from your internet address (IP).</p>
      <p>These rows are used to limit the number of requests and to see usage. They do not contain your text. The code is not fully anonymous: someone with access to the database could compare it with a known address. The rows are not deleted automatically. They stay until the owner of the server deletes them.</p>
      <p>Downloading ready-made content is not recorded in our database. The company that hosts the server or these pages may keep ordinary access logs, which include internet addresses.</p>

      <h2>Camera, photos and microphone</h2>
      <p>They are used only when you start them. Pictures and sounds that you put on a card stay on your device. Words are read aloud by the voice of your phone or browser.</p>

      <h2>How to delete data or withdraw permission</h2>
      <ul>
        <li><b>Data on the device:</b> More (بیشتر), then Settings and data (تنظیمات و داده), then Delete everything (پاک کردن همه چیز). In the mobile app this also deletes your AI key and the server address. This cannot be undone.</li>
        <li><b>Your AI key in the mobile app:</b> on the same screen, Delete key (پاک کردن کلید). To cancel the key itself, also delete it in your account at that company.</li>
        <li><b>Server address and key in the mobile app:</b> on the same screen, Disconnect (قطع کردن). Delete your keys before you delete the app, because the iPhone&apos;s secure storage may stay after an app is deleted. If you install the app again, it removes them when it first opens.</li>
        <li><b>The key on the web:</b> on the same screen, Delete key (پاک کردن کلید).</li>
        <li><b>AI permission in the mobile app:</b> on the same screen, Withdraw permission (پس گرفتن اجازه).</li>
        <li><b>Usage rows on the server:</b> ask the owner of that server to delete them. If the server is ours, write to the address below.</li>
      </ul>
      <p>Withdrawing permission stops later requests. It does not delete what those companies have already received.</p>

      <h2>Age</h2>
      <p>LingOS is made for adults and work situations. It is not for children.</p>

      <h2>Changes</h2>
      <p>A new version of this policy will appear here with a new date.</p>

      <h2>Contact</h2>
      <ContactInfo lang="en" />
    </PublicPage>
  );
}
