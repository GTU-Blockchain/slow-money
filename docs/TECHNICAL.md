# Teknik Dokümantasyon

Slow Money'nin nasıl çalıştığının kısa özeti. `[Açık]` işaretli konular henüz karar verilmemiş ya da test edilmemiştir. Ürün kapsamı ve bağlam için bkz. `docs/idea.md`.

## Mimari

```
Android uygulaması (Seeker) ──MWA──> Cüzdan (Phantom / Fake Wallet / Seed Vault)
        │
        ├──> Proxy (Hono / Vercel; API key'ler burada) ──> CoinGecko API
        │                                               ├─> Jupiter Swap V2 /build
        │                                               └─> Solana RPC
        │
        └──(imzalı işlem, RPC üzerinden)──> Anchor Programı (Slow Money Vault PDA)
```

| Bileşen | Görevi | Teknoloji |
|---|---|---|
| Android uygulaması | Kavanoz ekranları, hedef/ilerleme halkası, geri sayım ve "bozmasaydın ne olurdu" ekranı, yerel bildirim, işlem kurma | `npx solana-mobile@latest create` (`expo-kit-minimal`), TypeScript, Expo + React Native, MWA |
| Cüzdan | İşlemleri imzalamak | Mobile Wallet Adapter (MWA) |
| Anchor programı (`program/`) | Kavanoz durumu, kasa PDA, kısaltılamayan çekim gecikmesi | Rust + Anchor (`anchor-spl::token_interface`) |
| Proxy (`proxy/`) | API key saklama, istek yönlendirme, önbellek, hız sınırı | Node + TypeScript (Hono), yerelde Node, canlıda Vercel (1. günden yayında) |
| CoinGecko | Anlık fiyat, TL kuru (`vs_currencies=try`), geçmiş fiyat serisi (`market_chart`), OHLCV | REST API (yalnızca proxy üzerinden) |
| Jupiter | Tek işlemde takas + yatırma için ham swap talimatları | Swap V2 `/build`, ExactIn (proxy üzerinden) |
| Solana RPC | Kavanoz hesapları, bakiye okuma, simülasyon ve işlem gönderimi | Helius / QuickNode (önce devnet) |

Uygulama hiçbir API key taşımaz ve özel anahtar görmez. Proxy normalde işlem imzalamaz ve fonlara erişmez — tek bilinçli istisna aşağıda belgelenen devnet test-token musluğudur (`POST /faucet`). Uygulama ↔ proxy veri biçimi `docs/proxy-api.md` ve `proxy/src/contract.ts`'te birlikte tanımlanır; biri değiştiğinde diğeri aynı PR'da güncellenir.

## Anchor programı (`program/`)

### İlkeler

- Fonlar programın kontrolündeki kasa token hesabında (PDA) durur; çekim yetkisi yalnızca kavanoz sahibindedir (`owner`).
- Zincir üstünde zorunlu kılınan tek kural bekleme süresidir (`delay_seconds`).
- Hedef tutar (örn. 40.000 TL) yalnızca ekranda gösterilir; zincir üstünde oracle kullanılmaz.
- Tüm token transferlerinde `anchor_spl::token_interface` (`Mint`, `TokenAccount`, `TokenInterface`) ve `transfer_checked` kullanılır. Böylece klasik SPL (USDC) ve Token-2022 (PAXG, ileride xStocks) aynı programla desteklenir.
- Zincirde her zaman ham token miktarı (`u64`) tutulur. Token-2022 Scaled UI Amount (örn. ileride xStocks) çarpanı yalnızca UI katmanında uygulanır.

### Hesaplar ve PDA'lar

- **`Jar` hesabı (PDA):** Seeds `[b"jar", owner.key().as_ref(), &jar_id.to_le_bytes()]` (`jar_id: u64` istemci tarafından seçilir; `#[derive(InitSpace)]`, 8 + 106 = 114 bayt). Kavanoz adı ve TL hedefi zincirde tutulmaz, yalnızca uygulama yerel depolamasında saklanır.
  - `owner: Pubkey` — kavanozun sahibi (yatırma, talep, iptal ve çekim için tek yetkili; değiştirilemez)
  - `mint: Pubkey` — kavanozun kabul ettiği SPL Token veya Token-2022 mint'i (değiştirilemez)
  - `jar_id: u64` — kullanıcı bazlı kavanoz kimliği
  - `delay_seconds: i64` — kavanoz açılırken sabitlenir, **asla değiştirilemez**
  - `created_at: i64` — kavanozun oluşturulduğu `Clock::unix_timestamp` zamanı
  - `pending_withdraw_amount: u64` — bekleyen çekim tutarı (`0` ise aktif talep yok)
  - `withdraw_requested_at: i64` — talebin `Clock::unix_timestamp` zamanı (`0` ise aktif talep yok)
  - `bump: u8` — `Jar` PDA kanonik bump değeri
  - `vault_bump: u8` — `Vault` PDA kanonik bump değeri
