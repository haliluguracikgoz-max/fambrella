package online.fambrella.wear.ui

import android.text.format.DateFormat
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.absoluteOffset
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import java.text.SimpleDateFormat
import java.util.Date
import online.fambrella.wear.ui.theme.Body
import online.fambrella.wear.ui.theme.Ink
import online.fambrella.wear.ui.theme.Title
import online.fambrella.wear.ui.theme.type

/** The sleeping screen while something is going on: the time and one line, few pixels, no colour, never quite in place. */
@Composable
fun AmbientPage(line: String, now: Long) {
    val context = LocalContext.current
    val locale = LocalConfiguration.current.locales[0]
    val pattern = DateFormat.getBestDateTimePattern(locale, if (DateFormat.is24HourFormat(context)) "HH:mm" else "h:mm")
    val minute = (now / 60_000).toInt()
    Column(
        Modifier.fillMaxSize().background(Ink.ground).absoluteOffset((minute % 3 * 4 - 4).dp, (minute / 3 % 3 * 4 - 4).dp),
        Arrangement.Center,
        Alignment.CenterHorizontally,
    ) {
        Title(SimpleDateFormat(pattern.replace("a", "").trim(), locale).format(Date(now)), style = type.display.copy(fontFamily = type.body.fontFamily))
        Body(line, Modifier.fillMaxWidth(0.72f).padding(top = 4.dp))
    }
}
