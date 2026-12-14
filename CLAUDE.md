# CLAUDE.md: Slow Money

Bu dosyayı bu repoda çalışan her Claude Code oturumu okur. Kısa tut, karar değiştikçe güncelle.

## Proje

Solana Mobile (Seeker) için native Android uygulaması ve on-chain Anchor kumbarası. Kullanıcı cüzdanındaki kriptonun bir kısmını gerçek varlıklara (USDC, tokenlaştırılmış altın — MVP'de XAUt0; ileride PAXG ve xStocks) kısaltılamayan bir çekim gecikmesinin arkasına kilitler; hedef ve ilerleme CoinGecko verisiyle yerel para (TL) cinsinden gösterilir.

CoinGecko × Superteam Long Tail hackathonu, **Seeker Mobile Apps with CoinGecko Data** track. Teslim: **15 Aralık 2026 23:59 UTC** (16 Aralık 02:59 TR).

Ayrıntılar: `docs/idea.md` (ürün kavramı ve kapsam), `docs/TECHNICAL.md` (mimari, Anchor programı, akışlar, açık sorular), `docs/TODO.md` (görevler, kesme sırası). Bir göreve başlamadan önce ilgili bölümü oku.

## Repo yapısı

```
app/      Android uygulaması (npx solana-mobile@latest create, expo-kit-minimal, MWA)
program/  Anchor programı (on-chain kumbara kasası ve gecikme kilidi)
proxy/    Node + TypeScript (Hono) proxy; 1. günden Vercel'de yayında (API key'ler sadece burada)
docs/     idea.md, TECHNICAL.md, TODO.md, proxy-api.md
.github/  CI
```

**App şablonu ve dili:** `expo-kit-minimal`, TypeScript, Expo + React Native, MWA.

## Asla yapma

- **Hiçbir API key, sır, özel anahtar ya da seed phrase'i** koda, commit'e, log'a, test fixture'ına, issue'ya yazma. Gerçek değerler yalnızca `proxy/.env` (`.gitignore`'da) ve Vercel ortam değişkenlerinde durur.
- `app/` içine API key koyma. `EXPO_PUBLIC_*` değerleri APK'ya gömülür; orada yalnızca proxy adresi, program ID ve güvenli bayraklar bulunur.
- `.env` dosyalarını commit'leme ya da okuyup içeriğini çıktıya yazma.
- Bir kavanozun çekim bekleme süresini (`delay_seconds`) oluşturulduktan sonra kısaltacak ya da değiştirecek bir instruction, arka kapı veya UI yolu ekleme.
- Arayüz metinlerinde "altın al", "SPY al", "hisse al" gibi yatırım yönlendirmesi yapma. Varlığı kullanıcı seçer; uygulama yalnızca birikimi ve beklemeyi yönetir.
- Kullanıcı açıkça istemeden mainnet'e gerçek işlem gönderme. Önce devnet; canlı modda `EXPO_PUBLIC_SIMULATE_ONLY=true` ve küçük tutar üst sınırını koru.
- `main`'e doğrudan push etme. Her iş kendi dalında, PR + yeşil `ci` ile.
- Test atlamak/devre dışı bırakmak için kod yazma.

## Değişmez kurallar (ürün)

- `delay_seconds` kavanoz oluşturulurken sabitlenir ve sonradan değiştirilemez. `withdraw` yalnızca `now >= withdraw_requested_at + delay_seconds` olduğunda çalışır.
- Fonlar program kasasında (PDA) durur, çekim yetkisi yalnızca kavanoz sahibindedir; zincirde zorunlu kılınan tek kural gecikmedir.
- Hedef tutar (örn. TL cinsinden) yalnızca ekranda gösterilir; zincir üstünde oracle kullanılmaz.
- Anchor programında `token_interface` + `transfer_checked` kullanılır (hem klasik SPL hem Token-2022 desteği).
- Zincirde ham token miktarları (`u64`) saklanır; Token-2022 Scaled UI Amount (örn. ileride xStocks) çarpanı yalnızca UI katmanında uygulanır.
- **Demo modu:** Devnet'te bekleme süresi dakika cinsindendir; `README.md`'de açıkça belgelenir.
- Ekranlarda ve `README.md`'de **"Not financial advice"** notu bulunur.
- CoinGecko verisi gösterilen her ekranda görünür **CoinGecko atfı (attribution)** bulunur.
- UI geliştirmesi mock veriyle başlar (`EXPO_PUBLIC_USE_MOCKS=true`); mock veri canlı işleme asla geçmez.
- MVP dışı (sonraya bırakıldı): xStocks (SPYx/QQQx), BiLira (TRYB), widget, diğer ülkeler.

## Proxy

- Uygulama dış API çağrıları için yalnızca proxy ile konuşur (cüzdan imzası MWA ile).
- Proxy yalnızca izinli uçları iletir, işlem imzalamaz, fonlara erişmez.
- Tek istisna: `POST /faucet` yalnızca devnet test token'ları için ayrılmış bir musluk cüzdanından transfer imzalar; kullanıcı fonlarına asla dokunmaz ve devnet dışındaki hiçbir kümede çalışmayı reddeder.
- Uygulama ↔ proxy veri sözleşmesi `docs/proxy-api.md` ve `proxy/src/contract.ts`'te birlikte tutulur. Birini değiştirirsen ikisini aynı PR'da güncelle.
- Önbellek zorunludur (özellikle CoinGecko key paylaşılıyorsa): fiyat saniyeler, TL kuru birkaç dakika, geçmiş grafik / OHLCV uzun, Jupiter teklifi ve bakiyeler önbelleksiz.

## Komutlar

- Kök: `npm run install:all` · `npm run doctor` · `npm run dev:proxy` · `npm run dev:app` · `npm run typecheck` · `npm run lint` · `npm test`
- Program: `cd program && anchor build` · `npm test` (LiteSVM, validator gerekmez; saat ileri sarılarak gecikme test edilir) · `anchor deploy --provider.cluster devnet`
- Proxy: `cd proxy && npm run dev` · `npm run typecheck` · `npm run lint` · `npm test` · `npm run build`
- App: `cd app && npm run dev` · `npx tsc --noEmit` · `npm run lint:check` · `npm test` · `npm run android`
- CI: `.github/workflows/ci.yml`

## Çalışma şekli

- Önce doküman ve doğrulama: riskli varsayımları erken test et, sonuçlarını `docs/TECHNICAL.md`'ye işle.
- Dal adları: `feat/...`, `fix/...`, `docs/...`, `chore/...`. Küçük PR'lar; `main` korumalıdır (PR + yeşil `ci` zorunlu).
- Commit mesajları ve PR başlık/açıklamaları **İngilizce** yazılır.
- Bir `[Açık]` konuyu kararlaştırırsan `docs/TECHNICAL.md`'yi güncelle.
- Görevi alırken `docs/TODO.md`'de `(@?)` yerine adını yaz, bitince kutuyu işaretle.
- Belirsizlikte tahmin etme, sor; mint adresi, fiyat ya da API limiti uydurma.
