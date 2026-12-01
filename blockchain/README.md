# طبقة البلوكشين — JELLY على Polygon

هذا المجلد يحتوي على عقود ذكية مفتوحة المصدر (OpenZeppelin) وجسر سحب موقّع،
جاهزة للنشر على **Polygon** أو **Base** أو **Arbitrum**. كلها شبكات EVM، أي أن نفس
العقود والأدوات تعمل عليها دون تغيير.

> **الخلاصة أولاً:** لا توجد شبكة بلوكشين عامة "مجانية" للإنتاج. الشبكات التجريبية
> (Testnets) مجانية بالكامل، وشبكات Layer 2 تكلفة المعاملة فيها أجزاء من السنت.
> "المجاني" الحقيقي هو تشغيل سلسلة محلية أثناء التطوير (Hardhat / Anvil).

---

## 1. أي شبكة تختار؟

| الشبكة | النوع | تكلفة المعاملة التقريبية | مفتوحة المصدر | ملاحظة |
|---|---|---|---|---|
| **Polygon PoS** | Layer 2 / Sidechain | أقل من سنت | نعم (Bor + Heimdall) | الأكثر شيوعاً للألعاب، أدوات ناضجة، جسور كثيرة |
| **Base** | OP Stack L2 | أقل من سنت | نعم (OP Stack) | مدعومة من Coinbase، نمو سريع |
| **Arbitrum One** | Nitro L2 | سنت أو أقل | نعم (Nitro) | سيولة عالية، رسوم منخفضة |
| **Optimism** | OP Stack L2 | سنت أو أقل | نعم | نفس تقنية Base |
| **Gnosis Chain** | EVM L1 | أقل من سنت | نعم | رخيصة جداً، مجتمع صغير |
| **Ethereum Mainnet** | L1 | دولارات للمعاملة | نعم | غالية جداً للّعب اليومي |

**التوصية لهذا المشروع:** ابدأ على **Polygon Amoy (Testnet)** ثم **Polygon PoS** عند
الإطلاق. نفس الكود يعمل على Base وArbitrum إذا أردت لاحقاً.

### شبكات تجريبية مجانية (Gas مجاني من Faucets)

| الشبكة | Chain ID | RPC | Faucet |
|---|---|---|---|
| Polygon Amoy | `80002` | `https://rpc-amoy.polygon.technology` | `https://faucet.polygon.technology` |
| Base Sepolia | `84532` | `https://sepolia.base.org` | `https://portal.cdp.coinbase.com/products/faucet` |
| Arbitrum Sepolia | `421614` | `https://sepolia-rollup.arbitrum.io/rpc` | `https://faucet.arbitrum.io` |

---

## 2. العقود

```
contracts/
  JellyToken.sol      ERC-20 بسقف ثابت + حرق + صلاحيات سك
  GoldClaimVault.sol  خزنة تصرف JELLY مقابل مطالبات موقّعة (EIP-712)
```

### JellyToken

- مبني على OpenZeppelin: `ERC20` + `ERC20Burnable` + `ERC20Permit` + `AccessControl`.
- **سقف ثابت** (`cap`) يمنع التضخم اللانهائي.
- `MINTER_ROLE` يجب أن يكون محفظة الخزنة أو Multisig، لا محفظة شخصية.

### GoldClaimVault

1. اللاعب يطلب سحب ذهب اللعبة من الواجهة.
2. السيرفر يخصم الذهب فوراً ثم يوقّع مطالبة:
   `Claim(address player, uint256 amount, uint256 nonce, uint256 deadline)`.
3. اللاعب ينفّذ `claim(...)` ويستلم JELLY من الخزنة.
4. `nonce` يمنع إعادة الاستخدام، و`deadline` يحدد صلاحية التوقيع.

هذا هو **النموذج الهجين**: اللعب والاقتصاد اليومي داخل قاعدة البيانات (سريع ومجاني)،
والبلوكشين يُستخدم فقط عند التحويل الفعلي إلى أصل على الشبكة.

---

## 3. النشر السريع عبر Remix (بدون تثبيت)

