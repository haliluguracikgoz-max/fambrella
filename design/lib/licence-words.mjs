// Every sentence about the licence, in the seven languages: tr, en, fr, de, es, pt (Brazil), ar.
// The engineers take them from here, so {date}, {price}, {mail} and {name} stand where the app puts something in.
// A date never meets a Turkish ending ("son gün 5 Ocak", "5 Ocak günü"), a name never meets one in any language.
export const LANGS = ['tr', 'en', 'fr', 'de', 'es', 'pt', 'ar'];

export const LICENCE = {
  // the first page of the app
  welcomeLine: ['7 gün ücretsiz, sonra yıllık abonelik', '7 days free, then a yearly subscription', '7 jours gratuits, puis un abonnement annuel', '7 Tage kostenlos, danach ein Jahresabo', '7 días gratis, después una suscripción anual', '7 dias grátis, depois uma assinatura anual', '7 أيام مجانًا، ثم اشتراك سنوي'],

  // during the free days
  trialTitle: ['Ücretsiz, son gün {date}', 'Free until {date}', 'Gratuit jusqu’au {date}', 'Kostenlos bis {date}', 'Gratis hasta el {date}', 'Grátis até {date}', 'مجاني حتى {date}'],
  trialLine: ['Her şey açık. Sonra Fambrella yıllık abonelikle çalışır.', 'Everything is included. After that, Fambrella works with a yearly subscription.', 'Tout est inclus. Ensuite, Fambrella fonctionne avec un abonnement annuel.', 'Alles ist dabei. Danach läuft Fambrella mit einem Jahresabo.', 'Todo está incluido. Después, Fambrella funciona con una suscripción anual.', 'Tudo está incluído. Depois, o Fambrella funciona com uma assinatura anual.', 'كل شيء متاح. بعد ذلك يعمل Fambrella باشتراك سنوي.'],

  // when it is over
  offTitle: ['Fambrella bu telefonda kapalı', 'Fambrella is off on this phone', 'Fambrella est désactivé sur ce téléphone', 'Fambrella ist auf diesem Handy aus', 'Fambrella está desactivado en este teléfono', 'O Fambrella está desativado neste celular', 'Fambrella متوقّف على هذا الهاتف'],
  trialOver: ['Ücretsiz günlerin {date} günü bitti.', 'Your free days ended on {date}.', 'Vos jours gratuits ont pris fin le {date}.', 'Deine kostenlosen Tage endeten am {date}.', 'Tus días gratis terminaron el {date}.', 'Seus dias grátis terminaram em {date}.', 'انتهت أيامك المجانية في {date}.'],
  yearOver: ['Aboneliğin {date} günü bitti.', 'Your subscription ended on {date}.', 'Votre abonnement a pris fin le {date}.', 'Dein Abo endete am {date}.', 'Tu suscripción terminó el {date}.', 'Sua assinatura terminou em {date}.', 'انتهى اشتراكك في {date}.'],
  stopped: ['Konum, “Nasılsın?”, mesajlar ve hatırlatmalar durdu', 'Location, “How are you?”, messages and reminders have stopped', 'Position, « Ça va ? », messages et rappels sont arrêtés', 'Standort, „Alles gut?“, Nachrichten und Erinnerungen sind aus', 'Ubicación, «¿Cómo estás?», mensajes y recordatorios están detenidos', 'Localização, “Tudo bem?”, mensagens e lembretes estão parados', 'توقّف الموقع و«كيف حالك؟» والرسائل والتذكيرات'],
  sosWorks: ['SOS yine çalışır. Ailenin SOS’u ve sireni de sana gelir', 'SOS still works. Your family’s SOS and sirens reach you too', 'Le SOS fonctionne toujours. Ceux de votre famille et ses sirènes vous parviennent aussi', 'SOS geht weiter. Auch SOS und Sirenen deiner Familie erreichen dich', 'El SOS sigue funcionando. También te llegan los SOS y las sirenas de tu familia', 'O SOS continua funcionando. Os SOS e as sirenes da sua família também chegam até você', 'يبقى SOS يعمل. وتصلك أيضًا استغاثات عائلتك وصفّاراتها'],
  sosClosed: ['SOS çalışmaz. Acil durumda 112 numarasını ara', 'SOS does not work. In an emergency, call 112', 'Le SOS ne fonctionne pas. En cas d’urgence, appelez le 112', 'SOS geht nicht. Ruf im Notfall die 112 an', 'El SOS no funciona. En una emergencia, llama al 112', 'O SOS não funciona. Em uma emergência, ligue para o 112', 'SOS لا يعمل. في الطوارئ اتصل بالرقم 112'],

  // what is sold
  yearly: ['Yıllık abonelik', 'Yearly subscription', 'Abonnement annuel', 'Jahresabo', 'Suscripción anual', 'Assinatura anual', 'اشتراك سنوي'],
  forMail: ['{mail} için, bütün cihazlarında', 'For {mail}, on all your devices', 'Pour {mail}, sur tous vos appareils', 'Für {mail}, auf allen deinen Geräten', 'Para {mail}, en todos tus dispositivos', 'Para {mail}, em todos os seus aparelhos', 'للحساب {mail}، على كل أجهزتك'],
  subscribe: ['Abone ol', 'Subscribe', 'S’abonner', 'Abonnieren', 'Suscribirme', 'Assinar', 'اشتراك'],
  startsToday: ['Yılın bugün başlar.', 'Your year starts today.', 'Votre année commence aujourd’hui.', 'Dein Jahr beginnt heute.', 'Tu año empieza hoy.', 'Seu ano começa hoje.', 'تبدأ سنتك اليوم.'],
  renews: ['Google Play’de her yıl yenilenir, orada istediğin zaman iptal edersin.', 'It renews every year on Google Play, where you can cancel at any time.', 'Il se renouvelle chaque année sur Google Play, où vous pouvez l’annuler à tout moment.', 'Es verlängert sich jedes Jahr bei Google Play, dort kannst du jederzeit kündigen.', 'Se renueva cada año en Google Play, donde puedes cancelarla cuando quieras.', 'Ela se renova todo ano no Google Play, onde você pode cancelar quando quiser.', 'يتجدّد كل سنة في Google Play، ويمكنك إلغاؤه هناك في أي وقت.'],
  eachOwn: ['Ailendeki herkesin kendi aboneliği olur.', 'Everyone in your family has their own.', 'Dans la famille, chacun a le sien.', 'In der Familie hat jeder sein eigenes.', 'En tu familia, cada persona tiene la suya.', 'Na sua família, cada pessoa tem a sua.', 'لكل فرد في العائلة اشتراكه.'],
  minor: ['Satın almayı annen, baban veya vasin onaylar.', 'A parent or guardian has to approve the purchase.', 'Un parent ou un tuteur doit valider l’achat.', 'Ein Elternteil oder Vormund muss dem Kauf zustimmen.', 'Tu madre, tu padre o tu tutor tiene que aprobar la compra.', 'Sua mãe, seu pai ou responsável precisa aprovar a compra.', 'يجب أن يوافق أحد والديك أو وليّ أمرك على الشراء.'],
  restore: ['Geri yükle', 'Restore', 'Restaurer', 'Wiederherstellen', 'Restaurar', 'Restaurar', 'استعادة'],
  terms: ['Koşullar', 'Terms', 'Conditions', 'Bedingungen', 'Condiciones', 'Termos', 'الشروط'],
  privacy: ['Gizlilik', 'Privacy', 'Confidentialité', 'Datenschutz', 'Privacidad', 'Privacidade', 'الخصوصية'],

  // the hard hours of buying
  pendingTitle: ['Ödemen bekleniyor', 'Waiting for your payment', 'Paiement en attente', 'Zahlung steht noch aus', 'Pago pendiente', 'Pagamento pendente', 'بانتظار الدفع'],
  pendingLine: ['Google Play onaylayınca Fambrella kendiliğinden açılır.', 'Fambrella switches on by itself once Google Play confirms it.', 'Fambrella se réactivera seul dès que Google Play l’aura confirmé.', 'Fambrella geht von selbst an, sobald Google Play sie bestätigt.', 'Fambrella se activará solo cuando Google Play lo confirme.', 'O Fambrella será ativado sozinho quando o Google Play confirmar.', 'يعمل Fambrella تلقائيًا عندما يؤكّد Google Play الدفع.'],
  // cash and other slow ways: nobody tells us when somebody gives up, so there is a way out
  pendingOther: ['Başka türlü öde', 'Pay another way', 'Payer autrement', 'Anders bezahlen', 'Pagar de otra forma', 'Pagar de outra forma', 'الدفع بطريقة أخرى'],
  pendingTrial: ['Google Play onaylayınca aboneliğin kendiliğinden başlar.', 'Your subscription starts by itself once Google Play confirms it.', 'Votre abonnement commencera automatiquement dès que Google Play l’aura confirmé.', 'Dein Abo beginnt von selbst, sobald Google Play es bestätigt.', 'Tu suscripción empezará sola en cuanto Google Play la confirme.', 'Sua assinatura começa sozinha assim que o Google Play confirmar.', 'يبدأ اشتراكك تلقائيًا بعد تأكيد Google Play.'],
  // paid, and our server has not heard of it yet
  paidTitle: ['Ödemen alındı', 'Payment received', 'Paiement reçu', 'Zahlung erhalten', 'Pago recibido', 'Pagamento recebido', 'تم استلام الدفعة'],
  paidLine: ['Fambrella birazdan ya da internet gelince kendiliğinden açılır.', 'Fambrella switches on by itself in a moment, or as soon as you’re online.', 'Fambrella se réactive automatiquement dans un instant, ou dès que vous serez en ligne.', 'Fambrella geht gleich von selbst an, oder sobald du online bist.', 'Fambrella se activará solo en un momento, o en cuanto tengas internet.', 'O Fambrella volta a funcionar sozinho em instantes, ou assim que você tiver internet.', 'سيعمل Fambrella تلقائيًا بعد لحظات، أو عند توفر الإنترنت.'],
  paidTrial: ['Aboneliğin birazdan burada görünür.', 'Your subscription will show up here in a moment.', 'Votre abonnement apparaîtra ici dans un instant.', 'Dein Abo erscheint gleich hier.', 'Tu suscripción aparecerá aquí en un momento.', 'Sua assinatura aparece aqui em instantes.', 'سيظهر اشتراكك هنا بعد لحظات.'],
  opened: ['Şemsiyen açık', 'Your umbrella is open', 'Votre parapluie est ouvert', 'Dein Schirm ist offen', 'Tu paraguas está abierto', 'Seu guarda-chuva está aberto', 'مظلّتك مفتوحة'],
  // in the place of the price
  noPrice: ['Fiyat şu an alınamıyor', 'The price isn’t available right now', 'Prix indisponible pour le moment', 'Der Preis ist gerade nicht abrufbar', 'El precio no está disponible ahora', 'O preço não está disponível agora', 'السعر غير متاح الآن'],
  noStore: ['Bu telefonda Google Play yok. Başka bir telefonda aynı e-postayla abone olursan burada da geçerli olur.', 'This phone has no Google Play. Subscribe on another phone with the same e-mail and it works here too.', 'Google Play n’est pas disponible sur ce téléphone. Abonnez-vous sur un autre téléphone avec la même adresse e-mail et tout fonctionnera aussi ici.', 'Auf diesem Handy gibt es kein Google Play. Schließ das Abo mit derselben E-Mail auf einem anderen Handy ab, dann gilt es auch hier.', 'Este teléfono no tiene Google Play. Suscríbete en otro teléfono con el mismo correo y funcionará también aquí.', 'Este celular não tem Google Play. Assine em outro celular com o mesmo e-mail e vai funcionar aqui também.', 'لا يتوفر Google Play على هذا الهاتف. اشترك من هاتف آخر بالبريد نفسه وسيعمل هنا أيضًا.'],
  silent: ['Google Play yanıt vermedi. Biraz sonra tekrar dene.', 'Google Play didn’t answer. Try again in a moment.', 'Google Play n’a pas répondu. Réessayez dans un instant.', 'Google Play hat nicht geantwortet. Versuch es gleich noch einmal.', 'Google Play no ha respondido. Inténtalo de nuevo en un momento.', 'O Google Play não respondeu. Tente de novo em instantes.', 'لم يستجب Google Play. حاول مرة أخرى بعد قليل.'],
  nothing: ['Bu Google hesabında Fambrella aboneliği yok.', 'There is no Fambrella subscription on this Google account.', 'Ce compte Google n’a pas d’abonnement Fambrella.', 'Dieses Google-Konto hat kein Fambrella-Abo.', 'Esta cuenta de Google no tiene una suscripción a Fambrella.', 'Esta conta do Google não tem uma assinatura do Fambrella.', 'لا يوجد اشتراك Fambrella على حساب Google هذا.'],
  retry: ['Tekrar dene', 'Try again', 'Réessayer', 'Erneut versuchen', 'Reintentar', 'Tentar de novo', 'إعادة المحاولة'],

  otherTitle: ['Bu Google hesabı başka bir e-posta için ödüyor', 'This Google account pays for another e-mail', 'Ce compte Google paie déjà pour une autre adresse e-mail', 'Dieses Google-Konto bezahlt schon für eine andere E-Mail', 'Esta cuenta de Google ya paga por otro correo', 'Esta conta do Google já paga por outro e-mail', 'يدفع حساب Google هذا عن بريد إلكتروني آخر'],
  otherLine: ['O e-postayla girersen Fambrella burada da açılır. {mail} için Google Play’de başka bir hesap seç.', 'Sign in with that e-mail and Fambrella works here too. For {mail}, choose another account in Google Play.', 'Connectez-vous avec cette adresse et Fambrella fonctionnera ici aussi. Pour {mail}, choisissez un autre compte dans Google Play.', 'Melde dich mit dieser E-Mail an, dann läuft Fambrella auch hier. Für {mail} wähle in Google Play ein anderes Konto.', 'Entra con ese correo y Fambrella funcionará aquí también. Para {mail}, elige otra cuenta en Google Play.', 'Entre com aquele e-mail e o Fambrella funcionará aqui também. Para {mail}, escolha outra conta no Google Play.', 'سجّل الدخول بذلك البريد ليعمل Fambrella هنا أيضًا. أمّا {mail} فاختر له حسابًا آخر في Google Play.'],
  otherSignIn: ['Öbür e-postayla gir', 'Sign in with that e-mail', 'Me connecter avec cette adresse', 'Mit der anderen E-Mail anmelden', 'Entrar con ese correo', 'Entrar com aquele e-mail', 'الدخول بذلك البريد'],
  otherStore: ['Google Play’i aç', 'Open Google Play', 'Ouvrir Google Play', 'Google Play öffnen', 'Abrir Google Play', 'Abrir o Google Play', 'فتح Google Play'],

  // paid
  mail: ['{mail}', '{mail}', '{mail}', '{mail}', '{mail}', '{mail}', '{mail}'],
  activeTitle: ['Aboneliğin açık', 'Your subscription is active', 'Votre abonnement est actif', 'Dein Abo ist aktiv', 'Tu suscripción está activa', 'Sua assinatura está ativa', 'اشتراكك فعّال'],
  activeLine: ['{date} günü yenilenir', 'Renews on {date}', 'Renouvellement le {date}', 'Verlängert sich am {date}', 'Se renueva el {date}', 'Renova em {date}', 'يتجدّد في {date}'],
  endsLine: ['{date} günü biter, yenilenmez', 'Ends on {date} and does not renew', 'Prend fin le {date}, sans renouvellement', 'Endet am {date} und verlängert sich nicht', 'Termina el {date} y no se renueva', 'Termina em {date} e não será renovada', 'ينتهي في {date} ولا يتجدّد'],
  account: ['Hesabın', 'Your account', 'Votre compte', 'Dein Konto', 'Tu cuenta', 'Sua conta', 'حسابك'],
  allDevices: ['Bu e-postayla girdiğin her cihazda', 'On every device where you use this e-mail', 'Sur chaque appareil où vous utilisez cette adresse', 'Auf jedem Gerät mit dieser E-Mail', 'En cada dispositivo donde uses este correo', 'Em cada aparelho com este e-mail', 'على كل جهاز تستخدم فيه هذا البريد'],
  manage: ['Aboneliği yönet', 'Manage subscription', 'Gérer l’abonnement', 'Abo verwalten', 'Gestionar la suscripción', 'Gerenciar assinatura', 'إدارة الاشتراك'],
  atStore: ['Google Play’de açılır', 'Opens Google Play', 'S’ouvre dans Google Play', 'Öffnet Google Play', 'Se abre en Google Play', 'Abre no Google Play', 'يُفتح في Google Play'],

  // the row in Ayarlar
  row: ['Abonelik', 'Subscription', 'Abonnement', 'Abo', 'Suscripción', 'Assinatura', 'الاشتراك'],
  rowTrial: ['Ücretsiz, son gün {date}', 'Free until {date}', 'Gratuit jusqu’au {date}', 'Kostenlos bis {date}', 'Gratis hasta el {date}', 'Grátis até {date}', 'مجاني حتى {date}'],
  leave: ['Aileden ayrıl', 'Leave the family', 'Quitter la famille', 'Familie verlassen', 'Salir de la familia', 'Sair da família', 'مغادرة العائلة'],

  // the two messages before the end
  soonTitle: ['Son ücretsiz gün: {date}', 'Last free day: {date}', 'Dernier jour gratuit\u00a0: {date}', 'Kostenlos bis {date}', 'Último día gratis: {date}', 'Último dia grátis: {date}', 'آخر يوم مجاني: {date}'],
  soonText: ['Abone olmazsan konumun, “Nasılsın?”, mesajlar ve hatırlatmalar durur. SOS çalışmaya devam eder.', 'Without a subscription your location, “How are you?”, messages and reminders stop. SOS keeps working.', 'Sans abonnement, votre position, « Ça va ? », les messages et les rappels s’arrêtent. Le SOS continue de fonctionner.', 'Ohne Abo gehen Standort, „Alles gut?“, Nachrichten und Erinnerungen aus. SOS läuft weiter.', 'Sin suscripción se detienen tu ubicación, «¿Cómo estás?», los mensajes y los recordatorios. El SOS sigue funcionando.', 'Sem assinatura, sua localização, “Tudo bem?”, mensagens e lembretes param. O SOS continua funcionando.', 'من دون اشتراك يتوقّف موقعك و«كيف حالك؟» والرسائل والتذكيرات. ويستمر SOS في العمل.'],
  lastTitle: ['Bugün son ücretsiz günün', 'Today is your last free day', 'C’est votre dernier jour gratuit', 'Heute endet die kostenlose Zeit', 'Hoy es tu último día gratis', 'Hoje é seu último dia grátis', 'اليوم آخر يوم مجاني لك'],
  lastText: ['Saat {time} olunca Fambrella bu telefonda kapanır. SOS çalışmaya devam eder.', 'At {time} Fambrella switches off on this phone. SOS keeps working.', 'À {time}, Fambrella se désactive sur ce téléphone. Le SOS continue de fonctionner.', 'Um {time} geht Fambrella auf diesem Handy aus. SOS läuft weiter.', 'A las {time} Fambrella se desactiva en este teléfono. El SOS sigue funcionando.', 'Às {time} o Fambrella será desativado neste celular. O SOS continua funcionando.', 'في الساعة {time} يتوقّف Fambrella على هذا الهاتف. ويستمر SOS في العمل.'],
  look: ['Aboneliğe bak', 'See the subscription', 'Voir l’abonnement', 'Abo ansehen', 'Ver la suscripción', 'Ver a assinatura', 'عرض الاشتراك'],

  // somebody else whose app is off
  theirs: ['Fambrella telefonunda kapalı', 'Fambrella is off on their phone', 'Fambrella est désactivé sur son téléphone', 'Fambrella ist auf dem Handy aus', 'Fambrella está desactivado en su teléfono', 'Fambrella desativado no celular', 'Fambrella متوقّف على هاتفه'],
  since: ['2 gündür', 'for 2 days', 'depuis 2 jours', 'seit 2 Tagen', 'desde hace 2 días', 'há 2 dias', 'منذ يومين'],
  theirsText: ['Konum, “Nasılsın?” ve mesajlar durdu. Siren ve SOS yine çalışır.', 'Location, “How are you?” and messages have stopped. Siren and SOS still work.', 'Position, « Ça va ? » et messages sont arrêtés. Sirène et SOS fonctionnent toujours.', 'Standort, „Alles gut?“ und Nachrichten sind aus. Sirene und SOS gehen weiter.', 'Ubicación, «¿Cómo estás?» y mensajes están detenidos. La sirena y el SOS siguen funcionando.', 'Localização, “Tudo bem?” e mensagens estão parados. A sirene e o SOS continuam funcionando.', 'توقّف الموقع و«كيف حالك؟» والرسائل. صفّارة الإنذار وSOS يعملان.'],
  call: ['Ara', 'Call', 'Appeler', 'Anrufen', 'Llamar', 'Ligar', 'اتصال'],

  // big buttons, widgets, watch: the shortest form
  off: ['Fambrella kapalı', 'Fambrella is off', 'Fambrella est désactivé', 'Fambrella ist aus', 'Fambrella está desactivado', 'O Fambrella está desativado', 'Fambrella متوقّف'],
  offShort: ['Kapalı', 'Off', 'Désactivé', 'Aus', 'Desactivado', 'Desativado', 'متوقّف'],
  bigLine: ['Yeniden açmak için yıllık abonelik gerekir.', 'It needs a yearly subscription to work again.', 'Il faut un abonnement annuel pour le réactiver.', 'Zum Einschalten braucht es ein Jahresabo.', 'Para activarlo hace falta una suscripción anual.', 'Para ativar de novo, é preciso uma assinatura anual.', 'لتشغيله من جديد يلزم اشتراك سنوي.'],
  perYear: ['Yılda {price}', '{price} a year', '{price} par an', '{price} im Jahr', '{price} al año', '{price} por ano', '{price} في السنة'],
  bigNote: ['Google Play’de her yıl yenilenir, orada iptal edilir.', 'It renews every year on Google Play, where you can cancel.', 'Il se renouvelle chaque année sur Google Play, où vous pouvez l’annuler.', 'Es verlängert sich jedes Jahr bei Google Play, dort kannst du kündigen.', 'Se renueva cada año en Google Play, donde puedes cancelarla.', 'Ela se renova todo ano no Google Play, onde você pode cancelar.', 'يتجدّد كل سنة في Google Play، ويمكنك إلغاؤه هناك.'],
  help: ['Yardım iste', 'Get help', 'À l’aide', 'Hilfe holen', 'Pedir ayuda', 'Pedir ajuda', 'طلب المساعدة'],
  hold: ['2 saniye basılı tut', 'Hold for 2 seconds', 'Appuyez 2 secondes', '2 Sekunden halten', 'Mantén 2 segundos', 'Segure por 2 segundos', 'ضغطة لمدة ثانيتين'],
  unseen: ['Ailen seni göremez', 'Your family can’t see you', 'Votre famille ne vous voit pas', 'Deine Familie sieht dich nicht', 'Tu familia no te ve', 'Sua família não vê você', 'لا تراك عائلتك'],
  again: ['Yeniden aç', 'Switch on', 'Réactiver', 'Einschalten', 'Activar', 'Ativar', 'تشغيل'],
  onPhone: ['Telefonda aç', 'Open on phone', 'Sur le téléphone', 'Am Handy öffnen', 'Abrir en el teléfono', 'Abrir no celular', 'فتح على الهاتف'],
};

