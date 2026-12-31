package online.fambrella.location

import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.update
import online.fambrella.core.LocPoint

/**
 * What the phone knows about where it is. Whoever asks may get the place where it lies with the time of now, so that
 * place counts only while somebody looks. An SOS must never call an old place the present one.
 */
internal class Whereabouts {
    private val _newest = MutableStateFlow<LocPoint?>(null)
    private val _rest = MutableStateFlow<Rest?>(null)

    /** The last position that anybody has seen, with its own time. */
    val newest: StateFlow<LocPoint?> get() = _newest

    /** Where the phone lies, also from before a restart, or null while it is on its way. */
    val rest: StateFlow<Rest?> get() = _rest

    /** What was on the disk. Meanwhile the phone may have been carried anywhere. */
    fun restore(point: LocPoint, rest: Rest?) {
        _newest.value = point
        _rest.value = rest?.copy(isSure = false)
    }

    fun clear() {
        _newest.value = null
        _rest.value = null
    }

    fun know(point: LocPoint) = _newest.update { if (it == null || it.at < point.at) point else it }

    /** Somebody looks: the phone lies at [rest], or it is on its way. */
    fun onMoved(rest: Rest?) {
        _rest.value = rest
    }

    /** Nobody looks any more, so from now on nobody knows whether it still lies there. */
    fun onStopped() = _rest.update { it?.copy(isSure = false) }

    /** Where the phone is [now], after somebody has looked for it: [found] is the best that came, if any did. */
    fun after(found: Fix?, now: Long): Fix? {
        // A phone that lies in its place is best described by that place, which was measured at leisure.
        val place = rest.value?.takeIf { it.isSure } ?: return found
        val isThere = found == null || place.sideOf(found) != Side.Away && place.fix.accuracy <= found.accuracy
        return if (isThere) place.fix.copy(at = now) else found
    }
}
