package online.fambrella.alert.sms

/** Phone numbers, as far as we have to understand them. */
internal object Phones {
    /**
     * The same for every way to write a number: `+90 555 000 00 01`, `0555 000 00 01` and `5550000001`. Country and
     * trunk prefixes differ, the last nine digits do not.
     */
    fun key(phone: String): String = digits(phone).takeLast(9)

    /** The number as the network wants it: only digits, with the plus in front if there was one. */
    fun dialable(phone: String): String {
        val number = phone.filter { it in '0'..'9' || it == '*' || it == '#' }
        return if (phone.trimStart().startsWith("+")) "+$number" else number
    }

    /** Whether anybody can be reached under it. */
    fun usable(phone: String?): Boolean = phone != null && digits(phone).length >= 3

    private fun digits(phone: String) = phone.filter { it in '0'..'9' }
}
