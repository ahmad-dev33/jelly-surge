# Jelly Surge Platform API

خلفية المنصة: حسابات، محافظ، اقتصاد، مهام، متجر، واستقبال نتائج المباريات الموثوقة.

- **Stack:** Node.js 24+ · TypeScript · Fastify 5 · Zod · SQLite (`node:sqlite`) · tweetnacl · bs58
- **العملة:** JELLY فقط (SPL Token، 6 خانات عشرية) — لا عملة ناعمة موازية.
- **لا Native dependencies** — يعمل على Windows بدون Build Tools.
- **المرجع الكامل:** [`../docs/ARCHITECTURE-AR.md`](../docs/ARCHITECTURE-AR.md) و
  [`../docs/SOLANA-TOKENOMICS-AR.md`](../docs/SOLANA-TOKENOMICS-AR.md)

---

## التشغيل

```powershell
cd platform
npm install
Copy-Item .env.example .env
npm run dev
```

- API: `http://127.0.0.1:4300`
- Health: `http://127.0.0.1:4300/v1/health`
- كل الأسرار في `.env` (لا ترفعه إلى Git).

بناء للإنتاج:

```powershell
npm run build
$env:NODE_ENV="production"
npm start
```

---

## الاختبار

بعد تشغيل السيرفر في نافذة أخرى:

```powershell
npm run smoke      # 42 اختبار API (يحتاج السيرفر)
npm run test:sim   # 13 اختبار للمحاكاة الحتمية (بدون سيرفر)
npm run verify     # typecheck + test:sim + smoke
```

يغطي `smoke`: التسجيل، الدخول، تدوير Refresh Token، منع التكرار، مكافآت JELLY
وسقوف الإصدار، المهام، المطالبة، المتجر، الرصيد، الترتيب، وربط محفظة Solana حقيقية
بتوقيع Ed25519، ومنع إعادة nonce، ومنع ربط المحفظة بحسابين.

يغطي `test:sim`: حتمية المحاكاة (نفس البذرة = نفس النتيجة)، اختلاف سلوك الذكاء
الاصطناعي باختلاف البذرة، الإرسال والاستيلاء، الترقية، حالات الفوز/الخسارة،
وقابلية إعادة تشغيل Replay ورفض الأحداث غير الصالحة.

---

## المبادئ المعمارية

1. **العميل لا يقرر النتائج.** المسار الآمن للتسوية هو `/internal/matches/verified`
   بمفتاح خدمة (`x-service-key`): السيرفر يعيد تشغيل المحاكاة الحتمية ويستنتج الفائز،
   والمكافأة تُصرف فقط إذا انتهت المباراة بفائز. `/internal/matches` يبقى للمسارات القديمة.
2. **كل حركة مالية Double-entry.** لا يوجد `UPDATE balance` عشوائي؛ كل قيد له طرفان
   و`balance_after` و`idempotency_key`.
3. **لا مفاتيح خاصة للاعبين.** الربط عبر توقيع رسالة Solana (`signMessage` / Ed25519) فقط.
4. **المكافآت من أحداث السيرفر.** المهام تُحسب من نتيجة موثوقة، وليست من رسالة عميل.
5. **الإصدار محدود.** كل مكافأة تمر عبر سقف لاعب/يوم + سقف عالمي/يوم + تنصيف زمني.
6. **الفردي بلا مكافآت حقيقية الآن.** المحاكاة الحتمية جاهزة (`src/game/`)، لكن الربط
   بغرف اللعب الشبكية لم يكتمل بعد.

---

## هيكل الكود

```
src/
├─ app.ts / server.ts      Fastify، CORS، Rate limit، Error handler
├─ config.ts               إعدادات من البيئة
├─ db.ts                   Schema + Transactions (Savepoints)
├─ lib/                    password · tokens · http helpers
├─ game/                   levels · sim (deterministic) · replay + tests
├─ services/               money · ledger · emission · missions · rating · shop
└─ routes/                 auth · wallets · economy · missions · matches · shop · profile
```

### إضافة Route جديدة

```ts
import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { authedUser, parse, requireAuth } from "../lib/http.js";

export async function exampleRoutes(app: FastifyInstance): Promise<void> {
  // Always async: sync preHandlers + async handlers hang on this Fastify/Node combo.
  app.get("/v1/example", { preHandler: requireAuth }, async (request, reply) => {
    const userId = authedUser(request);
    const query = parse(z.object({ limit: z.coerce.number().int().max(50).default(10) }), request.query);
    return reply.send({ userId, limit: query.limit });
  });
}
```

ثم سجّلها في `src/app.ts`:

```ts
await app.register(exampleRoutes);
```

---

## ما هو غير منفّذ بعد

| الميزة | المرحلة |
|---|---|
| تأكيد البريد وإعادة تعيين كلمة المرور (المزود) | 1 |
| سيرفر اللعب الموثوق Colyseus + ربط العميل + Replay | 2 (المحاكاة وReplay جاهزان) |
| واجهة React + Onboarding | 3 |
| عقود JELLY على Solana (Mint + Multisig) + Metaplex NFT + Voucher Claim | 4 |
| Deposit/Withdraw + Indexer + KYC | 4–5 |
| البطولات وEscrow | 5 |
| Admin panel / 2FA / Audit UI | قبل الإطلاق |

---

## تحذير

هذا كود أساس (Foundation) وليس جاهزًا للإنتاج بأموال حقيقية. قبل Mainnet:
Audit أمني، Audit للعقود، مراجعة قانونية، KYC/AML، اختبار اختراق، وفترة Beta.