- **`Vault` token hesabı (PDA):** Seeds `[b"vault", jar.key().as_ref()]`, `token::mint = mint`, `token::authority = jar`, `token::token_program = token_program`. `create_jar` içinde geçirilen token programıyla oluşturulur; sonraki tüm ilgili instruction'larda `jar.vault_bump` ve token programı kısıtlarıyla doğrulanır.

### Instruction'lar (5 adet)

Tüm instruction'lar yalnızca kavanoz sahibi (`owner`) tarafından imzalanır (`has_one = owner` + `Jar` PDA seed doğrulaması). Her instruction ilgili Anchor olayını (`#[event]`) yayınlar.

| Instruction | İmzalayan | İşlev | Kontroller |
|---|---|---|---|
| `create_jar(jar_id, delay_seconds)` | `owner` | `Jar` PDA ve `Vault` token hesabını oluşturur, `delay_seconds` ve `created_at` değerlerini sabitler | `MIN_DELAY_SECONDS <= delay_seconds <= MAX_DELAY_SECONDS` (`DelayTooShort`, `DelayTooLong`); `mint` geçirilen `token_program`'a ait olmalı. `delay_seconds`, `owner` veya `mint`'i değiştiren hiçbir instruction yoktur. `JarCreated` yayınlar. |
| `deposit(amount)` | `owner` | Sahibin token hesabından (`owner_token_account`) `Vault`'a `transfer_checked` ile ham miktar aktarır | `amount > 0` (`ZeroAmount`); `jar` (`owner`, `mint`, PDA), `vault` (PDA, `mint`, `jar`, `token_program`) ve `owner_token_account` (`owner`, `mint`, `token_program`) eşleşmeli. Bekleyen çekim talebi varken de izin verilir; Jupiter swap ile aynı işlemde çağrılabilir. `Deposited` yayınlar. |
| `request_withdraw(amount)` | `owner` | Çekim talebi başlatır: `pending_withdraw_amount` ve `withdraw_requested_at = Clock::unix_timestamp` yazar | `amount > 0` (`ZeroAmount`), aktif talep olmamalı (`WithdrawAlreadyPending`), `amount <= vault.amount` (`InsufficientVaultBalance`), `now + delay_seconds` taşmamalı (`Overflow`); `jar` ve `vault` PDA doğrulanır. `WithdrawRequested` yayınlar. |
| `cancel_withdraw()` | `owner` | Bekleyen çekim talebini sıfırlar (`pending_withdraw_amount = 0`, `withdraw_requested_at = 0`) | Aktif talep olmalı (`NoPendingWithdraw`); `jar` PDA + `has_one = owner` doğrulanır. Fonlar kasada kalır. `WithdrawCancelled` yayınlar. |
| `withdraw()` | `owner` | `Jar` PDA imzasıyla `Vault`'tan `owner_token_account`'a `transfer_checked` yapar ve talebi sıfırlar | Aktif talep olmalı (`NoPendingWithdraw`), checked `withdraw_requested_at + delay_seconds` (`Overflow`) ve **`now >= unlock_at`** (`DelayNotElapsed`), `pending_withdraw_amount <= vault.amount` (`InsufficientVaultBalance`); `jar`, `vault`, `mint`, `token_program` ve `owner_token_account` doğrulanır. `Withdrawn` yayınlar. |

### Hata kodları (`SlowMoneyError`)

