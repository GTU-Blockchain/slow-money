# Slow Money — Seeker Mobile Apps

> Kripto cüzdanındaki parayı spekülasyondan çıkarıp gerçek varlıklara (altın, hisse) kilitleyerek biriktiren on-chain kumbara.
> *"Your wallet is full of gambles. Slow Money moves a slice of it into gold and stocks, and makes it hard to take back."*

- **Track:** Seeker Mobile Apps with CoinGecko Data
- **Ekip:** Arda + 2 kişi. Tap & Swap Pay ekibinden farklı bir kadro.
- **Durum (10 Aralık 2026):** Tartışılıyor, araştırma bitti. Teslim: **15 Aralık 23:59 UTC (16 Aralık 02:59 TR)**
- **Kaynak fikir sayfası:** Notion › Slow Money (Arda'nın Reddit verisinden çıkarıldı)

## Problem ve talep kanıtı
Reddit verisi (12.7k post, 93 subreddit):
- r/personalfinance (şiddet 5): "An app that doesn't allow me to dip into savings"
- r/budget (3): Banka uygulamasında hiç sürtünme yok, birikimden çekmek çok kolay.
- r/BitcoinBeginners (3): "Dibi bekleme" kaygısı dürtüsel alım yaptırıyor.
- r/povertyfinance (5): Influencer'lar insanları kumara ve day trading'e itiyor.

Rakipler: Long Tail'de kilit ya da sürtünme koyan proje yok (GoalPocket sadece izliyor, Payday %10 yatırıyor). Colosseum'da DCA ve kumbara denemeleri var (SteadyStake, Sproot, Sol Trust) ama kazanan yok ve hiçbiri davranış odaklı değil.

**Mood Mirror'dan farkı:** Mood Mirror "şu anki işleme dur" der. Slow Money "paranı daha sağlam bir yere taşı ve orada tut" der. Ekip hikâyesi olarak ikisi de "davranışsal finans" çizgisinde, ama ekranları birbirine benzemesin.

## Kullanıcı akışı
1. Seeker'da cüzdan bağlanır (MWA). Kullanıcının cüzdanı ve kriptosu zaten var.
2. **Kavanoz açılır:** ad (örn. Laptop), TL cinsinden hedef (örn. 40.000 TL, kur CoinGecko'dan), varlık (altın, hisse ya da USDC), bekleme süresi (24 saat, 3 gün ya da 7 gün). **Süre sonradan kısaltılamaz.**
3. **Tek dokunuşla para eklenir:** Jupiter swap ve kasaya yatırma tek işlemde yapılır.
4. Ana ekranda hedefe ilerleme halkası, yerel para cinsinden gösterilir.
5. **Çekim:** On-chain çekim talebi açılır ve geri sayım başlar. Geri sayım ekranında CoinGecko geçmiş verisiyle "bozmasaydın ne olurdu" gösterilir. Süre bitince bildirim gelir: "Hâlâ istiyor musun?" → çek ya da iptal et.
6. Paylaşılabilir "DCA vs panik" kartı (CoinGecko OHLCV).

**Teşvik dili:** Uygulama "altın al" ya da "SPY al" demez. Varlığı kullanıcı seçer, uygulama birikimi ve beklemeyi yönetir. Ekranlarda ve README'de "Not financial advice" notu bulunur.

## Teknik
**Anchor programı:** `create_jar`, `deposit`, `request_withdraw`, `cancel_withdraw`, `withdraw`
- Para program kasasında (PDA) durur, yetki kullanıcıdadır. Zorunlu olan tek şey gecikme.
- Hedef sadece ekranda gösterilir, zincir üstünde oracle gerekmez.
- `token_interface` ve `transfer_checked` kullanılır, böylece hem SPL hem Token-2022 desteklenir.
- `withdraw` sadece `now >= requested_at + delay` ise çalışır. `delay` kavanoz açılırken sabitlenir ve sonradan değiştirilemez.
- **Demo modu:** Devnet'te gecikme dakika cinsinden. README'de açıkça anlatılacak, çünkü 3 dakikalık videoda 7 günlük bekleme gösterilemez.

**Mobil:** Native Android (Solana Mobile şablonu) ve MWA. Sarılmış web uygulaması (PWA, Bubblewrap) elenir. Bildirim backend gerektirmeden Android'in yerel zamanlayıcısıyla atılabilir.

## Varlık araştırması (10 Aralık)
| Varlık | Solana'da durum | Kasa için not | Karar |
|---|---|---|---|
| **USDC** | Derin likidite | Sorun yok | Giriş kapısı |
| **XAUt0** (Tether Gold, LayerZero OFT) | Solana'da piyasa değeri yaklaşık 11M $, likidite yaklaşık 1,6M $, günlük hacim yaklaşık 198K $ (Tem 2026). Bitfinex Solana ağından yatırma ve çekmeyi destekliyor. | 1:1 XAUt karşılıklı, Everdawn Labs işletiyor (Tether doğrudan çıkarmıyor) | **MVP'nin yıldız varlığı** |
| **PAXG** (Paxos'un Solana versiyonu) | Token-2022, Jupiter'da işlem görüyor | Birden fazla "PAXG" mint'i var (Wormhole köprülü versiyon, isim kopyaları). **Resmi mint'i Paxos'tan al, sabit kodla.** | İkinci altın seçeneği |
| **SPYx / QQQx** (xStocks, Backed) | Token-2022. Zincir üstünde serbest transfer var, KYC sadece ihraççıdan basma ve iadede. | Permanent delegate (ihraççı kasadaki token'ı taşıyabilir, kullanıcıya açıklanmalı). Transfer hook kurulu ama kapalı (açılırsa CPI'a ek hesaplar gerekir). Scaled UI Amount (ham miktarı tut, ekranda çarpanla göster). Kraken'in kısıt listesinde ABD, Kanada, Avustralya, İngiltere var, Türkiye yok. Backed'in kendi listesi kontrol edilmedi. | MVP sonrası. Önce devnet'te kasa testi. |

## TL'den alım
1. **Uygulama içi onramp widget'ı:** Banxa (Türkiye'de Solana ağından USDC satıyor), Mercuryo, MoonPay ve Transak. Partner başvurusu ve API key gerekir. Demo için sandbox kullanılır.
2. **Türk borsası:** Bankadan TL yatırılır, USDT ya da USDC alınır, Solana ağından Seeker adresine çekilir. En ucuz yol, Binance'te gidiş-dönüş yaklaşık %0,38 (DefiLlama, Eki 2026). Uygulama sadece QR ve rehber gösterir. Not: Binance TR, Paribu ve BtcTurk'ün USDC'yi Solana ağından çekmeyi destekleyip desteklemediği kontrol edilmedi.
3. **BiLira (TRYB):** Solana mint'i `A94X2fRy3wydNShU4dRaDyap2UuoeWJGWyATtyp61WZf`. **10 Aralık'ta Jupiter'da 1.000 TRYB → USDC için "No routes found" çıktı.** Token doğrulanmamış, 7 uyarı var. Tüm zincirlerde günlük hacim yaklaşık 883 $. → **Demoda yok, sadece yol haritasında.**

## CoinGecko kullanımı
- Fiyatlar ve TL kuru (`/simple/price`, `vs_currencies=try`) ile hedef ve ilerleme hesaplanır.
- Geçmiş veriyle (`/coins/{id}/market_chart`) "bozmasaydın ne olurdu" ekranı oluşturulur: kilitli varlığın getirisi, çekilseydi ne olacağıyla ve meme coin ya da piyasa ortalamasıyla karşılaştırılır.
- OHLCV verisiyle "DCA vs panik" kartı hazırlanır.
- Veri gösterilen her yerde CoinGecko attribution bulunur. Key sadece `.env` içinde durur. Tap & Swap Pay ile aynı key kullanılacaksa önbellek şart.

## MVP kapsamı (5 gün)
**Kesin olanlar:** USDC ve XAUt0 kavanozları, Anchor programı (5 instruction), MWA bağlantısı, Jupiter swap ve tek işlemde yatırma, geri sayım ve "bozmasaydın ne olurdu" ekranı, demo modu, APK.
**Vakit kalırsa:** "TL ile yükle" (onramp sandbox), paylaşım kartı, haftalık hatırlatma.
**Sonraya kalanlar:** xStocks, widget, BiLira, diğer ülkeler.

| Gün | İş |
|---|---|
| 10–11 Ara | Anchor programı ve devnet testleri. Android iskeleti ve MWA. CoinGecko servisi ve önbellek. |
| 12 Ara | Kavanoz oluşturma ve yatırma akışı (Jupiter ve deposit). |
| 13 Ara | Çekim talebi, geri sayım, counterfactual ekranı. |
| 14 Ara | Cila, APK, README, ekran görüntüleri. |
| 15 Ara | Demo videosu (en fazla 3 dk) ve **akşam teslim**. |

## Yol haritası (README için)
> **Roadmap: local-currency rails**
> Slow Money already shows goals in the user's own currency (via CoinGecko). Next, the money itself should come in local currency:
> - **Turkey:** TRY on-ramp → BiLira (TRYB) → swap into the jar asset once Solana liquidity for TRYB is deep enough; until then, TRY → USDC via on-ramp partners.
> - **Eurozone:** EURC as both funding source and jar asset.
> - **Brazil:** BRZ (most of its supply is on Solana) + PIX-connected ramps.
> - **Mexico:** MXNe as it matures.
> - Embedded ramp widgets (e.g. Sphere, Banxa) so users never leave the app.
> - xStocks jars (SPYx, QQQx) with clear disclosure of issuer controls.

Arka plan: Dune ve Visa raporuna göre yerel para stablecoin arzı Şubat 2026'ya kadar bir yılda yaklaşık %90 büyüyüp 1,2 milyar $'a ulaştı. Solana'da dolar dışı stablecoin gönderen adres sayısı yıllık bazda yaklaşık 3 katına çıktı (EURC ve BRZ öncülüğünde).

## Açık sorular
- [ ] PAXG'nin resmi Solana mint adresi (Paxos)
- [ ] XAUt0 mint adresini doğrula (Tether veya USDT0 dokümanından)
- [ ] Hangi onramp'in TRY ve Solana USDC desteği sandbox'ta çalışıyor?
- [ ] Görev dağılımı: program, Android, CoinGecko ve UI

## Kaynaklar
- Superteam Earn, Seeker track sayfası
- XAUt0: DefiLlama RWA, Phantom token sayfası, Bitfinex duyurusu (Kas 2025), CoinDesk
- PAXG Solana: Paxos blog ("Bringing PAXG to Solana"), Jupiter ve Sunrise entegrasyon haberleri
- xStocks: Solana Foundation case study, Solana docs (Scaled UI Amount integration guide), Solana Compass (token extensions), Kraken xStocks availability
- TL ramp: Banxa, DefiLlama fiat ramps (TRY), Circle partner sayfası (BiLira)
- Yerel stablecoin'ler: Dune x Visa "Beyond Dollarization" (Mar 2026), The Defiant (Nis 2026)
