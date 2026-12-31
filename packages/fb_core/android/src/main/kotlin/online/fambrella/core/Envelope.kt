package online.fambrella.core

import java.time.Instant
import kotlinx.serialization.json.JsonObject

/** One message from the server to this phone. See `docs/api/device.md`. */
class Envelope private constructor(val raw: JsonObject, val id: String, val type: String) {
    val familyId: String? = raw.text("familyId")
    val memberId: String? = raw.text("memberId")
    val at: Instant? = raw.time("at")
    val expiresAt: Instant? = raw.time("expiresAt")
    val priority: Priority = Priority.of(raw.text("priority"))

    /** What to show, or null when there is nothing to show. */
    val notify: Notify? = raw.obj("notify")?.let(Notify::parse)

    /** What this type needs in particular. Read it with `data.text("sirenId")` and the like. */
    val data: JsonObject = raw.obj("data") ?: JsonObject(emptyMap())

    /** The tag of its notification, also when it shows nothing. */
    val tag: String get() = notify?.tag ?: id

    /** Leaves out the content, so that it cannot end up in a log. */
    override fun toString() = "Envelope($type, $priority)"

    companion object {
        /** Reads an envelope. Unknown types and fields are fine; only without id or type it is none. */
        fun parse(json: JsonObject?): Envelope? {
            json ?: return null
            val id = json.text("id")?.takeIf { it.isNotBlank() && it.length <= 200 } ?: return null
            val type = json.text("type")?.takeIf { it.isNotBlank() } ?: return null
            return Envelope(json, id, type)
        }

        /** Reads an envelope from text. */
        fun parse(text: String): Envelope? = parse(parseJsonObject(text))
    }
}

/** How important an envelope is. */
enum class Priority(val id: String) {
    Low("low"),
    Normal("normal"),
    High("high"),
    Critical("critical");

    companion object {
        /** The priority with this id; unknown ones are treated as [High], because too loud is better than too quiet. */
        fun of(id: String?): Priority = if (id == null) Normal else entries.firstOrNull { it.id == id } ?: High
    }
}

/** The notification part of an [Envelope]. */
data class Notify(
    val channel: FbChannel,
    val title: String,
    val body: String,
    /** A small line beside it that the notification can do without. */
    val note: String?,
    val tag: String?,
    val link: String?,
    val sound: Sound,
    val face: Face?,
    val ongoing: Boolean,
    val actions: List<Action>,
) {
    /** How it sounds. */
    enum class Sound(val id: String) {
        None("none"),
        Soft("soft"),
        Default("default"),
        Urgent("urgent"),
        Arrive("arrive"),
    }

    companion object {
        /** Reads it, or null when there is no text at all. */
        fun parse(json: JsonObject): Notify? {
            val title = json.text("title").orEmpty()
            val body = json.text("body").orEmpty()
            if (title.isBlank() && body.isBlank()) return null
            return Notify(
                channel = FbChannel.of(json.text("channel")),
                title = title,
                body = body,
                note = json.text("note")?.takeIf(String::isNotBlank),
                tag = json.text("tag")?.takeIf(String::isNotBlank),
                link = json.text("link"),
                sound = Sound.entries.firstOrNull { it.id == json.text("sound") } ?: Sound.Default,
                face = json.obj("face")?.let(Face::parse),
                ongoing = json.bool("ongoing") ?: false,
                actions = Action.parseAll(json),
            )
        }
    }
}

/** Whose picture belongs to something. */
data class Face(val name: String, val colorIndex: Int, val photoUrl: String?) {
    companion object {
        /** Reads it, or null without a name. */
        fun parse(json: JsonObject): Face? {
            val name = json.text("name")?.takeIf(String::isNotBlank) ?: return null
            return Face(name, json.int("colorIndex") ?: 0, json.text("photoUrl"))
        }
    }
}

/** A button. */
sealed interface Action {
    val id: String
    val label: String

    /** Sends its token to the server; with [input] the person writes an answer first. */
    data class Server(override val id: String, override val label: String, val token: String, val input: Boolean) : Action {
        override fun toString() = "Server($id)"
    }

    /** Opens a screen of the app. */
    data class Link(override val id: String, override val label: String, val link: String) : Action

    /** Opens the dialler. */
    data class Dial(override val id: String, override val label: String, val phone: String) : Action {
        override fun toString() = "Dial($id)"
    }

    /** Reminds again after some minutes. Handled on the phone alone, so it works without internet. */
    data class Snooze(override val id: String, override val label: String, val minutes: Int) : Action

    companion object {
        /** The buttons of a notification or reminder: at most three, unusable ones are left out. */
        fun parseAll(json: JsonObject): List<Action> = json.objects("actions").mapNotNull(::parse).take(3)

        /** Reads a button, or null when a part it needs is missing. */
        fun parse(json: JsonObject): Action? {
            val label = json.text("label")?.takeIf(String::isNotBlank) ?: return null
            val id = json.text("id") ?: label
            return when (json.text("kind")) {
                "server" -> json.text("token")?.let { Server(id, label, it, json.text("input") == "text") }
                "link" -> json.text("link")?.let { Link(id, label, it) }
                "dial" -> json.text("phone")?.let { Dial(id, label, it) }
                "snooze" -> Snooze(id, label, (json.int("minutes") ?: 10).coerceIn(1, 24 * 60))
                else -> null
            }
        }
    }
}
