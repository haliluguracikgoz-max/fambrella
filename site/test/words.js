// Words that must not appear anywhere on the site when a switch is off. Google Play reads the site next to the app.

/** Ends and beginnings of words, for alphabets \b does not know. The flag i does not know that İ is a capital i. */
const word = (list) => new RegExp(`(?<!\\p{L})(?:${list})`, 'iu');

export const GONE = {
  health: {
    tr: word('[iİ]laç|[iİ]lac|hap(?!\\p{L})|sağlık|sağlığ|kan grub|alerji|hastalı|doz|ruh hal|tıbb|tıbbi|doktor|eczac|bakıcı'),
    en: word('medicin|medicat|pills?(?!\\p{L})|dos(?:e|age)|health|blood|allerg|illness|disease|moods?(?!\\p{L})|medical|doctor|pharmac|caregiver|carer'),
    fr: word('médicament|médic|médec|pilule|doses?(?!\\p{L})|prises?(?!\\p{L})|aides? à domicile|santé|sangu|allerg|maladie|humeur|pharmac'),
    de: word('medikament|medizin|tablette|dosis|dosen|gesundheit|blutgrupp|allerg|krankheit|erkrankung|stimmung|arzt|ärzt|apothek|betreuungsperson|notfallpass|einnahme'),
    es: word('medicament|medicin|médic|pastilla|tomas?(?!\\p{L})|dosis|salud(?!\\p{L})|saludable|sangu|alergi|enfermedad|estados? de ánimo|farmac|cuidador'),
    pt: word('medicament|remédio|médic|comprimido|doses?(?!\\p{L})|saúde|sangu|alergi|doença|humor|farmac|cuidador|quem cuida|ajuda a cuidar'),
    ar: word('(?:[ولبفك]|ال|لل|وال|بال)*(?:دواء|دوائ|أدوي|رعاية|جرع|صحي(?:ة|ّة)?(?!\\p{L})|صحة|صحّة|صحت|فصيلة|حساسي[ةا]|أمراض|مرض|مزاج|طبي(?:ة|ّة)?(?!\\p{L})|طبيب|صيدل)'),
  },
  billing: {
    tr: word('RevenueCat|abonelik|aboneliğ|satın al|[iİ]ade(?!\\p{L})|lisans|kart bilgi'),
    en: word('RevenueCat|subscri|purchase|refund|paid|licence'),
    fr: word('RevenueCat|abonnement|achat|achet|rembours|résili|licence'),
    de: word('RevenueCat|abo(?:s|nnement)?(?!\\p{L})|kauf|käuf|erstatt|lizenz'),
    // Not "compra": the shopping list stays.
    es: word('RevenueCat|suscripci|suscriptor|reembols|licencia'),
    pt: word('RevenueCat|assinatura|assinante|reembols|licença'),
    ar: /RevenueCat|اشتراك|شراء|استرداد|ترخيص/iu,
  },
};
