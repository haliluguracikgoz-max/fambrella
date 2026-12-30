---
title: Hesap silme
description: Fambrella hesabını bu sayfadan, uygulamadan ya da e-postayla nasıl silersin, neler silinir, neler kalır.
updated: 2026-12-30
controllerMissing: [Geliştiricinin adı eklenecek]
addressMissing: [Açık adres eklenecek]
---

Hesabını bu sayfadan ya da uygulamadan kendin silebilirsin. Bu sayfa Google Play’deki **Fambrella** uygulaması içindir. Geliştirici: {{controller}}.

{{#billing}}
> Aboneliğin varsa onu önce [Google Play’deki abonelikler](https://play.google.com/store/account/subscriptions) sayfasından iptal et. Hesabını silmek aboneliği iptal etmez.

{{/billing}}
## Bu sayfadan {#web}

Uygulamanın yüklü olması gerekmez. Hesabındaki e-posta adresini yaz, sana altı haneli bir kod gönderelim. Kodu girip onayladığında hesabın silinir.

{{form}}

## Uygulamadan {#app}

1. Fambrella’da **Menü** sekmesini aç, **Ayarlar**’a gir.
2. Önce **Gizlilik ve verilerim**, sonra **Hesabımı sil** satırına dokun.
3. Nelerin silineceğini oku ve onayla.

Bilgilerini saklamak istersen önce **Gizlilik ve verilerim** ekranında **Verilerimi indir** satırına dokun.

Ailenin kurucusuysan ve ailede başka üyeler varsa uygulama önce aileye ne olacağını sorar. Kuruculuğu yetişkin bir üyeye devredebilir ya da aileyi silebilirsin.

## E-postayla {#email}

İkisi de olmazsa hesabındaki e-posta adresinden {{email}} adresine “Hesabımı silin” yaz. Yazanın sen olduğunu aynı adres üzerinden doğrularız. Hesabını en geç 30 gün içinde siler ve sana haber veririz. Ailenin kurucusuysan kuruculuğu kime devredeceğini ya da ailenin silinmesini istediğini de yaz.

## Neler silinir {#deleted}

Hesabın ve aşağıdaki bilgilerin hemen silinir (süren bir SOS’un varsa o bitince):

- E-posta adresin, adın, telefon numaran ve fotoğrafın
- Konumun, konum geçmişin ve paylaşım ayarların
{{#health}}
- İlaçların, doz kayıtların, sağlık kartın ve ruh hali kayıtların
{{/health}}
- Yazılı ve sesli mesajların
- SOS, siren, “Nasılsın?”, güvenlik sayacı ve yolculuk kayıtların
- Acil durum kişilerin, telefonunun durum kayıtları ve açık oturumların

## Neler kalır {#kept}

| Kalan | Neden | Ne kadar süre |
|---|---|---|
| **Veri tabanı yedekleri**; fotoğrafların ve sesli mesajların yedeği yoktur | Bir arızadan sonra sistemi geri getirmek için | En çok 30 gün, sonra kendiliğinden silinir |
| **Silme kaydı:** yalnızca zamanı ve rastgele numaralar, adın olmadan | Geri yüklenen bir yedek hesabını geri getirmesin diye | 35 gün |
| **Teknik kayıtlar:** IP adresi, istenen web adresi ve cihazın türü | Güvenliği sağlamak ve hataları bulmak için | En çok 30 gün |
| **Gönderdiğimiz e-postalar**, e-posta adresinle birlikte | Ulaşıp ulaşmadıklarını görebilmek için | 30 gün |
| **Ortak kayıtlar:** ailen için eklediğin yerler, takvim kayıtları ve liste maddeleri{{#health}} ile başkası için girdiğin ilaçlar{{/health}} | Ailen kullanmaya devam ettiği için | Ailen silene kadar, senin adın olmadan |
| **Aileden ayrıldığın bilgisi**, adınla birlikte | Ailen artık kimden yardım bekleyemeyeceğini bilsin diye | 7 gün |
| **Başkalarının kayıtlarında geçen adın ve telefon numaran:** yazdıkları mesajlarda ve girdikleri kayıtlarda, kendileriyle ilgili bildirimlerde ve SOS kayıtlarında | Bu kayıtlar başkalarına ait olduğu için | Bildirimler ve SOS kayıtları 90 gün, diğerleri silinene kadar |
| **Başka birinin telefonuna henüz ulaşmamış bildirimler**, örneğin bir SOS’un bittiği bilgisi | Kimse bitmiş bir SOS için yola çıkmasın diye | En çok 5 gün |
| **Bize bildirilenler:** senin bize bildirdiklerin ve başkalarının seninle, mesajlarınla ya da fotoğraflarınla ilgili bildirdikleri; adın olmadan, ama bildirilen yazı, fotoğraf ya da ses kaydıyla birlikte | Kötüye kullanımı incelemek için | İncelememiz bitince 90 gün daha, toplamda en çok 1 yıl |
{{#billing}}
| **Abonelik kaydı:** e-posta adresinden ürettiğimiz, adresini göstermeyen lisans kodu, abonelik tarihleri ve satın almanın numarası | Aynı adresle dönersen aboneliğin tanınsın, ücretsiz süre ikinci kez başlamasın diye | Ücretsiz süre ya da ödediğin süre bittikten sonra 12 ay; Google Play ve RevenueCat satın alma kaydını kendi kurallarına göre saklar |
{{/billing}}

## Hesabını silmeden {#part}

Yalnızca bazı bilgileri silmek için hesabını kapatman gerekmez. Mesajlarını, {{#health}}ilaçlarını, sağlık kartını, ruh hali kayıtlarını, {{/health}}yerleri ve acil durum kişilerini uygulamada silebilirsin.{{#health}} Sağlık bilgilerin için verdiğin rızayı geri alırsan geçmiş dozların dâhil bütün sağlık kayıtların silinir.{{/health}} Konum geçmişini{{#health}}, geçmiş dozları{{/health}} ya da başka bir bilgiyi sildirmek için hesabındaki e-posta adresinden {{email}} adresine yaz; hesabın açık kalır.
