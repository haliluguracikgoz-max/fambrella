package online.fambrella.alert

import online.fambrella.core.DeviceConfig

/** What this phone can do for whoever holds it. An SOS that runs already goes on in any case. */
internal enum class Standing {
    /** Nobody is signed in, so nobody can be told. */
    Nobody,

    /** Fambrella is off on this phone, for an SOS too. */
    Off,

    /** Whoever calls for help is heard. */
    On;

    companion object {
        /** Only the server can say that a phone is off. Without a word from it an SOS goes out. */
        fun of(isSignedIn: Boolean, config: DeviceConfig?): Standing = when {
            !isSignedIn -> Nobody
            config?.alarms == false -> Off
            else -> On
        }

        /** Whether "I'm OK" may be said. While Fambrella is off the family would take it for more than it is. */
        fun canSayOk(isSignedIn: Boolean, config: DeviceConfig?): Boolean = isSignedIn && config?.off != true
    }
}
