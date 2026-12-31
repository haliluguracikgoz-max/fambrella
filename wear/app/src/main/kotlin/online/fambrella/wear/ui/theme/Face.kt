package online.fambrella.wear.ui.theme

import android.graphics.Bitmap
import android.icu.text.BreakIterator
import androidx.annotation.DrawableRes
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.runtime.Composable
import androidx.compose.runtime.compositionLocalOf
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.em
import androidx.wear.compose.material3.Icon
import androidx.wear.compose.material3.Text

/** The photo of a member, when the phone has sent one. */
val LocalPhotos = compositionLocalOf<(memberId: String?) -> Bitmap?> { { null } }

/**
 * A member of the family: the photo, or the first letter on their own colour. The name always stands next to it, so a
 * screen reader passes over it. [badge] is the small sign of trouble at the lower edge.
 */
@Composable
fun Face(
    memberId: String?,
    name: String,
    colorIndex: Int,
    size: Dp,
    modifier: Modifier = Modifier,
    dimmed: Boolean = false,
    @DrawableRes badge: Int? = null,
    badgeColor: Color = Ink.warn,
    ring: Color? = null,
) {
    val photo = LocalPhotos.current(memberId)
    Box(modifier.size(size).clearAndSetSemantics {}) {
        val edge = if (ring == null) 0.dp else 2.5.dp
        if (ring != null) Box(Modifier.fillMaxSize().background(ring, CircleShape).padding(edge).background(Ink.ground, CircleShape))
        val inner = Modifier.padding(if (ring == null) 0.dp else edge + 2.dp).fillMaxSize().clip(CircleShape).alpha(if (dimmed) 0.45f else 1f)
        if (photo != null) {
            Image(photo.asImageBitmap(), null, inner, contentScale = ContentScale.Crop)
        } else {
            Box(inner.background(Ink.member(colorIndex)), Alignment.Center) {
                // A letter in a circle is a picture: it follows the circle, not the text size of the watch.
                val letter = with(LocalDensity.current) { (size * 0.46f).toSp() }
                Text(initial(name), color = Ink.onLight, style = type.label.copy(fontSize = letter, lineHeight = 1.em))
            }
        }
        if (badge != null) {
            val spot = (size * 0.44f).coerceAtLeast(16.dp)
            Box(
                Modifier.align(Alignment.BottomEnd).offset(3.dp, 3.dp).size(spot).background(Ink.card, CircleShape)
                    .padding(1.5.dp).background(badgeColor, CircleShape),
                Alignment.Center,
            ) {
                Icon(painterResource(badge), null, Modifier.size(spot * 0.66f), tint = Ink.onLight)
            }
        }
    }
}

/** What people see as the first letter, also when it is made of several characters. Turkish i becomes İ. */
@Composable
private fun initial(name: String): String {
    val locale = LocalConfiguration.current.locales[0]
    val trimmed = name.trim()
    val end = BreakIterator.getCharacterInstance(locale).run { setText(trimmed); next() }
    return if (end <= 0) "" else trimmed.substring(0, end).uppercase(locale)
}