| Kod | Hata | Koşul |
|---|---|---|
| `6000` | `DelayTooShort` | `delay_seconds < MIN_DELAY_SECONDS` (devnet'te 60 sn; `--features mainnet` ile 86.400 sn) |
| `6001` | `DelayTooLong` | `delay_seconds > MAX_DELAY_SECONDS` (`31_536_000` sn / 365 gün) |
| `6002` | `ZeroAmount` | `deposit` veya `request_withdraw` içinde `amount == 0` |
| `6003` | `WithdrawAlreadyPending` | Zaten aktif bir çekim talebi varken yeni `request_withdraw` çağrısı |
| `6004` | `NoPendingWithdraw` | Aktif çekim talebi yokken `cancel_withdraw` veya `withdraw` çağrısı |
| `6005` | `DelayNotElapsed` | `withdraw` sırasında `now < withdraw_requested_at + delay_seconds` |
| `6006` | `InsufficientVaultBalance` | İstenen veya bekleyen çekim tutarı `vault.amount` değerinden büyük |
| `6007` | `Overflow` | Checked zaman damgası toplamında taşma (`withdraw_requested_at + delay_seconds`) |

### Gecikme kuralı ve Demo modu

- Üretim seçenekleri: **24 saat** (`86_400` sn), **3 gün** (`259_200` sn), **7 gün** (`604_800` sn). Üst sınır **365 gün** (`MAX_DELAY_SECONDS = 31_536_000` sn).
- `delay_seconds` oluşturulduktan sonra değiştirilemez.
- **Demo modu:** 3 dakikalık hackathon videosunda 7 günlük bekleme gösterilemeyeceği için devnet'te bekleme süresi dakika cinsinden (örn. 1–5 dk) seçilebilir. Demo modu `README.md`'de açıkça belgelenir. Mainnet derlemesinde dakika cinsinden süreler kapalı tutulur (`MIN_DELAY_SECONDS`: varsayılan derlemede `60` sn; `--features mainnet` ile `86_400` sn).

> **Karar (11 Aralık):** Program önce **devnet**'te geliştirilir ve para ekleme **doğrudan `deposit`** ile test edilir. Jupiter devnet'te gerçek likidite sunmadığı için swap + `deposit` tek işlemi devnet'te denenemez. Devnet'te XAUt0/PAXG olmadığı için bu varlıklar **kendi test mint'lerimizle** temsil edilir (README'de belirtilir); fiyatlar CoinGecko'dan gerçek varlıklara göre gösterilir.
>
> **Hedef (vakit kalırsa) — mainnet swap:** Aynı program mainnet'e deploy edilir (kod ağdan bağımsızdır; değişen yalnızca program ID, RPC, mint adresleri ve demo alt sınırıdır). Swap + `deposit` önce **min-out yaklaşımıyla** yapılır: `deposit(amount = otherAmountThreshold)`; programda değişiklik gerekmez, artık (dust) kullanıcının cüzdanında kalır. Bakiye farkını yatıran ayrı instruction sonraya kalır. Mainnet denemeleri `EXPO_PUBLIC_MAX_LIVE_USDC` tavanıyla, küçük tutarla yapılır. Yapılamazsa README ve raporda yol haritası olarak anlatılır.

## Yatırma akışı (Jupiter Swap + Deposit) — mainnet hedefi

İki yol vardır:

1. **Doğrudan yatırma:** Kullanıcının elinde zaten kavanoz varlığı (örn. USDC veya XAUt0) varsa tek MWA imzasıyla doğrudan `deposit` çağrılır.
2. **Tek dokunuşla takas + yatırma:** Kullanıcı cüzdanındaki başka bir token'ı (örn. SOL, memecoin veya USDC → XAUt0) tek atomik işlemde takas edip kasaya yatırır.

### Tek işlem talimat sırası

Jupiter Swap V2 `/build` (ExactIn) kullanılır (`/order` özel talimat eklemeye izin vermez).

