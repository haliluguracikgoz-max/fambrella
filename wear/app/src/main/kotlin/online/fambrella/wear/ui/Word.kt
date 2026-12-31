package online.fambrella.wear.ui

import androidx.compose.animation.AnimatedContent
import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.spring
import androidx.compose.animation.core.tween
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.togetherWith
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalResources
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.wear.compose.foundation.LocalReduceMotion
import androidx.wear.compose.material3.Icon
import online.fambrella.wear.R
import online.fambrella.wear.core.Notice
import online.fambrella.wear.core.NoticeKind
import online.fambrella.wear.text.text
import online.fambrella.wear.ui.theme.BusyUmbrella
import online.fambrella.wear.ui.theme.Ink
import online.fambrella.wear.ui.theme.Title
import online.fambrella.wear.ui.theme.Umbrella
import online.fambrella.wear.ui.theme.breakable
import online.fambrella.wear.ui.theme.bySentence
import online.fambrella.wear.ui.theme.standing
import online.fambrella.wear.ui.theme.textWidth
import online.fambrella.wear.ui.theme.type

private val UMBRELLA = 56.dp
private val SIGN = 36.dp
private val GAP = 12.dp

/** A few words over the whole screen, read aloud at once and gone after a moment or with a touch. The [picture] above them is [high]. */
@Composable
fun Word(text: String, onRead: () -> Unit, high: Dp = 0.dp, picture: (@Composable () -> Unit)? = null) {
    Column(
        Modifier.fillMaxSize().background(Ink.ground)
            .clickable(remember { MutableInteractionSource() }, indication = null, onClick = onRead)
            .semantics(mergeDescendants = true) { liveRegion = LiveRegionMode.Assertive },
        Arrangement.spacedBy(GAP, Alignment.CenterVertically),
        Alignment.CenterHorizontally,
    ) {
        picture?.invoke()
        val said = text.bySentence()
        // A fifth line below a picture would leave the emergency number alone at the very bottom.
        val style = standing(said.breakable(), type.heading, above = if (picture == null) 0.dp else high + GAP, lines = if (picture == null) 5 else 4)
        Title(said, Modifier.width(textWidth()), style)
    }
}

/** What has just happened. When it is good, the umbrella opens. */
@Composable
fun NoticeOverlay(notice: Notice?, onRead: () -> Unit) {
    AnimatedContent(
        notice,
        transitionSpec = { fadeIn(tween(150)) togetherWith fadeOut(tween(200)) },
        contentKey = { it?.at },
        label = "notice",
    ) { shown ->
        if (shown != null) NoticePage(shown, onRead)
    }
}

@Composable
fun NoticePage(notice: Notice, onRead: () -> Unit) {
    val text = LocalResources.current.text(notice)
    // A sentence of the phone stands alone. It may say that all this still waits, and an umbrella would say "done".
    if (notice.good && !notice.told) return Word(text, onRead)
    Word(text, onRead, high = if (notice.told) UMBRELLA else SIGN) {
        if (notice.told) {
            OpeningUmbrella()
        } else {
            val icon = if (notice.kind == NoticeKind.NO_PHONE) R.drawable.ic_device_off else R.drawable.ic_warning
            Icon(painterResource(icon), null, Modifier.size(SIGN), tint = Ink.warn)
        }
    }
}

/** All there is to see after a tap on the tile, until it is known what has become of it. No finger reaches the page below. */
@Composable
fun PassingPage(sending: Boolean) =
    Word(if (sending) stringResource(R.string.tile_sending) else "", {}, UMBRELLA) { if (sending) BusyUmbrella(Modifier.size(UMBRELLA)) }

/** The one moment of the brand: the umbrella opens. */
@Composable
fun OpeningUmbrella() {
    val still = LocalReduceMotion.current
    val open = remember { Animatable(if (still) 1f else 0f) }
    LaunchedEffect(Unit) { open.animateTo(1f, spring(dampingRatio = 0.55f, stiffness = 260f)) }
    Umbrella(Modifier.size(UMBRELLA), open = { open.value })
}
