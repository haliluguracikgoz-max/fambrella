package online.fambrella.wear.ui.theme

import android.content.Context
import android.graphics.Typeface
import android.graphics.fonts.Font
import android.graphics.fonts.FontFamily as FontFiles
import android.view.View
import androidx.annotation.FontRes
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.Immutable
import androidx.compose.runtime.remember
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalLayoutDirection
import androidx.compose.ui.platform.LocalResources
import androidx.compose.ui.text.PlatformTextStyle
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.style.Hyphens
import androidx.compose.ui.text.style.LineBreak
import androidx.compose.ui.text.style.LineHeightStyle
import androidx.compose.ui.unit.LayoutDirection
import androidx.compose.ui.unit.sp
import androidx.wear.compose.foundation.CurvedTextStyle
import androidx.wear.compose.material3.ColorScheme
import androidx.wear.compose.material3.MaterialTheme
import androidx.wear.compose.material3.Typography
import online.fambrella.wear.R
import online.fambrella.wear.text.inLanguage

/** The dark half of the tokens in docs/DESIGN.md. The ground is black, as Google Play asks of every watch app. */
object Ink {
    val ground = Color.Black
    val card = Color(0xFF141D30)
    val raised = Color(0xFF1B2740)
    val line = Color(0xFF243049)
    val text = Color(0xFFF2F4F9)
    val soft = Color(0xFFA3ADC4)

    /** On everything light: the main button, the lit panel, the faces, the red of an emergency. */
    val onLight = Color(0xFF141E33)

    /** The one accent. Once per screen. */
    val sun = Color(0xFFFFC42E)

    val sos = Color(0xFFFF5D70)
    val sosSoft = Color(0xFF3B141C)
    val sosText = Color(0xFFFF8A97)
    val safe = Color(0xFF4FCB9A)
    val warn = Color(0xFFFFB964)

    private val members = listOf(
        0xFFE1C487, 0xFFF4B894, 0xFFFAB1B2, 0xFFEBB3DD, 0xFFCBBDF9, 0xFFACC7FF, 0xFF89D4F1, 0xFF96D9B4,
    ).map(::Color)

    fun member(colorIndex: Int): Color = members[colorIndex.mod(members.size)]
}

@Immutable
class Type(
    val display: TextStyle,
    val title: TextStyle,
    val heading: TextStyle,
    val label: TextStyle,
    val body: TextStyle,
    val caption: TextStyle,
)

private val LocalType = staticCompositionLocalOf<Type> { error("FambrellaTheme is missing") }

val type: Type @Composable get() = LocalType.current

/** Colours, type and language. [lang] is the language chosen on the phone; null stands for the one of the watch. */
@Composable
fun FambrellaTheme(lang: String?, content: @Composable () -> Unit) {
    val outside = LocalContext.current
    val context = remember(outside, lang) { outside.inLanguage(lang) }
    val resources = context.resources
    val rtl = resources.configuration.layoutDirection == View.LAYOUT_DIRECTION_RTL
    val fonts = Fonts.of(context)
    val type = remember(fonts, rtl) { type(fonts, if (rtl) 4 else 0) }
    CompositionLocalProvider(
        LocalContext provides context,
        LocalConfiguration provides resources.configuration,
        LocalResources provides resources,
        LocalLayoutDirection provides if (rtl) LayoutDirection.Rtl else LayoutDirection.Ltr,
        LocalType provides type,
    ) {
        MaterialTheme(colorScheme = colors, typography = remember(type) { material(type, fonts) }, content = content)
    }
}

private val colors = ColorScheme(
    primary = Ink.text,
    primaryDim = Ink.text,
    primaryContainer = Ink.raised,
    onPrimary = Ink.onLight,
    onPrimaryContainer = Ink.text,
    secondary = Ink.text,
    secondaryDim = Ink.soft,
    secondaryContainer = Ink.raised,
    onSecondary = Ink.onLight,
    onSecondaryContainer = Ink.text,
    tertiary = Ink.sun,
    tertiaryDim = Ink.sun,
    tertiaryContainer = Ink.raised,
    onTertiary = Ink.onLight,
    onTertiaryContainer = Ink.text,
    surfaceContainerLow = Ink.card,
    surfaceContainer = Ink.card,
    surfaceContainerHigh = Ink.raised,
    onSurface = Ink.text,
    onSurfaceVariant = Ink.soft,
    outline = Ink.line,
    outlineVariant = Ink.line,
    background = Ink.ground,
    onBackground = Ink.text,
    error = Ink.sos,
    errorDim = Ink.sos,
    errorContainer = Ink.sosSoft,
    onError = Ink.onLight,
    onErrorContainer = Ink.sosText,
)

/** Figtree, and IBM Plex Sans Arabic for every letter it does not have: a family can use both scripts at once. */
private class Fonts(context: Context) {
    val regular = family(context, R.font.figtree_regular, R.font.plex_arabic_regular)
    val medium = family(context, R.font.figtree_medium, R.font.plex_arabic_medium)
    val semibold = family(context, R.font.figtree_semibold, R.font.plex_arabic_semibold)

    private fun family(context: Context, @FontRes latin: Int, @FontRes arabic: Int): FontFamily {
        fun files(@FontRes font: Int) = FontFiles.Builder(Font.Builder(context.resources, font).build()).build()
        return FontFamily(
            Typeface.CustomFallbackBuilder(files(latin))
                .addCustomFallback(files(arabic))
                .setSystemFallback("sans-serif")
                .build(),
        )
    }

    companion object {
        private var loaded: Fonts? = null
        fun of(context: Context): Fonts = loaded ?: Fonts(context.applicationContext).also { loaded = it }
    }
}

/** [taller]: Arabic letters reach higher and lower and need more room between the lines. */
private fun type(fonts: Fonts, taller: Int): Type {
    fun style(font: FontFamily, size: Int, line: Int, tracking: Float = 0f) = TextStyle(
        fontFamily = font,
        fontSize = size.sp,
        lineHeight = (line + taller).sp,
        letterSpacing = (if (taller > 0) 0f else tracking).sp,
        fontFeatureSettings = "tnum",
        lineHeightStyle = LineHeightStyle(LineHeightStyle.Alignment.Center, LineHeightStyle.Trim.None),
        platformStyle = PlatformTextStyle(includeFontPadding = false),
        // Short lines in a round window: break them evenly.
        lineBreak = LineBreak.Heading,
        // A line must never end in the "un" of "unreachable". The long words of German carry soft hyphens in the texts.
        hyphens = Hyphens.None,
    )
    return Type(
        display = style(fonts.semibold, 34, 38, -0.8f),
        title = style(fonts.semibold, 22, 26, -0.4f),
        heading = style(fonts.semibold, 18, 22, -0.2f),
        label = style(fonts.semibold, 16, 20),
        body = style(fonts.regular, 15, 20),
        caption = style(fonts.medium, 13, 17),
    )
}

/** The same type for what Material draws by itself. */
private fun material(type: Type, fonts: Fonts): Typography {
    val arc = CurvedTextStyle(fontSize = 15.sp, fontFamily = fonts.medium)
    return Typography(
        arcLarge = arc,
        arcMedium = arc,
        arcSmall = arc,
        displayLarge = type.display,
        displayMedium = type.display,
        displaySmall = type.title,
        titleLarge = type.title,
        titleMedium = type.heading,
        titleSmall = type.label,
        labelLarge = type.label,
        labelMedium = type.label,
        labelSmall = type.caption,
        bodyLarge = type.body,
        bodyMedium = type.body,
        bodySmall = type.caption,
        bodyExtraSmall = type.caption,
    )
}