| Sıra | Talimat | Kaynak |
|---|---|---|
| 1 | Compute unit limit (`SetComputeUnitLimit`) | Jupiter / Uygulama |
| 2 | Compute unit fiyatı (`SetComputeUnitPrice`) | Jupiter |
| 3 | Setup talimatları | Jupiter |
| 4 | Swap talimatı (çıktı kullanıcının hedef varlık ATA'sına) | Jupiter |
| 5 | Slow Money `deposit` (`transfer_checked`: kullanıcı ATA → `Vault`) | Uygulama / Anchor |
| 6 | Cleanup talimatı (varsa) | Jupiter |
| 7 | `otherInstructions`, `tipInstruction` (varsa) | Jupiter |

- **Boyut sınırı:** İşlem 1232 baytı aşarsa `maxAccounts` 64 → 40 → 30 → 20 düşürülür; yine sığmazsa kullanıcıya açık uyarıyla iki işlemli yedeğe düşülür (risk testi sonucu güncellenecek).
- **Slippage ve `deposit` miktarı:** ExactIn swap çıktısı değişebildiği için 5. adımda `deposit`'e `otherAmountThreshold` (minimum garanti çıktı) mı verileceği yoksa swap sonrası bakiye farkının mı yatırılacağı `[Açık]`.
- **İmza ve gönderim:** İmza öncesi ön simülasyon (`sigVerify: false`), ardından tek MWA `signTransactions` çağrısı. `EXPO_PUBLIC_SIMULATE_ONLY=true` iken yalnızca imzalı simülasyon yapılır, işlem yayınlanmaz.

### Sığma testi (13 Aralık, mainnet, salt okunur)

Proxy `/jup/build` çıktısına `SetComputeUnitLimit` ve `deposit` (tutar = `otherAmountThreshold`) eklenip v0 işlemi Lookup Table'larla derlendi. Hiçbir şey imzalanmadı ya da gönderilmedi. Sınır 1232 bayt.

| Rota (`maxAccounts` verilmeden) | İşlem boyutu (bayt) | Swap CU (simülasyon) |
| --- | --- | --- |
| USDC → XAUt0 | 627 | 62.738 |
| USDC → PAXG | 735 | 164.086 |
| SOL → USDC | 1069 | 185.813 |
| SOL → XAUt0 | 697 | 64.819 |
| SOL → PAXG | 871 | 257.049 |

- `deposit` devnet'te 9.656 CU harcıyor. En pahalı rotayla toplam yaklaşık 267.000 CU.
- Jupiter CU limiti talimatı göndermiyor; uygulama `SetComputeUnitLimit`'i kendisi eklemeli.
- `maxAccounts` merdiveni bu rotalarda gerekmedi. `maxAccounts=20` işlemi küçültüyor ama bazı çiftlerde rota bulamıyor (SOL → PAXG).
- Sınır: program mainnet'te olmadığı için `deposit` dahil işlem simüle edilemedi (boyut hesapta yer tutucu adreslerle, CU yalnızca swap için). Rotalar anlıktır, başka bir anda farklı olabilir.

## Çekim, geri sayım ve "Bozmasaydın ne olurdu" akışı

1. **Çekim talebi:** Kullanıcı tutarı seçer → MWA ile `request_withdraw` imzalar → zincirde `withdraw_requested_at` kaydedilir.
2. **Geri sayım ekranı:** Kalan süre `withdraw_requested_at + delay_seconds - now` üzerinden gösterilir. Aynı ekranda CoinGecko geçmiş verisiyle (`/coins/{id}/market_chart`) **"bozmasaydın ne olurdu"** karşılaştırması gösterilir (kilitli varlığın getirisi, çekilseydi ne olacağı ve meme coin / piyasa ortalamasıyla karşılaştırma).
   - **Karar (13 Aralık), karşılaştırma:** Kasadaki miktar için "yatırdığından beri" (yatırma anındaki fiyatlarla maliyet, çekmelerde ortalama maliyet) bugünkü değerle karşılaştırılır. Kasadaki en eski para 1 günden yeniyse ya da zincirdeki geçmiş bakiyeyi açıklamıyorsa (yalnızca son 10 işlem okunur) "aynı miktar 30 gün önce" gösterilir. Meme coin / piyasa ortalaması karşılaştırması yapılmadı.
3. **Yerel bildirim:** Backend gerektirmeden Android'in yerel zamanlayıcısıyla bekleme bitimine bildirim kurulur: *"Hâlâ istiyor musun?"*. Bildirim çekim ekranını açar: **Çek** (`withdraw`) ya da **İptal et** (`cancel_withdraw`). İptal edilirse zamanlanmış bildirim de temizlenir.
4. **Paylaşılabilir kart (vakit kalırsa):** CoinGecko OHLCV verisiyle "DCA vs panik" kartı.

**Dil ve yasal not:** Uygulama hiçbir ekranda "altın al" ya da "SPY al" demez; varlığı kullanıcı seçer. Ekranlarda ve `README.md`'de *"Not financial advice"* notu bulunur.

## CoinGecko kullanımı ve proxy önbelleği

Tüm CoinGecko istekleri `proxy/` üzerinden gider. API key yalnızca `proxy/.env` ve Vercel ortam değişkenlerindedir. Veri gösterilen her ekranda görünür CoinGecko atfı bulunur.

| Veri | CoinGecko ucu | Kullanım | Önerilen önbellek |
|---|---|---|---|
| Anlık token fiyatları | `/simple/price` (`vs_currencies=usd,try`) | Kavanoz değeri, hedefe ilerleme halkası | Saniyeler (örn. 15–30 sn) `[Açık]` |
| TL kuru | `/simple/price` (`vs_currencies=try`) | Yerel para cinsinden hedef ve bakiye | Birkaç dakika (örn. 300 sn) `[Açık]` |
| Geçmiş seri | `/coins/{id}/market_chart` | Geri sayım ekranında "bozmasaydın ne olurdu" | Uzun (örn. 15–60 dk) `[Açık]` |
| OHLCV | `/coins/{id}/ohlc` | Paylaşılabilir "DCA vs panik" kartı (vakit kalırsa) | Uzun (örn. 15–60 dk) `[Açık]` |
| Jupiter swap teklifi | — (Jupiter `/build`) | Tek işlemde takas + yatırma | Yok (her imzadan önce taze) |
| Kavanoz durumu / bakiye | — (Solana RPC) | Kavanoz bakiyesi ve çekim talebi | Yok |

Tap & Swap Pay ile aynı CoinGecko key'inin paylaşılma ihtimali olduğu için önbellek ve hız sınırı zorunludur. Kesin TTL'ler çağrı bütçesi testiyle belirlenecektir.

## Varlık tablosu

`docs/idea.md`'deki 10 Aralık araştırmasına dayanır. Doğrulanmamış mint adresleri uydurulmaz; testten önce resmi kaynaklardan doğrulanıp sabit kodlanır.

| Varlık | Token standardı | Mint adresi | Kasa ve likidite notu | Kapsam |
|---|---|---|---|---|
| **USDC** | Klasik SPL (`Tokenkeg…`, 6 ondalık) | Mainnet: `EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v` (Circle) · Devnet: kendi test mint'imiz (`HnquGoqBTyX4icuxmy5F6EbmdDoe3GEeBBPi5aY6BQpu`) | Uzantı yok; mint ve freeze yetkisi Circle'da. Derin likidite; giriş kapısı varlığı | **MVP (kesin)** |
| **XAUt0** (Tether Gold, LayerZero OFT) | Klasik SPL (`Tokenkeg…`, 6 ondalık) | Mainnet: `AymATz4TCL9sWNEEV9Kvyz45CHVhDZ6kUgjTJPzLpU9P` (USDT0 / TENET, OFT `XWxJJE…GtKR`) · Devnet: kendi test mint'imiz (`2GNiEqPkZeHsLP7Zh898ZWXF6HsqmJ1Am7ZTGbZQD9E6`) | Uzantı yok; mint ve freeze yetkisi `9FJsE8…Y7Sy`'de. 1:1 XAUt karşılıklı, Everdawn Labs / USDT0 işletiyor | **MVP (yıldız varlık)** |
| **PAXG** (Paxos Solana) | Token-2022 (`TokenzQd…`, 6 ondalık) | Mainnet: `5GgRAEmv8ZxF2PR5hY72Qs5x1bnQ6UK2RbTPoqJ3wSwW` (Paxos) · Devnet: kendi test mint'imiz (`CQNYx2mkRyNFMZ8cioR7126beF4aWXgRC6G8KRAbbYAz`) | 8 uzantı: `PermanentDelegate`, `MintCloseAuthority`, `TransferFeeConfig` (şu an 0 bps / 0 tavan, yetki Paxos'ta), `TransferHook` (şu an kapalı / `1111…1111`, yetki Paxos'ta), `ConfidentialTransferMint`, `ConfidentialTransferFeeConfig`, `MetadataPointer`, `TokenMetadata`. `Pausable` / `DefaultAccountState` yok. Yalnızca resmi Paxos mint'i kabul edilir | **İkinci altın seçeneği** (LiteSVM gerçek mint testi geçti; vakit kalırsa) |
| **SPYx / QQQx** (xStocks, Backed) | Token-2022 | MVP dışı `[Açık]` | Permanent delegate (ihraççı kasadaki token'ı taşıyabilir — kullanıcıya açıklanmalı). Transfer hook kurulu ama kapalı (açılırsa CPI'a ek hesaplar gerekir). Scaled UI Amount (ham miktarı tut, ekranda çarpanla göster). Backed bölge kısıtları kontrol edilmedi. | **MVP sonrası** (önce devnet kasa testi) |

**TL'den alım notu:** BiLira (`TRYB`) 10 Aralık'ta Jupiter'da rota vermediği ve doğrulanmamış göründüğü için demoda yoktur, yalnızca yol haritasındadır. Vakit kalırsa onramp sandbox (Banxa vb.) eklenir.

## Güvenlik ve güvenli varsayılanlar

- API key'ler yalnızca `proxy/.env` ve Vercel'dedir; repoda yalnızca `.env.example` bulunur.
- Geliştirme ve ilk testler **devnet** üzerinde yapılır (`EXPO_PUBLIC_SOLANA_CLUSTER=devnet`).
- UI geliştirme `EXPO_PUBLIC_USE_MOCKS=true` ile başlar; mock fiyatlar canlı işleme asla geçmez.
- Varsayılan güvenli mod `EXPO_PUBLIC_SIMULATE_ONLY=true`; canlı mainnet denemelerinde tek işlem üst sınırı `EXPO_PUBLIC_MAX_LIVE_USDC` ile sınırlanır.
- Demo modu (dakika cinsinden gecikme) yalnızca devnet'te açıktır.

## Riskli varsayımlar ve erken doğrulama testleri

Bu varsayımlar erken aşamada test edilecek ve ölçüm sonuçları bu bölüme eklenecektir:

1. ~~**Jupiter swap + Anchor `deposit` tek işlem boyutu**~~ Yanıtlandı (13 Aralık): sığıyor, bkz. “Sığma testi”.
2. **Token-2022 `transfer_checked` uyumluluğu:** Anchor programının `token_interface` + `transfer_checked` yolu XAUt0 ve PAXG mint'leriyle (uzantılar dahil) sorunsuz yatırma ve çekme yapıyor mu?
   - **Test sonucu (11 Aralık, çevrimdışı LiteSVM — geçti):** Gerçek mainnet USDC (`EPjFWdd…`), XAUt0 (`AymATz4…`) ve PAXG (`5GgRAEm…`) mint hesapları mainnet'ten salt okunur çekilerek (`program/scripts/dump-mainnet-mints.ts` → `program/tests/fixtures/mainnet-mints/*.json`) `program/tests/real-mints.ts` içinde LiteSVM'e yüklendi. Üç varlık için de `create_jar` (60 sn) → `deposit` → `request_withdraw` → erken çekim reddi (`DelayNotElapsed`) → saat ileri sarma → `withdraw` tam akışı geçti.
   - **PAXG uzantı bulguları:** Anchor `create_jar` kasa PDA'sını gerekli `TransferFeeAmount` ve `TransferHookAccount` uzantılarıyla otomatik başlatıyor. Mevcut transfer ücreti 0 bps ve transfer hook program ID'si boş (`1111…1111`, ek hesap gerekmiyor). Bellekte 100 bps (%1) ücret simüle edildiğinde `deposit` kasaya `amount - fee` geçiriyor, `request_withdraw` kasanın gerçek ücret sonrası bakiyesini doğruluyor (`InsufficientVaultBalance`), `withdraw` kasayı sıfırlayıp kullanıcıya net tutarı aktarıyor. İhraççı `PermanentDelegate` / `FreezeAuthority` / `TransferHook` yetkileri `README.md`'de risk notu olarak belgelendi.
3. **Android yerel bildirim güvenilirliği:** Backend olmadan Android yerel zamanlayıcısı (Expo Notifications / AlarmManager) uygulama kapalıyken çekim süresi dolduğunda bildirimi zamanında ateşliyor mu?
   - **Test sonucu (14 Aralık, Samsung A35, devnet demo, uygulama kapalı — geçti, gecikmeli):** `expo-notifications` DATE tetikleyicisi bildirimi uygulama kapalıyken de gösterdi; dokununca ilgili kavanozun çekim ekranı açıldı. Kesin alarm izni olmadan Android `setAndAllowWhileIdle` kullanıyor ve alarmı bir pencere içinde kaydırıyor (beklemenin %75'ine kadar, en fazla 1 saat): 1 dk beklemede ~45 sn, 3 dk beklemede ~2 dk 14 sn geç geldi. Pil tasarrufu kapalıyken de oluyor. "Durmaya zorla" kurulu alarmı siler; uygulamayı kaydırıp kapatmak silmez.
   - **Karar (14 Aralık):** `android.permission.USE_EXACT_ALARM` (Android 13+, kurulumda verilir) ve `SCHEDULE_EXACT_ALARM` (Android 12) bildirilir; izin varken `expo-notifications` `setExactAndAllowWhileIdle` ile tam zamanında kurar. Google Play bu izni yalnızca alarm/takvim uygulamalarına veriyor; hedefimiz Solana dApp Store olduğu için sorun değil. Yeni APK gerekir.
4. **CoinGecko çağrı bütçesi:** Ana ekran + geri sayım / counterfactual akışının önbellekli dakikalık çağrı tüketimi plan limitine sığıyor mu?

## Açık sorular

- **Karar (11 Aralık) — USDC resmi mainnet mint'i:** `EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v` (Klasik SPL, 6 ondalık). Kaynak: Circle geliştirici dokümanı (`https://developers.circle.com/stablecoins/usdc-contract-addresses`) ve CoinGecko `/coins/usd-coin` çapraz doğrulaması.
- **Karar (11 Aralık) — XAUt0 resmi Solana mint adresi ve token standardı:** `AymATz4TCL9sWNEEV9Kvyz45CHVhDZ6kUgjTJPzLpU9P`, **Klasik SPL** (`Tokenkeg…`, 6 ondalık, uzantı yok; mint ve freeze yetkisi `9FJsE8HkoJgxbbydk2R1Gc3hUruNJWwXR6AKYZWWY7Sy`). Kaynak: USDT0 / TENET resmi dağıtım dokümanı (`https://docs.usdt0.to/technical-documentation/deployments`, JSON API `https://docs.tenet.network/api/deployments` -> `xaut0.native[Solana]`) ve CoinGecko `/coins/tether-gold-tokens` çapraz doğrulaması.
- **Karar (11 Aralık) — PAXG resmi Solana mint adresi:** `5GgRAEmv8ZxF2PR5hY72Qs5x1bnQ6UK2RbTPoqJ3wSwW`, **Token-2022** (`TokenzQd…`, 6 ondalık; 8 uzantı, 0 bps ücret, kapalı transfer hook, aktif `PermanentDelegate` ve `FreezeAuthority`). Kaynak: Paxos resmi dokümanı (`https://docs.paxos.com/guides/stablecoin/paxg/mainnet`) ve CoinGecko `/coins/pax-gold` çapraz doğrulaması.
- **Karar (11 Aralık) — USDC devnet test mint'i:** Devnet'te kendi test mint'lerimiz (USDC, XAUt0 klasik SPL; PAXG Token-2022; hepsi 6 ondalık). Gerçek mint ondalıkları/standartları mainnet doğrulamasında kontrol edildi ve birebir eşleşti.
- **Karar (11 Aralık) — CoinGecko token ID'leri:** USDC → `usd-coin`, XAUt0 → `tether-gold-tokens` (Solana mint'i `AymATz4…` bu ID altında listeleniyor; `tether-gold` Solana adresi içermiyor. `tether-gold-tokens` `/simple/price`, 365 günlük `market_chart` ve 30 günlük `ohlc` uçlarında tam veri döndürüyor), PAXG → `pax-gold`. `app/src/config.ts` güncellendi.
- **Karar (11 Aralık) — Swap + `deposit` tutarı:** İlk sürüm min-out (`otherAmountThreshold`), program değişikliği yok. Bakiye farkı yaklaşımı sonraya. Önceki soru: Tek işlemde ExactIn swap çıktısı değişebildiği için `deposit`'e `otherAmountThreshold` mı geçilecek, yoksa swap sonrası artan bakiye farkını yatıran bir instruction yaklaşımı mı kullanılacak?
- **Karar (11 Aralık) — Devnet'te Jupiter kısıtı:** Devnet'te yalnızca doğrudan `deposit` test edilir. Swap + `deposit` vakit kalırsa mainnet'te küçük tutarla denenir (min-out yaklaşımı); olmazsa README ve raporda yol haritası olarak anlatılır.
- **Karar (12 Aralık) — UI tasarımı ve dili:** Son tasarım UI design v4 (`design/v4/`, spec `design/DESIGN.md`). Uygulama metinleri v1'de **İngilizce**; tutarlar ₺ ve Türkçe sayı biçimiyle gösterilir. i18n yok.
- **Karar (11 Aralık) — `Jar` PDA seed şeması, `Vault` hesabı ve görsel metaveri:** Kavanoz adı ve TL hedefi zincir dışında (uygulama yerel depolamasında) tutulur; `Jar` PDA seed'i `[b"jar", owner, jar_id.to_le_bytes()]`, `Vault` ise `[b"vault", jar.key()]` seed'li özel token hesabı PDA'sıdır (ATA değil).
- **Karar (11 Aralık) — Bekleyen talep varken `request_withdraw`:** Reddedilir (`WithdrawAlreadyPending`). Aynı anda tek talep olur; miktarı değiştirmek için önce `cancel_withdraw`, sonra yeni talep (sayaç sıfırdan başlar).
- **Karar (11 Aralık) — Demo modu:** Program her süreyi kabul eder, alt sınır 60 sn (`delay_seconds >= 60`). Uygulama 24 sa / 3 g / 7 g'nin yanında "Demo" etiketli 1 / 3 / 5 dk seçeneklerini yalnızca `EXPO_PUBLIC_DEMO_MODE=true` iken gösterir. Mainnet'e çıkılırsa alt sınır derleme bayrağıyla (örn. `mainnet` feature, min 24 sa) yükseltilir.
- `[Açık]` **Onramp sandbox (vakit kalırsa):** Hangi onramp sağlayıcısının (Banxa, Mercuryo, MoonPay, Transak) TRY → Solana USDC desteği sandbox'ta çalışıyor?
- `[Açık]` **CoinGecko key paylaşımı ve önbellek TTL'leri:** Slow Money kendi key'ini mi kullanacak, yoksa Tap & Swap Pay ile paylaşılacak mı? Kesin önbellek süreleri ölçümle belirlenecek.
- `[Açık]` **Görev dağılımı:** Program (Anchor), Android/MWA, Proxy/CoinGecko ve UI sahipleri.

## Araç zinciri ve devnet deploy (program)

- **Devnet program ID:** `2HZfNNH89pwjMVX1c1UZe3mJW8YSvQDQFeptk77Sy9pu` (11 Aralık deploy edildi; upgrade yetkisi Arda'nın CLI cüzdanında).
- Yerel geliştirme ve testler: Solana CLI 2.x + Anchor CLI 0.31.1. Bu SBF derleyicisi Cargo 1.84 kullandığı için `programs/slow_money/Cargo.toml`'da `rust-version = "1.84"` var ve `program/Cargo.lock` commit'li (`blake3` 1.8.2'ye sabitlendi). Bağımlılık güncellerken `CARGO_RESOLVER_INCOMPATIBLE_RUST_VERSIONS=fallback cargo update` kullan.
- **Devnet deploy için yeni araç zinciri şart (test edildi, 11 Aralık):** Devnet Agave 4.5 çalıştırıyor ve SBPF v0/v1/v2 programların deploy'unu kabul etmiyor ("sbpf_version ... not enabled"). Solana 2.x araçlarının ürettiği v3 de geçmiyor ("invalid file header"). Çalışan yol: Agave 4.4+ CLI ve onun `cargo-build-sbf` (platform-tools v1.57) ile derleyip deploy etmek:
  ```
  cargo-build-sbf --manifest-path programs/slow_money/Cargo.toml --sbf-out-dir target/deploy-devnet
  solana program deploy -u devnet --program-id target/deploy/slow_money-keypair.json target/deploy-devnet/slow_money.so
  ```
  Çıktı ayrı klasöre (`target/deploy-devnet`) yazılır; `target/deploy` eski araçların `anchor build` çıktısı olarak kalır, çünkü IDL ve LiteSVM testleri onu kullanır (LiteSVM yeni SBPF sürümünü yüklemez).
- Devnet doğrulaması: `cd program && npm run smoke:devnet` (test mint, 60 sn'lik kavanoz, yatırma, erken çekim reddi, 65 sn sonra çekim). 11 Aralık'ta başarılı.
- CI şimdilik `cargo check` çalıştırıyor; tam build ve LiteSVM testleri CI'a sonra eklenecek.

### Devnet test token'ları

Devnet'te USDC, XAUt0 ve PAXG yerine Slow Money'nin kendi test mint'leri kullanılır (USDC ve XAUt0 klasik SPL, PAXG Token-2022, tümü 6 ondalık). Her iki betik de yanlışlıkla mainnet'e çalışmayı önlemek için RPC'nin devnet genesis hash'ini doğrular.

- **Tek seferlik mint kurulumu (idempotent):** `cd program && npm run mints:devnet` — eksik mint'leri yerel CLI cüzdanını mint authority yaparak oluşturur ve yalnızca açık adresleri `program/scripts/devnet-mints.json` dosyasına yazar.
- Oluşturulan mint'ler (11 Aralık): USDC `HnquGoqBTyX4icuxmy5F6EbmdDoe3GEeBBPi5aY6BQpu`, XAUt0 `2GNiEqPkZeHsLP7Zh898ZWXF6HsqmJ1Am7ZTGbZQD9E6`, PAXG (Token-2022) `CQNYx2mkRyNFMZ8cioR7126beF4aWXgRC6G8KRAbbYAz`. Mint yetkisi deploy cüzdanında (`89y28j…`); faucet'i yalnızca o cüzdanın sahibi çalıştırabilir. Adresler `app/src/config.ts` içinde de var.
- **CLI test token musluğu (geliştiriciler için):** `cd program && npm run faucet:devnet -- <cüzdan-adresi> [--sol 0.05]` — hedef cüzdana 1000 USDC, 1 XAUt0, 1 PAXG (ve isteğe bağlı en fazla 0,5 SOL) gönderir.
- **Karar (14 Aralık) — Uygulama içi devnet test-token musluğu (`POST /faucet`):** Proxy normalde hiçbir işlemi imzalamaz; ancak jüri/değerlendiriciler APK'yı Fake Wallet ile kurduğunda sıfırdan boş bir devnet adresi alır ve test mint'lerimiz olmadan kavanoza para yatıramaz. Bu yüzden yalnızca değersiz devnet test token'ları için tek ve bilinçli bir istisna tanımlandı:
  - Ayrılmış musluk cüzdanı (`2AxuZc4GKkhS3Ao8WCZBMQMaCukq1HWqG5bchMJtNJf6`; özel anahtarı yalnızca sunucu ortam değişkeni `FAUCET_SECRET_KEY`'de durur, asla log'lanmaz veya yanıta yazılmaz).
  - Kullanıcı fonlarına dokunmaz; `SOLANA_RPC_URL` üzerinden `getGenesisHash` değerini önbellekleyerek devnet (`EtWTRABZaYq6iMfeYKouRu166VU2xqa1wcaWoxPkrZBG`) dışındaki her kümede `503` ile çalışmayı reddeder.
  - Kötüye kullanım koruması (Vercel örneğinden bağımsız + bellek içi): alıcının cüzdanında zaten ≥ 50 test USDC varsa `409 ALREADY_FUNDED` döner; ek olarak `/faucet` için IP başına saatte 3 istek sınırı uygulanır.
  - Tek işlemde (ücret ödeyici = musluk cüzdanı) alıcı ATA'larını idempotent oluşturup 100 USDC, 0,05 XAUt0, 0,05 PAXG (Token-2022) ve alıcıda < 0,02 SOL varsa 0,03 SOL gönderip onaylar. Uygulamada yalnızca devnet + demo modu + canlı modda (mock kapalı) ve cüzdan bağlıyken Wallet ekranında görünür.

## Cüzdan röntgeni (olmalı)

- Kaynak: CoinGecko Onchain Wallets, `GET /onchain/wallets/{address}/balances?networks=solana` ve `/onchain/wallets/{address}/pnl`. **Analyst+ planı gerekir** (hackathon'un ücretsiz Analyst key'i). Yalnızca mainnet verisi döner.
- Program devnet'te olduğu için ekran, aynı public key'in **mainnet** bakiyelerini salt okunur gösterir; kavanoza yatırma devnet test mint'leriyle yapılır. README'de açıkça belirtilir.
- Sınıflama (uygulama tarafında, `app/src/wallet/xray.ts`): sembole göre **değil**, CoinGecko kimliği ya da doğrulanmış mainnet mint'ine göre. Stabil ve altın listesi ile SOL ve büyükler listesi sabit kodlanır; native SOL "büyükler"dir; kimliği olmayan her token "spekülatif" sayılır. Fiyatı olmayan token'lar toplama katılmaz ve ekranda sayısı belirtilir.
- Uygulama ilk 100 varlığı (değere göre büyükten küçüğe) çeker; toplam için `totalValueUsd` kullanılır, aradaki fark "spekülatif"e eklenir. TL karşılığı `/cg/fiat` kuruyla hesaplanır.
- `[Açık]` Uçların kredi maliyeti ve önbellek süresi; PnL yanıt biçimi.
