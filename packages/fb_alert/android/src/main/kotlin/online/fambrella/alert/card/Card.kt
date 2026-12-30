package online.fambrella.alert.card

import online.fambrella.core.Face

/** What a full-screen card shows. The view knows nothing else, so that a card can be looked at without a phone. */
internal data class Card(
    /** The alert it belongs to. */
    val key: String,
    /** Red: somebody is in danger. Yellow: somebody asks for this person. */
    val danger: Boolean,
    val head: Head,
    val title: String,
    val line: String? = null,
    /** Who will be told. Only next to a clock. */
    val people: List<Face> = emptyList(),
    /** The likely answer first. */
    val buttons: List<Button> = emptyList(),
    /** Another alert that waits. */
    val behind: Behind? = null,
) {
    sealed interface Head {
        data class Person(val face: Face) : Head

        /** The mark, where nobody in particular asks. */
        data object Umbrella : Head

        /** A ring that empties until [endMs] on the clock of `SystemClock.elapsedRealtime`, with the seconds in it. */
        data class Ring(val endMs: Long, val lengthMs: Long) : Head

        /** Minutes and seconds until [endMs]. */
        data class Clock(val endMs: Long) : Head
    }

    data class Button(val label: String, val style: Style, val press: Press, val phone: Boolean = false) {
        enum class Style { Filled, Outline, Red, Quiet }
    }

    data class Behind(val key: String, val face: Face?, val text: String, val more: Int)
}

/** What a button does. */
internal sealed interface Press {
    /** Sends an answer. [id] is the name of the button; `help` starts an SOS when the server cannot be reached. */
    data class Answer(val token: String, val id: String) : Press {
        override fun toString() = "Answer($id)"
    }

    data class Call(val phone: String) : Press {
        override fun toString() = "Call"
    }

    /** Opens a screen of the app. */
    data class Open(val link: String) : Press

    /** Opens the dialler with the emergency number. */
    data object Emergency : Press

    /** After a suspected crash: all is well. */
    data object AllWell : Press

    /** After a suspected crash: help, at once. */
    data object GetHelp : Press
    data object StartSos : Press
    data class Pick(val key: String) : Press
    data object Close : Press
}

/** What became of an answer. */
internal sealed interface Reply {
    data object Sending : Reply
    data object Delivered : Reply

    /** There is no connection right now; it goes out as soon as there is one. */
    data object Waiting : Reply

    /** The server did not want it, for example because it was too late. */
    data class Refused(val message: String?) : Reply
}