1. افتح [remix.ethereum.org](https://remix.ethereum.org).
2. أنشئ الملفين في `contracts/` والصق محتواهما.
3. في Remix، استورد OpenZeppelin عبر GitHub:
   `https://github.com/OpenZeppelin/openzeppelin-contracts/tree/v5.0.2`
   (أو استخدم `npm install @openzeppelin/contracts` محلياً).
4. اختر Solidity `0.8.24` وفعّل Optimizer.
5. Compile ثم Deploy:
   - `JellyToken(initialSupply, cap)` — مثال: `100000000000000000000000000` (100M) و`1000000000000000000000000000` (1B).
   - `GoldClaimVault(tokenAddress, claimSignerAddress)`.
6. انسخ عنواني العقدين إلى `.env` في الخادم.

## 4. النشر عبر Hardhat

```powershell
cd blockchain
npm install
Copy-Item .env.example .env
# عدّل .env: المفتاح، RPC، عنوان الموقّع
npm run compile
npm run deploy:amoy
```

`scripts/deploy.js` يقوم بـ:
- نشر `JellyToken`.
- نشر `GoldClaimVault` مربوطاً بالتوكن.
- تحويل جزء من العرض إلى الخزنة لدفع المطالبات.

## 5. توقيع مطالبة سحب (Backend)

```powershell
$env:CLAIM_SIGNER_PRIVATE_KEY="0x..."
$env:VAULT_ADDRESS="0x..."
$env:CHAIN_ID="80002"
$env:PLAYER="0x..."
$env:AMOUNT="125.5"
$env:NONCE="0"
$env:DEADLINE="1799999999"
node scripts/sign-claim.mjs
```

الناتج يحتوي `signature` يرسلها العميل مع `amount` و`nonce` و`deadline` إلى دالة
`claim`. في الإنتاج: نفّذ هذا داخل الخادم فقط، وسجّل كل `nonce` في قاعدة البيانات.

---

## 6. التكامل مع الواجهة (viem / ethers)

```js
import { createWalletClient, custom, parseAbi } from "viem";

const wallet = createWalletClient({ transport: custom(window.ethereum) });
const [account] = await wallet.requestAddresses();

const abi = parseAbi([
  "function claim(uint256 amount, uint256 nonce, uint256 deadline, bytes signature)"
]);

// signature + amount + nonce + deadline تأتي من الخادم بعد طلب السحب
await wallet.writeContract({
  account,
  address: VAULT_ADDRESS,
  abi,
  functionName: "claim",
  args: [amount, nonce, deadline, signature]
});
```

اللعبة الحالية تسجّل طلب السحب في `/api/claims/request` وتخزّنه بحالة `pending`.
عند ربط التوقيع الحقيقي، سيصبح الطلب `signed` ثم `claimed` بعد تأكيد المعاملة.

---

## 7. قائمة أمان قبل الإطلاق

- [ ] **Audit** للعقود (Slither + مراجعة بشرية + Audit خارجي إن أمكن).
- [ ] ملكية العقود على **Multisig** (Safe)، وليس محفظة المطوّر.
- [ ] مفتاح الموقّع معزول، مع حدود سحب يومية ومراقبة.
- [ ] **Rate limiting** على طلبات السحب ومنع التكرار بـ nonce.
- [ ] مراجعة قانونية: KYC/AML، قوانين القمار، الإفصاح عن المخاطر.
- [ ] لا وعود بعائد مضمون — قد يُصنّف المشروع كأوراق مالية.
- [ ] فترة Beta مغلقة على Testnet قبل أي إطلاق حقيقي.

---

## 8. ملاحظة عن "المجاني"

- **Testnet:** مجاني (Gas من Faucet). مناسب للتجربة والعرض.
- **Local chain:** مجاني تماماً (Hardhat node / Anvil). مناسب للتطوير والاختبار.
- **Mainnet:** ليس مجانياً، لكن على L2 التكلفة صغيرة جداً (أجزاء من السنت).
- **السلسلة الخاصة (Private chain):** مجانية لكنها ليست سوقاً عاماً ولا يمكن إدراج
  عملتها في المنصات العالمية. لا تستخدمها إن كان هدفك طرح العملة للجمهور.
