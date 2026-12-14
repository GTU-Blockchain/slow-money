# Yapılacaklar

Görevi alan `(@?)` yerine adını yazar, bitince kutuyu işaretler. Teslim: **15 Aralık 2026 23:59 UTC** (16 Aralık 02:59 TR).

**Asla kesilmeyecekler (MVP):** USDC ve XAUt0 kavanozları, Anchor programı (5 instruction), MWA bağlantısı, doğrudan `deposit` ile yatırma (devnet), geri sayım ve "bozmasaydın ne olurdu" ekranı, demo modu, APK.

## Kurulum ve hesaplar
- [x] **ÖNCE BU (son gün 12 Aralık):** Hackathon'un ücretsiz CoinGecko Analyst key'ine başvur; cüzdan uçları Analyst+ istiyor. Key yalnızca Vercel env'e girer `(@ar0da)` — Analyst key Vercel'de (`COINGECKO_KEY_TYPE=pro`, Sensitive)
- [x] **ÖNCE BU (tüm ekip buna bağlı):** Monorepo iskeletini (`app/`, `program/`, `proxy/`), kök `package.json` komutlarını (`install:all`, `doctor`, `dev:proxy`, `dev:app`, `typecheck`, `lint`, `test`), `.gitignore` ve GitHub Actions `ci` iş akışını kur, `main` dalını koru (PR + yeşil `ci` zorunlu) `(@ar0da)` — PR #2
- [x] Ekip görev dağılımı (12 Aralık) `(@ar0da)` — Melik: uygulamanın zincir/kripto tarafı (çekim akışı, kavanoz listesi, "bozmasaydın ne olurdu", mainnet hedefleri); Büşra: UI, cila, bildirimler, atıf kontrolü; ar0da: proxy, UI tasarım taslağı, README/ekran görüntüleri/demo, release APK, teslim
- [x] ~~CoinGecko API key durumunu netleştir~~ (tamam: Analyst key Vercel'de); Jupiter API key ve Solana RPC (devnet + mainnet) anahtarlarını ayarla `(@ar0da)` — Helius devnet/mainnet RPC ve Jupiter key Vercel'de; `/health` hepsini `true` gösteriyor (12 Aralık)
- [x] XAUt0 ve PAXG resmi Solana mint adreslerini ve CoinGecko token ID'lerini doğrula, `docs/TECHNICAL.md`'ye işle `(@ar0da)` — USDC `EPjFWdd…` (SPL, `usd-coin`), XAUt0 `AymATz4…` (SPL, `tether-gold-tokens`), PAXG `5GgRAEm…` (Token-2022, `pax-gold`); `app/src/config.ts` ve `docs/TECHNICAL.md` güncellendi
- [x] `app/` için `npx solana-mobile@latest create` (`expo-kit-minimal`, TypeScript) şablonunu kur `(@ar0da)` — PR #2
- [x] Android Studio + emülatör (fakewallet), Anchor CLI + Solana CLI (devnet test SOL) kurulumu `(@ar0da)` — emülatör denemesi için `witness_pixel` AVD kullanılır

## Risk doğrulama testleri
- [x] (olmalı, mainnet hedefi) Jupiter Swap V2 `/build` + Anchor `deposit` tek v0 işlemine (≤ 1232 bayt, CU sınırı içinde) sığıyor mu test et (`maxAccounts` merdiveni dahil), sonucu `docs/TECHNICAL.md`'ye yaz `(Melik)` **Yapıldı (13 Aralık):** denenen rotalar sığıyor (en büyüğü 1069 bayt); `docs/TECHNICAL.md` → “Sığma testi”. `deposit` dahil simülasyon mainnet deploy gerektirir.
- [x] Token-2022 `transfer_checked` testi: genel Token-2022 mint'iyle LiteSVM'de geçti (PR #5). Kalan: gerçek XAUt0 ve PAXG mint hesaplarını mainnet'ten **salt okunur** çek (`solana account <mint> --output json`), LiteSVM'e yükle, yatır/talep/çek akışını çalıştır. Mainnet'e işlem gönderilmez. Uzantıları kontrol et: transfer ücreti (kasaya giren < yatırılan), transfer hook (hook programı + ek hesaplar), permanent delegate / freeze / pausable (README'de risk notu). Sonucu `docs/TECHNICAL.md`'ye yaz. Ön koşul: mint adresi doğrulama maddesi `(@ar0da)` — gerçek mainnet USDC, XAUt0 (SPL) ve PAXG (Token-2022, 8 uzantı, 0 bps ücret, kapalı hook, aktif permanent delegate) fixture'larıyla `program/tests/real-mints.ts` LiteSVM'de geçti (+100 bps ücret simülasyonu); risk notu `README.md`'ye eklendi
- [x] Android yerel bildirim testi: backend olmadan uygulama kapalıyken zamanlanmış çekim bildiriminin zamanında geldiğini emülatörde doğrula `(Büşra)` — PR #26: Samsung A35, CI debug APK, devnet, uygulama kapalı; 1 dk beklemede bildirim kilit açılışından ~45 sn sonra, 3 dk beklemede ~2 dk 14 sn sonra geldi (exact alarm izni yok, Android penceresi içinde). Demoda bu gecikmeyi hesaba kat
- [x] CoinGecko çağrı bütçesi ölçümü: ana ekran + geri sayım ekranının önbellekli çağrı sayısını ölç, TTL'leri sabitle `(@ar0da)` — **Ölçüldü (14 Aralık, canlı proxy):** uygulamanın istekleri tekrar oynatıldı (5 dk ana ekran + 5 dk geri sayım, dakikada bir fiyat + bir grafik), `/cg/usage` 11 istekte 12 kredi arttı (her istek 1 kredi; +1 `/key`). Bulgu: Vercel'de bellek içi önbellek neredeyse hiç tutmuyor (art arda 10 istekte 10 MISS); paylaşılan piyasa uçlarına `s-maxage` eklendi, Vercel CDN önbelleği kullanıcılar arasında paylaşılır (PR'da). Tek kullanıcı açık ekranda saatte ~62 kredi; 500.000 aylık kredi için sorun yok. TTL'ler aynı kaldı: fiyat 15 sn, kur 5 dk, grafik/OHLC 30 dk. CDN'den sonra HIT oranı yeniden kontrol edilecek

## Anchor programı (`program/`)
- [x] **ÖNCE BU (uygulama entegrasyonu buna bağlı):** `Jar` / `Vault` PDA şemasını, 5 instruction imzasını ve IDL'i sabitle (`create_jar`, `deposit`, `request_withdraw`, `cancel_withdraw`, `withdraw`) `(@ar0da)` — PR #5; IDL `app/src/idl/`
- [x] `create_jar` ve `deposit` (`token_interface` + `transfer_checked`, ham `u64` miktar) `(@ar0da)` — PR #5
- [x] `request_withdraw`, `cancel_withdraw` ve `withdraw` (`now >= withdraw_requested_at + delay_seconds`, `delay_seconds` değiştirilemez) `(@ar0da)` — PR #5
- [x] Demo modu desteği (devnet'te dakika cinsinden bekleme süresi; mainnet'te kapalı) `(@ar0da)` — program min 60 sn; `mainnet` feature ile 24 sa (PR #5)
- [x] Anchor birim ve entegrasyon testleri (erken çekim reddi, iptal sonrası yeniden talep, süre değiştirme girişimi yokluğu, SPL + Token-2022) `(@ar0da)` — 19 LiteSVM testi, SPL + Token-2022 (PR #5)
- [x] Devnet'e deploy et, Program ID'yi paylaş ve `docs/TECHNICAL.md`'ye işle `(@ar0da)` — `2HZfNNH89pwjMVX1c1UZe3mJW8YSvQDQFeptk77Sy9pu`, devnet smoke testi geçti (PR #6)

## Proxy ve CoinGecko (`proxy/`)
- [x] (olmalı) `/cg/wallet`: `/onchain/wallets/{address}/balances?networks=solana` (Analyst+), kısa önbellek (~60 sn), adres log'lanmaz `(@ar0da)` — PR #13, canlıda doğrulandı (12 Aralık)
- [x] (olmalı) `/cg/wallet-pnl`: `/onchain/wallets/{address}/pnl` (Analyst+), "spekülasyon ne kazandırdı/kaybettirdi" için `(@ar0da)` — PR #13, canlıda doğrulandı (12 Aralık)
- [x] **ÖNCE BU (app ekranları ve mock'lar buna bağlı):** Uygulama ↔ proxy veri sözleşmesini `docs/proxy-api.md` ve `proxy/src/contract.ts`'te sabitle, proxy'yi 1. günden Vercel'e yayına al `(@ar0da)` — https://slow-money.vercel.app (PR #2, #4)
- [x] Hono sunucu iskeleti, hız sınırı, hata/zaman aşımı yönetimi ve `ALLOWED_ORIGINS` `(@ar0da)` — PR #2
- [x] CoinGecko uçları ve önbellek: anlık fiyat + TL kuru (`/simple/price`), geçmiş seri (`/coins/{id}/market_chart`) `(@ar0da)` — PR #2, canlıda doğrulandı
- [x] CoinGecko OHLCV ucu (`/coins/{id}/ohlc`, "DCA vs panik" kartı için) (olmalı) `(@ar0da)` — `/cg/ohlc` (PR #2)
- [x] Jupiter Swap V2 `/build` ve Solana RPC yönlendirme uçları `(@ar0da)` — PR #13, canlıda doğrulandı (12 Aralık)
- [x] Proxy birim/sözleşme testleri `(@ar0da)` — PR #2

## Mobil uygulama (`app/`)
- [x] **ÖNCE BU (UI işleri buna bağlı):** UI tasarım taslağı (ana ekran, kavanoz oluşturma, kavanoz detayı, çekim/geri sayım, cüzdan); paylaşılabilir HTML ekranlar, Melik ve Büşra koda geçirir `(@ar0da)` — PR #11, `design/v4` + `design/DESIGN.md`, UI dili İngilizce
- [x] (olmalı) Cüzdan röntgeni ekranı: bağlanan adresin **mainnet** bakiyeleri (salt okunur) → stabil/altın, SOL ve büyükler, spekülatif yüzdeleri; "spekülatif kısmın %10'unu kavanoza taşı" → kavanoz oluşturma ekranını doldurur. Boş cüzdan/emülatör için mock ya da örnek adres `(Melik)` — **Not:** `/cg/wallet` canlıda (PR #13). Varlıkları **sembole göre değil**, `coingeckoCoinId` ya da bilinen mint adreslerine göre sınıflandır; kimliği olmayan token'ları spekülatif say. Test cüzdanında en büyük varlık, adı "ETH" olan ama gerçek ETH olmayan bir token'dı (fiyatı 17 $, `coingeckoCoinId: null`). Sembole bakılırsa sahte token'lar "büyükler" arasında görünür. Yanıt sayfalı (`perPage` 50); büyük cüzdanlarda toplam değer için `totalValueUsd` alanını kullan. **Yapıldı (13 Aralık):** `app/xray.tsx`, cüzdan ekranından açılır; başka bir adres elle de yazılabilir. PR #23; hata mesajları cihazda değil yalnızca birim testlerle doğrulandı.
- [x] CoinGecko atıf metnini ve logosunu resmi atıf rehberiyle karşılaştır (tarayıcıdan; sayfa Cloudflare arkasında) `(@ar0da)` — 14 Aralık: brand.coingecko.com/resources/attribution-guide okundu. Metin resmi seçeneklerden "Powered by CoinGecko API" yapıldı (Büşra, PR #34), coingecko.com bağlantısı (UTM'li) zaten vardı; logo zorunlu değil, ortaklık ima eden ifade yok
- [x] **ÖNCE BU (tüm ekranlar buna bağlı):** Proxy istemcisi + yerel mock katmanı (`EXPO_PUBLIC_USE_MOCKS=true`) ve MWA cüzdan bağlantısı `(@ar0da)` — mock katmanı + şablonun MWA bağlantısı (PR #2)
- [x] Ana ekran: kavanoz listesi, TL cinsinden hedef ve ilerleme halkası, CoinGecko atfı, "Not financial advice" notu `(Büşra: UI, taslağa göre; Melik: zincir verisi)` — zincir verisi: `fetchOwnerJars` + telefondaki ad/hedef + CoinGecko TL fiyatı; ekrana dönünce yenilenir. "Bu ay eklenen" tutarı canlı modda gösterilmez (kavanoz başına geçmiş okumak gerekir). 13 Aralık devnet uçtan uca denemesinde doğrulandı (witness_pixel + fakewallet)
- [x] Kavanoz oluşturma akışı: ad, TL hedef, varlık seçimi (USDC, XAUt0; PAXG vakit kalırsa), bekleme süresi (üretim: 24s / 3g / 7g; devnet demo modu: dk) → `create_jar` `(Büşra: UI, taslağa göre; create_jar bağlı)` — PR #16 (iki adım: form + inceleme/imza); 13 Aralık devnet denemesinde doğrulandı
- [x] Tek dokunuşla para ekleme: doğrudan `deposit` (devnet) `(@ar0da)`
- [x] İşlem katmanı: `app/src/services/` altında `create_jar` ve `deposit` işlemlerini IDL ile kuran, MWA ile imzalatan servis + cihazsız birim testleri; `jars/create.tsx`'i mock yerine buna bağla (görsel tasarım UI'daki arkadaşta) `(@ar0da)` — `app/src/solana/`
- [x] Emülatörde uçtan uca deneme: Fake Wallet / Phantom (devnet) bağlan → kavanoz aç → test mint'iyle yatır → explorer'da doğrula `(@ar0da)` — 11 Aralık, witness_pixel + fakewallet: kavanoz `3VtsbDYML8xnYUeL6HDXkY8tdxsQCLpZPD65uWe1y66i`, kasada 10 USDC. 13 Aralık (PR #16–#20 sonrası): oluştur → yatır → ana ekran listesi → talep → iptal → yeniden talep → çek, 8/8 geçti; kavanoz `E9Kjr5UBTkHaBiC9DdHJXF5CTL8WboBuQU2beSxWxniE`
- [x] **ÖNCE BU (emülatör denemesi buna bağlı):** Devnet test mint'leri (USDC, XAUt0 ve PAXG yerine) oluştur ve verilen adrese token gönderen faucet betiği yaz `(@ar0da)` — `npm run mints:devnet` / `npm run faucet:devnet -- <adres>`; adresler `app/src/config.ts`'te
- [ ] ~~(olmalı) Mainnet: programı deploy et, Jupiter swap + `deposit` (min-out) tek işlemde, `EXPO_PUBLIC_MAX_LIVE_USDC` tavanıyla küçük tutarla dene `(Melik)`~~ **Teslim sonrasına bırakıldı (14 Aralık).** Gerekçe: deploy ~1,7 SOL ister (~0,81 SOL programda kilitli kalır), mainnet'te en kısa bekleme 24 saat olduğu için demo zaten devnet'te çekilir, uygulamada swap kodu yok. Sığma testi yapıldı (PR #24). README'de "Local-Currency Roadmap" altında yol haritası olarak yazıldı
- [ ] README ve rapor: devnet/test mint notu; mainnet swap yapılamazsa yol haritası olarak yaz `(@ar0da)` — README taslağı `main`'de (PR #14); mainnet + swap yol haritası README'de (14 Aralık); rapor metni bekliyor
- [x] Çekim talebi (`request_withdraw`), geri sayım ekranı ve CoinGecko geçmiş verisiyle **"bozmasaydın ne olurdu"** karşılaştırması `(Melik)` — talep, geri sayım ve karşılaştırma ekranları; vitest + mock modda emülatör kontrolü + devnet simülasyonu (imzasız). 13 Aralık devnet uçtan uca denemesinde gerçek imzayla doğrulandı (talep → iptal → yeniden talep → süre dolmadan kilitli → çekme)
- [x] Yerel bildirim planlama ("Hâlâ istiyor musun?"), çekim onay (`withdraw`) ve iptal (`cancel_withdraw`) akışları `(Melik: withdraw/cancel; Büşra: bildirim)` — `withdraw`/`cancel_withdraw` akışları ve "Still want it?" ekranı hazır, 13 Aralık devnet denemesinde doğrulandı; bildirim PR #26 ile eklendi (yalnızca bağlı cüzdanın kendi kavanozları, dokununca çekim ekranı)
- [x] PAXG ikinci altın seçeneği (Token-2022 risk testi sonrası) (olmalı) `(Melik)` — 13 Aralık, emülatör + fakewallet, devnet test mint'i (Token-2022): oluştur → 0,1 yatır → talep → 1 dk bekle → çek → ana ekran; hepsi geçti, cüzdan bakiyesi 1 PAXG'ye döndü. Mainnet PAXG ile cihazda denenmedi
- [ ] ~~"TL ile yükle" onramp sandbox widget'ı veya borsa rehberi (olmalı) `(Büşra)`~~ **Teslim sonrasına bırakıldı (14 Aralık):** README "Local-Currency Roadmap" altında (TRY on-ramp → BiLira, uygulama içi yerel para yatırma rehberi)
- [x] Paylaşılabilir "DCA vs panik" kartı (CoinGecko OHLCV) (olmalı) `(@ar0da)` — `JarDetailScreen` altında `DcaVsPanicCard` + 90 günlük `/cg/ohlc` (`dcaVsPanic.ts`, `useDcaVsPanic.ts`, `Share.share`); birim ve bileşen testleriyle doğrulandı (cihazda denenmedi)
- [x] Haftalık birikim hatırlatma bildirimi (olmalı) `(@ar0da)` — kavanoz detayında isteğe bağlı "Weekly reminder" anahtarı (yalnızca sahibin kavanozunda); her pazar 19:00 yerel saatte tekrarlanan yerel bildirim, dokununca kavanozu açar (`src/notifications/weeklyReminder.ts`, `WeeklyReminderToggle.tsx`); birim ve ekran testleriyle doğrulandı, cihazda son APK ile denenecek

## Cila, APK ve yayın
- [x] Canlı modda ana ekranın yüklenmede takılı kalması: devnet RPC artık proxy (`/rpc?cluster=devnet`) üzerinden gidiyor, zincir ve proxy çağrılarına zaman aşımı eklendi `(@ar0da)`
- [x] Boş / yükleniyor / hata durumları, uygulama ikonu, yönlendirici olmayan copy kontrolü ("altın al" / "SPY al" yok) `(@ar0da)` — ikon PR #31 ile tamam; durumlar ve metin kontrolü release APK uçtan uca denemesinde 14 Aralık release APK denemesi: boş ana ekran, yükleniyor (ana ekran ~1 sn) ve uçak modunda hata + "Try again" doğrulandı; ham ağ hatası yerine anlaşılır metin ve X-Ray başlığı düzeltildi (bu PR). Yönlendirici metin bulunmadı
- [x] Para yatırma sayfasında klavye açıkken "Deposit" butonuna ilk dokunuş yalnızca klavyeyi kapatıyor, ikinci dokunuş işlemi başlatıyor (13 Aralık denemesi); kaydırma alanında `keyboardShouldPersistTaps="handled"` eksik olabilir `(Büşra)` — kavanoz detayı sayfasının `ScrollView`'ına `keyboardShouldPersistTaps="handled"` eklendi (sayfa kaydırma alanı dokunuşu yutuyordu); Samsung A35'te doğrulandı
- [x] Tüm CoinGecko ekranlarında atıf (attribution) ve "Not financial advice" notu doğrulaması `(@ar0da)` — 14 Aralık: ana ekran, oluşturma, kavanoz detayı, yatırma, çekim/geri sayım, "Still want it?", cüzdan ve X-Ray ekranlarının hepsinde atıf ve "Not financial advice" var
- [ ] İmzalı release APK derle, temiz Android emülatör/Seeker üzerinde sıfırdan kurulum ve uçtan uca akış testi yap `(@ar0da)` — release paketine `EXPO_PUBLIC_*` değerlerinin gömülmemesi düzeltildi (PR #21). Test release'i Melik ve Büşra'nın kalan işleri birleşince. **İlk test APK'sı (14 Aralık):** `main` `de33882`'den derlendi, release anahtarıyla imzalı (SHA-256 `1fe4aacc…1bd4`), devnet + demo modu + canlı veri; `witness_pixel`'de uçtan uca deneme **geçti** (temiz kurulum, oluştur → yatır → talep → uygulama kapalıyken bildirim, tam zamanında → iptal → çek; 10 devnet işlemi). Rapor ve ekran görüntüleri ar0da'nın bilgisayarında (`~/slowmoney-release/e2e-2026-12-14/`). Haftalık hatırlatma gelince son APK yeniden derlenecek. İmzalama anahtarı hazır (14 Aralık): `~/keys/slowmoney-release.keystore`, alias `slowmoney`, repo dışında; şifre yalnızca ar0da'da

## Demo ve teslim
- [ ] `README.md` zorunlu bölümleri: kurulum, `.env.example`, demo modu açıklaması, "How CoinGecko API is used", "How Solana Mobile is used", "Not financial advice", yerel para yol haritası (`docs/idea.md`'den), test ortamı ve APK bağlantısı `(@ar0da)` — bölümler PR #14'te yazıldı; ekran görüntüleri, APK ve video bağlantıları eksik
- [ ] `README.md` için 2–4 ekran görüntüsü ya da GIF `(@ar0da)`
- [x] Demo senaryosu (kavanoz aç → tek işlemle yatır → çekim iste → geri sayım & "bozmasaydın ne olurdu" → bildirim → çek / iptal) `(@ar0da)` — `docs/DEMO.md` (PR #14); kayıttan önce gözden geçir
- [ ] ≤ 3 dk demo videosu (demo modunda dakika gecikmesiyle tam akış), herkese açık bağlantı `(@ar0da)`
- [ ] Superteam Earn'de teslim (15 Aralık 2026 23:59 UTC öncesi) `(@ar0da)`

## Kesme sırası

Zaman yetmezse ilk kesilen en üstte (xStocks, ana ekran widget'ı, BiLira ve diğer ülkeler zaten MVP kapsamı dışındadır):

1. Haftalık birikim hatırlatması
2. "TL ile yükle" onramp sandbox entegrasyonu
3. Paylaşılabilir "DCA vs panik" kartı (OHLCV)
4. PAXG ikinci altın seçeneği (MVP yalnızca USDC + XAUt0 ile çıkar)
