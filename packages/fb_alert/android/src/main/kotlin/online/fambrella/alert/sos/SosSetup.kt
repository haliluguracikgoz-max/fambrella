package online.fambrella.alert.sos

import online.fambrella.alert.sms.Phones
import online.fambrella.core.DeviceConfig
import online.fambrella.core.SmsRecipient
import online.fambrella.core.SosKind

/** What an SOS needs from the configuration. It is always the newest one that is on the phone, also without internet. */
internal data class SosSetup(
    /** How the family calls the person who needs help. */
    val myName: String,
    /** Under which ids the server knows this person. */
    val myIds: Set<String> = emptySet(),
    val serverTimeoutMs: Long = 8000,
    val loudRecipients: List<SmsRecipient> = emptyList(),
    /** Only these may ever hear of a silent SOS from this phone. */
    val silentRecipients: List<SmsRecipient> = emptyList(),
    val members: List<Member> = emptyList(),
) {
    /** A family member, without the person who needs help. */
    data class Member(val memberId: String, val name: String, val phone: String?)

    /** Who gets the SMS, every number once and only numbers that can be reached. */
    fun recipients(kind: SosKind): List<SmsRecipient> =
        (if (kind == SosKind.Silent) silentRecipients else loudRecipients)
            .filter { Phones.usable(it.phone) }
            .distinctBy { Phones.key(it.phone) }

    fun member(phone: String): Member? =
        Phones.key(phone).let { key -> members.firstOrNull { it.phone != null && Phones.key(it.phone) == key } }

    companion object {
        fun of(config: DeviceConfig?): SosSetup {
            val summary = config?.summary
            val me = summary?.members?.firstOrNull { it.memberId == summary.meId }
            return SosSetup(
                myName = me?.name?.takeIf(String::isNotBlank) ?: config?.owner?.displayName.orEmpty(),
                myIds = setOfNotNull(config?.owner?.userId) + config?.owner?.families.orEmpty().mapNotNull { it.memberId },
                serverTimeoutMs = config?.sos?.serverTimeoutMs?.toLong() ?: 8000,
                loudRecipients = config?.sos?.smsRecipients.orEmpty(),
                silentRecipients = config?.sos?.silentSmsRecipients.orEmpty(),
                members = summary?.members.orEmpty()
                    .filter { it.memberId != summary?.meId }
                    .map { Member(it.memberId, it.name, it.phone) },
            )
        }
    }
}
