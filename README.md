# ClearCut AI — Professional AI Background Remover

Zamonaviy SaaS uslubida qurilgan, rasmlardan orqa fonni avtomatik olib tashlaydigan professional veb-platforma.

## Asosiy imkoniyatlar
- **Haqiqiy AI segmentatsiya:** Brauzer ichida ishlaydigan neyron tarmoq (`@imgly/background-removal` WebAssembly AI) orqali API kalitsiz ham 100% ishlaydi, shuningdek `.env` orqali `REMOVE_BG_API_KEY` kiritilsa xavfsiz Node.js backend proksi orqali Cloud AI rejimida ishlaydi.
- **Ko‘p format va Batch yuklash:** PNG, JPG, WebP rasmlarini bir nechta fayl ko‘rinishida yuklash, Drag & Drop hamda `Ctrl+V` (Clipboard Paste).
- **Fon muharriri:** Shaffof fon (Transparent), tayyor ranglar palitrasi, studiya gradientlari, maxsus fon rasmi yuklash, fon xiralashuvi (Blur), soya (Drop Shadow) va obyekt masshtabi.
- **Oldin / Keyin (Before / After) taqqoslash:** Interaktiv slayder yordamida asl rasm va AI natijasini real vaqtda solishtirish.
- **Kesish (Crop) va O‘lcham (Resize):** Erkin yoki 1:1, 4:5, 16:9 proporsiyalarda kesish hamda piksel o‘lchamlarini o‘zgartirish.
- **Eksport:** Tayyor natijani shaffof **PNG** yoki sifat sozlamali **JPG** formatida bittalab yoki barchasini birdan yuklab olish.

## Ishga tushirish

1. Loyiha papkasida terminali oching va kerakli kutubxonalarni o‘rnating:
   ```bash
   npm install
   ```

2. (Ixtiyoriy) Cloud AI API kalitidan foydalanish uchun `.env.example` faylidan nusxa olib `.env` yarating:
   ```bash
   cp .env.example .env
   ```
   *Eslatma: API kalit kiritilmasa ham loyiha o‘zining ichki AI neyron tarmog‘i orqali to‘liq ishlaydi.*

3. Serverni ishga tushiring:
   ```bash
   npm start
   ```

4. Brauzerda oching: `http://localhost:3000`
