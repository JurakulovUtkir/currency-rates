# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Buyruqlar

```bash
yarn start:dev              # watch rejimida ishga tushirish
yarn build                  # rimraf dist + nest build
yarn start:prod             # node dist/main
yarn lint                   # eslint --fix
yarn format                 # prettier
npx tsc -p tsconfig.build.json --noEmit   # tez typecheck (build'siz)
```

Testlar sozlangan (jest, `.spec.ts`), lekin haqiqiy test yozilmagan —
`questions/*.spec.ts` faqat skelet. Bitta testni ishga tushirish:
`npx jest src/path/to/file.spec.ts -t "test nomi"`.

Bitta scraper'ni yoki servis metodini alohida sinash uchun ts-node ishlating —
Nest'ni butunlay ko'tarish shart emas:

```bash
npx ts-node -r tsconfig-paths/register <script>.ts
```

`TaskServiceService` ni `new (TaskServiceService as any)(null, null)` bilan
yaratib, private metodlarni `svc: any` orqali chaqirsa bo'ladi — DB va bot
faqat post yuborishda kerak bo'ladi.

## Arxitektura

Bu **NestJS'da yozilgan Telegram bot** — HTTP API emas. `app.module.ts` da
`UsersModule`, `AuthModule`, `QuestionsModule` va h.k. **ataylab comment
qilingan**: ular "genix" shablonidan qolgan o'lik kod. Faqat `BotModule` va
`TaskServiceModule` tirik. HTTP port faqat Swagger (`/api`) uchun ochiladi.

Uchta qism bitta process ichida:

1. **`task-service/task-service.service.ts`** — loyihaning yuragi (~2400 qator).
   Barcha cronlar, 20 ta `loading_<bank>()` metodi, xabar formatlash.
2. **`bot/scenes/admin/`** — admin panel: parol → bank → valyuta → buy/sell
   qo'lda tahrirlash.
3. **`rates/`** — har bir bank uchun alohida scraper fayl.

### Ma'lumot oqimi

```
cron → loading_banks() → 19 ta scraper parallel (Promise.allSettled)
     → har biri (bank, currency) bo'yicha upsert: findOneBy → update yoki save
     → ratesRepository.find({ currency: USD })
     → canvas orqali PNG → bot.telegram.sendPhoto → fs.unlink
```

**`rates` jadvali — bitta bank+valyuta uchun bitta qator.** Tarix saqlanmaydi,
har safar ustiga yoziladi. `synchronize: true`, migration yo'q.

### Cronlar (barchasi `Asia/Tashkent`)

| Vaqt | Kunlar | Nima |
|---|---|---|
| 08:00 | har kuni | Matnli post (bozor + rasmiy kurs) |
| 09:20 | Du–Ju | Rasm + Best-5 rasm |
| 10:00 | Du–Ju | @pul_top_uzb kanalining ertalabki "ПРОГНОЗ" posti bo'yicha prognoz (kutuvchi; test kanal va ikkala ommaviy kanalga) |
| 14:10 | Du–Ju | Rasm (Best-5 siz) |
| 16:10 | Du–Ju | CBU rasmiy kursi (kutuvchi — pastga qarang) |
| har soat | har kuni | `every_30_seconds()` — nomi yolg'on, aslida `EVERY_HOUR` |

Kanal ID'lari `task-service.service.ts` da hardcoded (`test_channel_id`,
`dollrkurs_uzb_channel_id`, `dollrkurs_channel_id`).

⚠️ **Soatlik cron — DB'ni yangilab turadigan yagona doimiy mexanizm.** 08:00
dagi matnli post `loading_banks()` ni chaqirmaydi, DB'dan o'qiydi. Soatlik
cronni o'chirsangiz, 08:00 posti eskirgan ma'lumot bilan ketadi.

## CBU rasmiy kursi — muhim qoidalar

Bu qism bir marta prodda xato ma'lumot chiqargan, shuning uchun alohida
diqqat talab qiladi.

**CBU kursni oldingi ish kuni tushdan keyin e'lon qiladi, u ertasi kundan
amal qiladi.** Juma kuni e'lon qilinadigan kurs — dushanbaniki;
shanba/yakshanbaga alohida kurs belgilanmaydi.

**Ikkita endpoint bor va farqi hal qiluvchi:**

```
GET .../arkhiv-kursov-valyut/json/                  → BUGUN amal qilayotgan kurs.
                                                      Faqat yarim tunda o'zgaradi.
                                                      Ertangi kursni HECH QACHON ko'rsatmaydi.
GET .../arkhiv-kursov-valyut/json/all/<YYYY-MM-DD>/ → o'sha kunga amal qiladigan kurs.
                                                      Yangi e'lon faqat SHU YERDA ko'rinadi.
GET .../arkhiv-kursov-valyut/json/USD/<YYYY-MM-DD>/ → bitta valyuta uchun
```

