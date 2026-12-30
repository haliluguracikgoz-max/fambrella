package online.fambrella.alert.emergency

import java.util.Locale

/**
 * The one number to show for "emergency call", by country.
 *
 * Two sources, compared on 30 December 2026:
 * - Android's own table: `ecc/input/eccdata.txt` in `platform/packages/services/Telephony` (Android Open Source
 *   Project, Apache License 2.0)
 * - Wikipedia, "List of emergency telephone numbers" (CC BY-SA 4.0)
 *
 * The rules, so that the table can be checked:
 * 1. The number that reaches everybody. If a country has none, the police: that is where mobile networks send a call to
 *    112 themselves, for example in Japan, Iran, Brazil and Chile.
 * 2. Only what both sources say is in here. Where they differ, or 112 works as well as anything else, the country is
 *    missing and gets 112, which every mobile phone treats as an emergency call, even without a SIM card.
 *
 * Android's table is behind for Turkey (since 2021 one number, 112, in all provinces), so that one follows Wikipedia.
 */
internal object EmergencyNumbers {
    const val EVERYWHERE = "112"

    private val exceptions: Map<String, String> = listOf(
        // One number for everything
        "911" to "AG AI AR AS AW BM BZ CA CR DO EC FM GD GU HN JO KN KY LC LR MH MP MX PA PH PR PW PY SV TC TV US UY VC VE VG VI",
        "999" to "AE BD BH BW CK GB HK KE MO MU MY QA SC SD SG SS SZ TT UG ZW",
        "000" to "AU",
        "111" to "NZ",
        "919" to "BS",
        "9999" to "OM",
        // Separate numbers: the police
        "002" to "TM",
        "019" to "SL",
        "15" to "PK",
        "17" to "BF DJ KM ML NE SN TD",
        "100" to "IL NP PS",
        "102" to "BY MN UZ",
        "105" to "PE",
        "106" to "CU",
        "110" to "BO CN IR JP TW",
        "113" to "AO BT VN",
        "114" to "HT",
        "115" to "SR",
        "117" to "BJ CF KH MG MR TG",
        "118" to "NI",
        "119" to "AF LK MV MZ",
        "122" to "BA EG",
        "123" to "LS",
        "129" to "AL",
        "132" to "CV",
        "133" to "CL",
        "170" to "CI",
        "190" to "BR",
        "191" to "TH",
        "192" to "RS XK",
        "197" to "TN",
        "199" to "MM",
        "211" to "BB",
        "888" to "SO",
        "991" to "ET",
        "993" to "BN",
        "997" to "MW",
        "999" to "SA",
        "1515" to "LY",
        "1548" to "DZ",
        "10111" to "NA",
    ).flatMap { (number, countries) -> countries.split(' ').map { it to number } }.toMap()

    /**
     * The country the phone is in, `TR`. The network knows that best; without one the SIM card and then the language
     * settings are the next best guess. All are two-letter codes in any case, or empty.
     */
    fun country(network: String?, sim: String?, locale: String?): String? =
        sequenceOf(network, sim, locale).firstOrNull { it?.length == 2 && it.all(Char::isLetter) }?.uppercase(Locale.ROOT)

    fun of(country: String?): String = exceptions[country] ?: EVERYWHERE
}
