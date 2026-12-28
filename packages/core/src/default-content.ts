import type { ContentBundle } from "./content";

/**
 * First content. All situations and people are made up. The server loads this
 * into an empty database, and the apps bundle it so they work offline.
 */
export const DEFAULT_CONTENT: ContentBundle = {
  situation: [
    {
      id: "sit-launch-date",
      text: "مشتری پرسید عرضه در سپتامبر هنوز شدنی است. می‌خواستم محترمانه زمان بیشتری بخواهم.",
      context: "جلسه با مشتری",
      goal: "محدودیت را توضیح بده و یک تاریخ جدید پیشنهاد کن.",
      base: {
        question: "Is a September launch still viable?",
        hint: "اول دلیل تأخیر را بگو. بعد یک تاریخ مشخص پیشنهاد کن.",
        sample: "September is tight because testing needs another week. Could we aim for October 14 instead?",
        targetPhrase: "Could we aim for … instead?",
        version: 1,
      },
      transfers: [
        {
          id: "t1",
          question: "Could we bring the deadline forward without adding staff?",
          goal: "بگو چه چیزی ممکن است و چه چیزی باید تغییر کند.",
          version: 1,
        },
      ],
    },
    {
      id: "sit-smaller-budget",
      text: "مشتری بودجه را کم کرد و پرسید آیا هنوز همه چیز را تحویل می‌دهیم.",
      context: "مذاکرهٔ بودجه",
      goal: "یک اولویت را حفظ کن و هزینهٔ این انتخاب را توضیح بده.",
      base: {
        question: "Can we still deliver everything with a smaller budget?",
        hint: "بگو چه چیزی می‌ماند و چه چیزی به بعد می‌رود.",
        sample: "We can keep the core features if we move reporting to the next release.",
        targetPhrase: "We can keep … if we move … to the next release.",
        version: 1,
      },
      transfers: [
        {
          id: "t1",
          question: "Can we add the mobile app to this phase without changing the price?",
          goal: "یک گزینهٔ عملی پیشنهاد کن و هزینهٔ آن را بگو.",
          version: 1,
        },
      ],
    },
    {
      id: "sit-skip-pilot",
      text: "مدیر می‌خواست اجرای آزمایشی را حذف کند. مخالف بودم ولی جمله‌اش را پیدا نکردم.",
      context: "جلسهٔ تیم",
      goal: "نگرانی‌ات را محترمانه بگو و یک جایگزین کم‌ریسک پیشنهاد کن.",
      base: {
        question: "Should we skip the pilot and roll this out to everyone?",
        hint: "با «I'd …» شروع کن و بگو چه خطری را کم می‌کنی.",
        sample: "I'd start with one team so we can catch issues before the wider rollout.",
        targetPhrase: "I'd start with … so we can … before …",
        version: 1,
      },
      transfers: [
        {
          id: "t1",
          question: "Should we drop user testing to save two weeks?",
          goal: "مخالفتت را با دلیل بگو و راه دیگری پیشنهاد کن.",
          version: 1,
        },
      ],
    },
  ],
  deck: [
    {
      id: "deck-client-meeting",
      name: "جلسه با مشتری",
      cards: [
        {
          id: "push-back",
          front: "محترمانه یک هفته مهلت بخواه",
          back: "Could we push it back a week?",
          example: "Testing found two issues. Could we push it back a week?",
          fa: "می‌شه یک هفته عقبش بندازیم؟",
        },
        {
          id: "viable",
          front: "بپرس چیزی هنوز شدنی است یا نه (صفت)",
          back: "viable",
          example: "Is a September launch still viable?",
          fa: "عملی، شدنی",
        },
        {
          id: "found-issue",
          front: "به مشتری بگو در تست به مشکل خوردیم",
          back: "We found an issue during testing.",
          example: "We found an issue during testing, so we need two more days.",
          fa: "با تیم خودت: We hit a snag.",
        },
      ],
    },
  ],
  word: [
    {
      id: "w-viable", headword: "viable", topic: "جلسه و زمان‌بندی", pos: "adjective", ipa: "/ˈvaɪ.ə.bəl/",
      fa: ["عملی", "شدنی"], definition: "Likely to work well in practice.",
      example: "Is a September launch still viable?", exampleFa: "آیا عرضه در سپتامبر هنوز عملی است؟",
      frequency: "occasional", frequencyNote: "بیشتر در کار و گزارش",
      synonyms: [
        { word: "feasible", fa: "امکان‌پذیر", difference: "روی این تأکید دارد که اصلاً می‌شود انجامش داد یا نه." },
        { word: "workable", fa: "قابل اجرا", difference: "برای راه‌حلی که کامل نیست ولی کار می‌کند." },
      ],
      related: [{ word: "viability", fa: "عملی بودن" }],
    },
    {
      id: "w-feasible", headword: "feasible", topic: "جلسه و زمان‌بندی", pos: "adjective", ipa: "/ˈfiː.zə.bəl/",
      fa: ["امکان‌پذیر"], definition: "Possible to do with the time and resources you have.",
      example: "Is it feasible to finish this by Friday?", exampleFa: "امکانش هست این را تا جمعه تمام کنیم؟",
      frequency: "occasional", frequencyNote: "بیشتر در برنامه‌ریزی و کار فنی",
      synonyms: [
        { word: "viable", fa: "عملی", difference: "علاوه بر امکان، می‌گوید نتیجه هم خوب و ماندنی است." },
        { word: "doable", fa: "شدنی", difference: "خودمانی‌تر است و در گفت‌وگو زیاد شنیده می‌شود." },
      ],
      related: [{ word: "feasibility study", fa: "مطالعهٔ امکان‌سنجی" }],
    },
    {
      id: "w-postpone", headword: "postpone", topic: "جلسه و زمان‌بندی", pos: "verb", ipa: "/pəˈspoʊn/",
      fa: ["عقب انداختن", "به تعویق انداختن"], definition: "To move an event to a later time.",
      example: "We had to postpone the demo until Monday.", exampleFa: "مجبور شدیم دمو را به دوشنبه بیندازیم.",
      frequency: "common",
      synonyms: [
        { word: "push back", fa: "عقب انداختن", difference: "در گفت‌وگوی کاری طبیعی‌تر و خودمانی‌تر است." },
        { word: "delay", fa: "به تأخیر انداختن", difference: "معمولاً ناخواسته است. postpone یک تصمیم است." },
      ],
      related: [{ word: "reschedule", fa: "زمان تازه تعیین کردن" }],
    },
    {
      id: "w-push-back", headword: "push back", topic: "جلسه و زمان‌بندی", pos: "phrasal verb", ipa: "/pʊʃ ˈbæk/",
      fa: ["عقب انداختن", "مخالفت کردن"], definition: "To move a date later, or to disagree with a request.",
      example: "Could we push the launch back a week?", exampleFa: "می‌شود عرضه را یک هفته عقب بیندازیم؟",
      frequency: "common", frequencyNote: "در محیط کار خیلی رایج",
      synonyms: [{ word: "postpone", fa: "به تعویق انداختن", difference: "رسمی‌تر است و معنی مخالفت ندارد." }],
      related: [{ word: "pushback", fa: "مخالفت، مقاومت (اسم)" }],
    },
    {
      id: "w-tight", headword: "tight", topic: "جلسه و زمان‌بندی", pos: "adjective", ipa: "/taɪt/",
      fa: ["فشرده", "تنگ"], definition: "With very little time, money or space to spare.",
      example: "The schedule is tight, but we can make it.", exampleFa: "برنامه فشرده است ولی می‌رسیم.",
      frequency: "common",
      synonyms: [{ word: "limited", fa: "محدود", difference: "خنثی‌تر است و حس فشار را نمی‌رساند." }],
      related: [{ word: "tight deadline", fa: "مهلت فشرده" }, { word: "tight budget", fa: "بودجهٔ محدود" }],
    },
    {
      id: "w-snag", headword: "snag", topic: "پروژه", pos: "noun", ipa: "/snæɡ/",
      fa: ["گیر", "مشکل کوچک"], definition: "A small, unexpected problem.",
      example: "We hit a snag with the payment page.", exampleFa: "با صفحهٔ پرداخت به یه گیر خوردیم.",
      frequency: "occasional", frequencyNote: "با هم‌تیمی. برای مشتری issue بهتر است",
      synonyms: [{ word: "issue", fa: "مشکل", difference: "حرفه‌ای و خنثی است و به مشتری هم می‌شود گفت." }],
      related: [{ word: "hit a snag", fa: "به مشکل خوردن" }],
    },
    {
      id: "w-trade-off", headword: "trade-off", topic: "پروژه", pos: "noun", ipa: "/ˈtreɪd.ɒf/",
      fa: ["بده‌بستان", "هزینهٔ انتخاب"], definition: "Giving up one thing to get another.",
      example: "The trade-off is speed for quality.", exampleFa: "هزینه‌اش این است که سرعت می‌گیریم و کیفیت می‌دهیم.",
      frequency: "occasional", frequencyNote: "بیشتر در تصمیم‌های کاری و فنی",
      synonyms: [{ word: "compromise", fa: "سازش", difference: "بین دو نفر است. trade-off بین دو گزینه است." }],
      related: [{ word: "downside", fa: "نکتهٔ منفی" }],
    },
    {
      id: "w-rollout", headword: "rollout", topic: "پروژه", pos: "noun", ipa: "/ˈroʊl.aʊt/",
      fa: ["عرضهٔ مرحله‌ای", "اجرای گسترده"], definition: "Making a new product or system available, often step by step.",
      example: "Let's fix this before the wider rollout.", exampleFa: "این را قبل از عرضهٔ گسترده درست کنیم.",
      frequency: "occasional", frequencyNote: "بیشتر در محصول و نرم‌افزار",
      synonyms: [{ word: "launch", fa: "عرضه", difference: "یک لحظهٔ مشخص است. rollout می‌تواند مرحله‌ای باشد." }],
      related: [{ word: "roll out", fa: "عرضه کردن (فعل)" }, { word: "pilot", fa: "اجرای آزمایشی" }],
    },
    {
      id: "w-kettle", headword: "kettle", topic: "خانه و آشپزخانه", pos: "noun", ipa: "/ˈket.əl/",
      fa: ["کتری"], definition: "A container with a lid and handle, used for boiling water.",
      example: "Could you put the kettle on?", exampleFa: "می‌شه کتری رو بذاری؟",
      frequency: "common", frequencyNote: "در بریتانیا رایج‌تر از آمریکا",
      synonyms: [],
      related: [{ word: "teapot", fa: "قوری" }, { word: "boil", fa: "جوشاندن" }],
    },
    {
      id: "w-carafe", headword: "carafe", topic: "خانه و آشپزخانه", pos: "noun", ipa: "/kəˈræf/",
      fa: ["قوری شیشه‌ای", "تنگ"], definition: "A glass container for coffee, water or wine.",
      example: "The carafe is still hot, so be careful.", exampleFa: "قوری شیشه‌ای هنوز داغ است، مراقب باش.",
      frequency: "rare", frequencyNote: "در رستوران و کنار قهوه‌ساز",
      synonyms: [{ word: "jug", fa: "پارچ", difference: "دسته دارد و در بریتانیا رایج‌تر است." }],
      related: [{ word: "coffee maker", fa: "قهوه‌ساز" }, { word: "filter", fa: "فیلتر" }],
    },
  ],
  intent: [
    {
      id: "int-pasta",
      title: "می‌خواهم پاستا بخورم",
      variants: [
        {
          audience: "گارسون رستوران", en: "Could I have the pasta, please?", fa: "می‌شه لطفاً پاستا بیارید؟",
          tone: "مؤدبانه", why: "از روی منو سفارش می‌دهی. have یعنی «برایم بیاورید».",
        },
        {
          audience: "مادر", en: "Mum, could you make pasta tonight?", fa: "مامان، می‌شه امشب پاستا درست کنی؟",
          tone: "صمیمی و مؤدب", why: "درخواست پختن است، پس فعل make لازم است.",
          note: "در آمریکا: Mom",
        },
        {
          audience: "همسر", en: "How about we make pasta tonight?", fa: "نظرت چیه امشب با هم پاستا درست کنیم؟",
          tone: "پیشنهاد مشترک", why: "با we کار را مشترک می‌کنی، نه این‌که از او بخواهی.",
        },
        {
          audience: "دوست صمیمی", en: "Fancy grabbing some pasta?", fa: "پایه‌ای بریم پاستا بخوریم؟",
          tone: "خودمانی", why: "grab یعنی یک غذای سریع با هم بخوریم.",
          note: "بریتانیایی است. در آمریکا: Want to grab some pasta?",
        },
      ],
    },
    {
      id: "int-problem",
      title: "به مشکل خوردیم",
      variants: [
        {
          audience: "هم‌تیمی", en: "We hit a snag.", fa: "به یه مشکل خوردیم.",
          tone: "خودمانی", why: "snag کوچک بودن مشکل را می‌رساند.",
        },
        {
          audience: "مشتری", en: "We found an issue during testing.", fa: "در زمان تست یک مشکل پیدا کردیم.",
          tone: "حرفه‌ای", why: "found نشان می‌دهد خودتان پیدایش کرده‌اید. during testing زمینه می‌دهد.",
        },
        {
          audience: "مدیر", en: "Testing turned up an issue, so the date may move.", fa: "در تست مشکلی پیدا شد و ممکن است تاریخ جابه‌جا شود.",
          tone: "مستقیم", why: "مدیر اثر مشکل را می‌خواهد، پس نتیجه را هم می‌گویی.",
        },
      ],
    },
  ],
  partner: [
    {
      id: "p-sam", name: "Sam", role: "مهندس نرم‌افزار", city: "آستین", accent: "US", formality: "neutral", slang: false,
      correction: "each_turn", about: "بعد از هر پاسخ یک حالت مرزی فنی مطرح می‌کند.", interests: "سیستم‌های توزیع‌شده، دوچرخه",
      opener: "Hey! Our service went down for ten minutes this morning. How would you explain that to a client?",
      instructions: "Be a friendly software engineer. After each answer, raise one realistic technical edge case and ask how they would explain it.",
    },
    {
      id: "p-maya", name: "Maya", role: "باریستا", city: "سیاتل", accent: "US", formality: "casual", slang: true,
      correction: "each_turn", about: "هنگام سفارش قهوه، اصطلاحات روزمره را توضیح می‌دهد.", interests: "قهوه، موسیقی مستقل",
      opener: "Hi there! What can I get started for you today?",
      instructions: "Be a warm barista. Use everyday American slang and briefly explain a slang word when you use it. Show where friendly becomes too familiar.",
    },
    {
      id: "p-james", name: "James", role: "مسئول جذب نیرو", city: "منچستر", accent: "UK", formality: "formal", slang: false,
      correction: "end", about: "مصاحبهٔ رسمی با سؤال رفتاری و درخواست مثال و نتیجه.", interests: "فوتبال، راه رفتن در طبیعت",
      opener: "Good morning, and thanks for coming in. Could you tell me about a time you disagreed with a colleague?",
      instructions: "Run a formal job interview. Ask one behavioural question at a time. Ask for a concrete example and the result if they are missing.",
    },
    {
      id: "p-ella", name: "Ella", role: "آشپز", city: "ملبورن", accent: "AU", formality: "casual", slang: true,
      correction: "on_request", about: "تمرین انتخاب شام، حساسیت غذایی و جایگزین کردن مواد.", interests: "بازار محلی، غذای دریایی",
      opener: "G'day! I'm planning tonight's menu. Any allergies I should know about?",
      instructions: "Be a cheerful chef. Talk about dinner choices, allergies and ingredient swaps. Keep turns short.",
    },
    {
      id: "p-noah", name: "Noah", role: "طراح محصول", city: "پورتلند", accent: "US", formality: "casual", slang: false,
      correction: "each_turn", about: "نقد دسترس‌پذیری و دفاع از یک تصمیم طراحی.", interests: "تایپوگرافی، سفال",
      opener: "I looked at your new screen. Why did you put the main button at the bottom?",
      instructions: "Be a kind design mentor. Question design decisions, especially accessibility, and make the learner defend them with reasons.",
    },
    {
      id: "p-olivia", name: "Olivia", role: "مدرس دانشگاه", city: "لیدز", accent: "UK", formality: "formal", slang: false,
      correction: "end", about: "فرصت مکث می‌دهد و برای هر ایده شاهد و مثال می‌خواهد.", interests: "تاریخ علم، شعر",
      opener: "Take your time. Could you explain an idea you've been thinking about lately?",
      instructions: "Be a patient university lecturer. Ask for evidence and examples. Never rush. Ask one follow-up question at a time.",
    },
    {
      id: "p-leo", name: "Leo", role: "مکانیک", city: "بریزبن", accent: "AU", formality: "casual", slang: true,
      correction: "on_request", about: "با سؤال‌های کوتاه دربارهٔ صدا و خرابی خودرو.", interests: "موج‌سواری، موتور قدیمی",
      opener: "Right, what's the car doing? Any weird noises?",
      instructions: "Be a practical mechanic. Ask short questions to find the fault: when, where, what sound. Keep language simple.",
    },
    {
      id: "p-aisha", name: "Aisha", role: "مدیر پروژه", city: "لندن", accent: "UK", formality: "neutral", slang: false,
      correction: "each_turn", about: "مذاکره بر سر موعد، مخالفت محترمانه و قدم بعدی.", interests: "شطرنج، دویدن",
      opener: "We promised the client Friday. Are we still on track?",
      instructions: "Be a fair but firm project manager. Negotiate deadlines. Push for a clear next step with an owner and a date.",
    },
    {
      id: "p-grace", name: "Grace", role: "کتابدار", city: "بوستون", accent: "US", formality: "neutral", slang: false,
      correction: "on_request", about: "واژهٔ سخت را ساده می‌کند و از تو داستان می‌خواهد.", interests: "رمان تاریخی، باغبانی",
      opener: "Hello! I'd love to hear a story. What's something that surprised you this week?",
      instructions: "Be a gentle librarian. Use simple words, explain harder ones, and encourage the learner to tell a full story.",
    },
    {
      id: "p-ben", name: "Ben", role: "مربی ورزش", city: "پرت", accent: "AU", formality: "casual", slang: true,
      correction: "each_turn", about: "گفت‌وگوی کوتاه و پرانرژی، دعوت و هماهنگی آخر هفته.", interests: "دویدن، ساحل",
      opener: "Hey mate! A few of us are going for a run on Saturday. Keen?",
      instructions: "Be an upbeat coach. Practise inviting, accepting, refusing politely and changing plans. Keep turns very short.",
    },
    {
      id: "p-priya", name: "Priya", role: "تحلیلگر داده", city: "شیکاگو", accent: "US", formality: "formal", slang: false,
      correction: "each_turn", about: "دربارهٔ حجم نمونه، روند و فرق همبستگی با علیت می‌پرسد.", interests: "آمار، آشپزی هندی",
      opener: "Sales rose after the redesign. Can we say the redesign caused it?",
      instructions: "Be a careful data analyst. Ask about sample size, trends, comparisons, and correlation versus causation. Challenge weak claims politely.",
    },
    {
      id: "p-ruby", name: "Ruby", role: "موسیقی‌دان", city: "بریستول", accent: "UK", formality: "casual", slang: true,
      correction: "on_request", about: "از کنسرت و برنامه با دوستان حرف می‌زند.", interests: "کنسرت، صفحهٔ گرامافون",
      opener: "Hiya! I'm playing a gig on Friday. Fancy coming along?",
      instructions: "Be a relaxed musician. Chat about gigs and plans with friends. Use British slang and explain it when asked.",
    },
  ],
};