Sanasiz endpointdan "ertangi kurs chiqdimi?" deb kutish — abadiy kutish
degani. Bir marta shu xatoga yo'l qo'yilgan.

**Sanali endpoint ham kelajak sana yoki dam olish kuni so'ralganda xato
qaytarmaydi — o'sha kunga amal qiladigan (oxirgi mavjud) kursni beradi.**
Shuning uchun javobdagi `Date` maydonini tekshirish shart.

Juma kuni e'lon qilinadigan kurs **dushanbaniki**. Shanbani so'rasangiz API
jumaning kursini qaytaradi, ya'ni "yangi emas" — shuning uchun
`findNextPublishedCbuRates()` keyingi 4 kunni ketma-ket sinab ko'radi.
Bayram kunlari ham shu tarzda o'tib ketiladi.

16:10 croni **darhol post qilmaydi**: `waitForNextCbuRates()` API'dagi `Date`
bugungidan keyingi sanaga o'zgarguncha har 5 daqiqada tekshirib kutadi
(5 soatgacha). Chiqmasa — umuman post qilmaydi. Eski kursni yangi deb
yuborgandan ko'ra hech narsa yubormagan yaxshi.

Kutish davomida `pm2 restart` qilinsa, o'sha kunlik post yo'qoladi.

`cbu.uz` bosh sahifasidagi widget'ni **scrape qilmang** — u ayni damda amal
qilayotgan kursni ko'rsatadi va aynan shu xatoga olib kelgan edi.

## Yangi bank qo'shish

1. `src/rates/<bank>.ts` — scraper yozing (axios+cheerio, undici yoki
   puppeteer — saytga qarab).
2. `src/rates/utils/enums.ts` — `Bank` enum'ga qo'shing. **Enum qiymati
   rasmda ko'rinadigan matn**, shuning uchun o'zbekcha nom yozing
   (masalan `XBUZ = 'XALQ BANKI'`).
3. `task-service.service.ts` — `loading_<bank>()` metodi (mavjudlaridan
   nusxa oling, upsert namunasi bir xil).
4. `loading_banks()` ichidagi ro'yxatga qo'shing — **aks holda metod yozilib
   ham hech qachon chaqirilmaydi** (hozir `loading_mkbank()` shu holatda).

**Yangi loader `saveRate()` dan foydalansin.** U kurs qiymatini
normallashtiradi va qoidani bitta joyda ushlab turadi:

```ts
await this.saveRate(Bank.X, Currency.USD, { buy: r.buy, sell: r.sell }, 'X');
```

Banklar "bu valyuta bilan ishlamaymiz" degan holatni har xil ifodalaydi —
DAVRBANK `"0,00"`, AGROBANK/SQB `0`, KDB `"N/A"`, ASAKABANK `"-"` —
hammasi `rateOrNull()` da null ga keltiriladi. Ikkala tomon ham null
bo'lsa qator o'chiriladi; bank xizmatni qayta boshlasa qator o'zi
tiklanadi. Faqat bir tomoni bo'lsa (masalan AGROBANK rublni sotadi, lekin
sotib olmaydi) o'sha tomon saqlanadi.

Javobda valyuta **umuman yo'q** bo'lsa qatorga tegmang — bu "xizmat yo'q"
emas, nosoz javob bo'lishi mumkin.

**Scraper hech narsa topolmasa xato tashlasin.** Bo'sh natija qaytarish
eng yomon holat: loader uni saqlaydi, log "saved" deb yozadi, bank esa
rasmdan bildirmay yo'qoladi. GARANTBANK shu tarzda bir necha kun bo'sh
qiymat yozib yurdi (sayt markup'i o'zgargan edi, eski selektorlar hech
narsa topmasdi).

**Sahifani scrape qilishdan oldin API bor-yo'qligini tekshiring.** Ko'p
sayt kurslarni o'zining ochiq API'sidan oladi; brauzerning network
panelidan uni topish oson. XALQ BANKI shu tarzda puppeteer'dan
`https://xb.uz/api/v1/external/client/exchange-rate/last-thirty-day`
so'roviga ko'chirildi: 60 soniyalik timeout o'rniga ~400 ms, hidratsiyani
kutish yo'q, DOM o'zgarishiga bog'liqlik yo'q.

**Bir sahifada bir nechta kurs jadvali bo'lishi mumkin.** GARANTBANK'da
uchta tab bor — "Kassada", "Ilovada", "Bankomatda" — va kurslari har xil,
lekin uchalasi bitta HTML ichida keladi. Bizga kassadagi (ofis) kurs
kerak, shuning uchun selektor tab paneliga cheklangan. Selektorni
`.exchange-table-item` ga qoldirsangiz uchala tab aralashib ketadi.

⚠️ Bankni ro'yxatdan olib tashlash yetarli emas: uning eski qatori `rates`
jadvalida qolib, rasmga tushaverdi. Kodda hech qanday DELETE yo'q.

## Rasm generatorlari

