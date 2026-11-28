// Persian seed data for demo display when no real data exists
export const persianFirstNames = [
  "علی",
  "زهرا",
  "محمد",
  "فاطمه",
  "حسین",
  "نرگس",
  "رضا",
  "مریم",
  "امیر",
  "سارا",
  "نیما",
  "ندا",
  "بهنام",
  "الهه",
  "کیان",
  "ترانه",
];

export const persianLastNames = [
  "احمدی",
  "محمدی",
  "حسینی",
  "رضایی",
  "کریمی",
  "موسوی",
  "نوری",
  "صادقی",
  "علوی",
  "فرهادی",
];

export const sampleSubjects = [
  "مشکل در پرداخت آنلاین",
  "تأخیر در ارسال سفارش",
  "درخواست بازگشت وجه",
  "سؤال درباره محصول",
  "تغییر آدرس تحویل",
  "گارانتی محصول",
  "خطا در ورود به حساب کاربری",
  "افزایش اعتبار کیف پول",
];

export const sampleTranscripts = [
  [
    { role: "customer", text: "سلام، سفارش من هنوز نرسیده، چند روزه منتظرم." },
    {
      role: "agent",
      text: "سلام، وقت بخیر. خیلی متاسفم بابت تاخیر. لطفاً شماره سفارش رو بفرمایید.",
    },
    { role: "customer", text: "شماره سفارشم ۱۲۳۴۵۶ هست." },
    {
      role: "agent",
      text: "بررسی کردم؛ سفارش شما الان در مرکز توزیع تهران هست و ظرف ۲۴ ساعت آینده ارسال می‌شه.",
    },
    { role: "customer", text: "ممنون از پیگیری." },
    { role: "agent", text: "خواهش می‌کنم. اگر سوال دیگه‌ای دارید در خدمتم." },
  ],
  [
    { role: "customer", text: "سلام، نمی‌تونم وارد حسابم بشم." },
    { role: "agent", text: "سلام. لطفاً ایمیل ثبت شده‌تون رو بفرمایید تا بررسی کنم." },
    { role: "customer", text: "ali@example.com" },
    { role: "agent", text: "لینک بازنشانی رمز عبور برای شما ارسال شد. لطفاً ایمیلتون رو چک کنید." },
    { role: "customer", text: "ممنون، الان تست می‌کنم." },
  ],
];

export function pickRandom<T>(arr: T[]): T {
  return arr[Math.floor(Math.random() * arr.length)];
}

export function randomFullName(): string {
  return `${pickRandom(persianFirstNames)} ${pickRandom(persianLastNames)}`;
}