const DATES = {
  end: ['5 Ocak', 'January 5', '5 janvier', '5. Januar', '5 de enero', '5 de janeiro', '5 يناير'],
  renewal: ['30 Aralık 2027', 'December 30, 2027', '30 décembre 2027', '30. Dezember 2027', '30 de diciembre de 2027', '30 de dezembro de 2027', '30 ديسمبر 2027'],
  soonDay: ['3 Ocak Pazar', 'Sunday, January 3', 'dimanche 3 janvier', 'Sonntag, 3. Januar', 'domingo, 3 de enero', 'domingo, 3 de janeiro', 'الأحد، 3 يناير'],
  lastDay: ['5 Ocak Salı', 'Tuesday, January 5', 'mardi 5 janvier', 'Dienstag, 5. Januar', 'martes, 5 de enero', 'terça-feira, 5 de janeiro', 'الثلاثاء، 5 يناير'],
  now: ['şimdi', 'now', 'maint.', 'jetzt', 'ahora', 'agora', 'الآن'],
};
/** Made in the store, never by us. Here as each language writes 4.99 US dollars. */
const PRICE = ['$4,99', '$4.99', '4,99\u00a0$US', '4,99\u00a0$', '4,99\u00a0US$', 'US$\u00a04,99', '4.99\u00a0US$'];

/** The words of one language: `w('trialTitle', { date: 'end' })`. */
export const words = (lang) => {
  const i = Math.max(0, LANGS.indexOf(lang));
  const ltr = (s) => `<bdi class="ltr" dir="ltr">${s}</bdi>`;
  const day = (key) => DATES[key][i];
  const w = (key, put = {}) => {
    const all = { mail: ltr('ayse@example.com'), price: ltr(PRICE[i]), time: '19:02', ...(put.date ? { date: day(put.date) } : {}) };
    return LICENCE[key][i].replace(/\{(\w+)\}/g, (_, name) => all[name] ?? put[name]);
  };
  return Object.assign(w, { day, price: ltr(PRICE[i]) });
};