Faol ikkitasi (`node-canvas`):
- `rates/utils/enhanced_currency_generator.ts` — asosiy rasm (barcha banklar)
- `rates/utils/best-5.ts` — eng qulay 5 kurs

`image-generator.ts` va `enhanced_image_generator.ts` — o'lik, import
qilinmaydi.

Temalar: `light` (default), `dark` (`@dollar_kurs_uzb`), `kommers`.

⚠️ `canvas` paketi `package.json` da **deklaratsiya qilinmagan** — faqat
`text-to-image` orqali tranzitiv keladi.

## Deploy

Prod **Docker emas, pm2**: `root@5.182.26.114:/var/davo/currency-rates`,
process nomi `@currency-bot`.

```bash
cd /var/davo/currency-rates && git pull && yarn build && pm2 restart @currency-bot
pm2 logs @currency-bot --lines 50 --nostream
```

Serverda `package.json`/`yarn.lock` da commit qilinmagan puppeteer versiya
farqi bor — `git pull` unga tegmaydi.

Repodagi `Dockerfile`/`docker-compose.yml` hozir ishlatilmaydi. Docker'ga
o'tilsa, runner bosqichiga `apk add chromium` qo'shish kerak — hozir yo'q,
puppeteer ishlamaydi.

## Uslub

- Foydalanuvchiga ko'rinadigan barcha matn **o'zbekcha** (lotin) yoki
  **kirilcha** bo'lishi kerak. Ikkalasi `task-service/utils.ts` dagi
  `Translations` ob'ektida: `uz` va `kril` kalitlari.
- Yangi caption matni qo'shsangiz, **ikkala tilga ham** qo'shing.
- Bot scene'laridagi ba'zi matnlar hali inglizcha — bu qarz, namuna emas.

## Kurs qiymatlarini o'qishda tuzoq

`Number(null) === 0`. Shuning uchun `Number.isFinite(Number(v))` tekshiruvi
kursi yo'q bankni **0 so'm** deb ko'rsatib qo'yadi — best-5 rasmida u "eng
past sotish" ro'yxatini boshlab turadi. Bir marta prodda shunday bo'lgan
(GARANTBANK, bazada `sell=null`, rasmda `0`).

Kursni raqamga o'girayotgan har bir joyda null/bo'sh qiymat **oldindan**
ajratilishi va natija **musbat** ekani tekshirilishi shart:

```ts
if (v === null || v === undefined || v === '') return undefined;
const n = Number(v);
return Number.isFinite(n) && n > 0 ? n : undefined;
```

Hozir shunday qilingan joylar: `best-5.ts` va
`enhanced_currency_generator.ts` dagi `num()`, hamda
`task-service.service.ts` dagi ikkita `fmt()`.

Bazada haqiqiy nollar ham uchraydi (scraperlar 0 yozib qo'ygan) — ular ham
shu tekshiruv bilan ushlanadi.

## Bilib qo'yish kerak

- `uzrvb.uz/GetCallAuctionInfo.php` — **o'lik**, `07.10.2025` sanasida qotib
  qolgan. Yangi endpoint `cabinet.uzrvb.uz/api/call_auction` ishlaydi, lekin
  prognoz posti endi uni **ishlatmaydi**. Ochilish auksioni natijasi
  e'lon qilinguncha u bugungi `day` bilan, `change` = `"0,00"` va `price` =
  bugungi rasmiy kurs (joy tutuvchi) qaytaradi — qayta ishlatsangiz uni
  hech qachon post qilmang.
- 10:00 prognozi `t.me/s/pul_top_uzb` dan o'qiladi (`rates/pultop.ts`): bugungi
  eng birinchi "ПРОГНОЗ" posti, "Обновление" lar o'tkazib yuboriladi.
  "Tahminiy kurs" = bugungi CBU kursi (sanasiz endpoint) ± prognoz summasi;
  CBU olinmasa shu qator tushib qoladi. Kanal matn uslubini o'zgartirsa,
  scraper xato tashlaydi va post chiqmaydi — noto'g'ri post chiqishidan
  ko'ra shu yaxshi; loglarda `[PROGNOZ]` ni qidiring.
- `nbu.uz` vaqti-vaqti bilan `ECONNRESET` beradi. `Promise.allSettled` uni
  jim yutadi va eski NBU kursi rasmda qolaveradi.
- `every_minutes()` da `best5.filePath` **o'chirilmaydi** — `images/` papkasi
  asta-sekin to'ladi.
- `admin.menu.ts` da spinner `frames` ni `this.` siz ishlatadi; TypeScript uni
  DOM'ning `window.frames` deb qabul qiladi, Node'da esa `ReferenceError`
  bo'lib `try/catch` da jim yutiladi.
- `(bank, currency)` juftligida unique constraint yo'q — upsert qo'lda
  qilinadi, parallel yozuvda dublikat xavfi bor.
- Admin paroli `password.scene.ts` da hardcoded.

To'liqroq tahlil: `LOYIHA-HUJJATI.md`.
