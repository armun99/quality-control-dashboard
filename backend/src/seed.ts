import "./load-env.js";

import crypto from "node:crypto";

import { q, qOne } from "./db.js";

const sampleTranscript = JSON.stringify([
  { role: "customer", text: "سلام، سفارشم هنوز نرسیده." },
  { role: "agent", text: "سلام، شماره سفارش را بفرمایید تا بررسی کنم." },
  { role: "customer", text: "۱۲۳۴۵" },
  { role: "agent", text: "متشکرم؛ امروز از انبار ارسال می‌شود." },
]);

async function main() {
  const agent = await qOne<{ id: string }>(
    "SELECT id FROM profiles WHERE is_active = 1 ORDER BY created_at ASC LIMIT 1",
  );
  if (!agent) {
    console.error("No profile found. Create a user first (signup), then run npm run seed again.");
    process.exit(1);
  }

  const existing = await qOne<{ c: number }>(
    "SELECT COUNT(*) AS c FROM conversations WHERE agent_id = ?",
    [agent.id],
  );
  if (Number(existing?.c ?? 0) > 0) {
    console.log("Conversations already exist for first profile; seed skipped.");
    process.exit(0);
  }

  const rows = [
    {
      customer_name: "مشتری نمونه ۱",
      subject: "پیگیری ارسال",
      status: "pending" as const,
    },
    {
      customer_name: "مشتری نمونه ۲",
      subject: "بازگشت کالا",
      status: "pending" as const,
    },
  ];

  for (const r of rows) {
    const id = crypto.randomUUID();
    await q(
      `INSERT INTO conversations (id, customer_name, customer_id, agent_id, channel, subject, transcript, status)
       VALUES (?, ?, NULL, ?, 'chat', ?, ?, ?)`,
      [id, r.customer_name, agent.id, r.subject, sampleTranscript, r.status],
    );
  }

  console.log(`Inserted ${rows.length} sample conversations for agent ${agent.id}`);
  process.exit(0);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
