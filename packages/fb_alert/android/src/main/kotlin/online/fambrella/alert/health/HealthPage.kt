package online.fambrella.alert.health

import androidx.annotation.StringRes
import java.time.LocalDate
import java.time.Period
import online.fambrella.alert.BuildConfig
import online.fambrella.alert.R
import online.fambrella.core.HealthCard

/** What a stranger reads on the locked phone: exactly what the person has allowed, in their own words. */
internal data class HealthPage(
    val name: String,
    val age: Int?,
    val blood: String?,
    val facts: List<Fact>,
    /** The person's own sentence. It speaks to whoever is reading. */
    val note: String?,
    val contacts: List<HealthCard.Contact>,
    val emergency: String,
) {
    /** Only the [label] is translated. */
    data class Fact(@StringRes val label: Int, val value: List<String>, val large: Boolean)

    companion object {
        private const val CONTACTS = 3

        /** Null when there is nothing in it that could help anybody. Without [health] it is a card with people to call. */
        fun of(card: HealthCard, emergency: String, today: LocalDate, health: Boolean = BuildConfig.HEALTH): HealthPage? {
            val facts = listOf(
                Fact(R.string.fb_alert_health_allergy, card.allergies, large = true),
                Fact(R.string.fb_alert_health_condition, card.conditions, large = true),
                Fact(R.string.fb_alert_health_medicines, card.medicines.map { it.name }, large = false),
            )
            val page = HealthPage(
                name = card.name.orEmpty().trim(),
                age = card.birthDate?.let { age(it, today) }.takeIf { health },
                blood = card.bloodType?.trim()?.takeIf { health && it.isNotEmpty() },
                facts = facts.map { fact -> fact.copy(value = fact.value.map(String::trim).filter(String::isNotEmpty)) }
                    .filter { health && it.value.isNotEmpty() },
                note = card.notes?.trim()?.takeIf { health && it.isNotEmpty() },
                contacts = card.contacts.take(CONTACTS),
                emergency = emergency,
            )
            return page.takeIf { it.blood != null || it.facts.isNotEmpty() || it.note != null || it.contacts.isNotEmpty() }
        }

        private fun age(birthDate: String, today: LocalDate): Int? =
            runCatching { Period.between(LocalDate.parse(birthDate), today).years }.getOrNull()?.takeIf { it in 1..129 }
    }
}
