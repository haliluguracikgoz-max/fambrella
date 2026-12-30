package online.fambrella.widget

import android.graphics.Bitmap
import java.io.File
import org.junit.Assume.assumeNotNull
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode

/**
 * Makes the pictures with which Android offers the widgets, in every language, light and dark. They are the widgets
 * themselves with a fictional family in them. After a change of their look:
 * `./gradlew :fb_widget:testDebugUnitTest --tests '*PreviewPictures' -PwidgetPreviews`
 */
@RunWith(RobolectricTestRunner::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(sdk = [37])
internal class PreviewPictures {
    private class Places(val lang: String, val home: String, val school: String, val park: String)

    private val languages = listOf(
        Places("en", "Home", "School", "Park"),
        Places("tr", "Ev", "Okul", "Park"),
        Places("de", "Zuhause", "Schule", "Park"),
        Places("fr", "Maison", "École", "Parc"),
        Places("es", "Casa", "Colegio", "Parque"),
        Places("pt", "Casa", "Escola", "Parque"),
        Places("ar", "المنزل", "المدرسة", "الحديقة"),
    )

    @Test
    fun make() {
        val res = System.getProperty("fb.previews")
        assumeNotNull(res)
        val s = Samples
        for (places in languages) for (dark in listOf(false, true)) {
            val glass = Glass(places.lang, dark, dpi = 320)
            val folder = File(res, listOfNotNull("drawable", places.lang.takeIf { it != "en" }, "night".takeIf { dark }, "xhdpi").joinToString("-")).apply { mkdirs() }
            val family = s.facts(s.summary(
                s.mehmet.with(place = places.home, since = 60 * 14), s.zeynep.with(place = places.school, since = 60 * 5),
                s.can.with(place = places.school, since = 1), s.nermin.with(place = places.park, since = 125), s.kemal.with(place = places.park, since = 130),
            ))
            fun save(name: String, picture: Bitmap) =
                File(folder, "fb_widget_preview_$name.webp").outputStream().use { check(picture.compress(Bitmap.CompressFormat.WEBP_LOSSLESS, 100, it)) }
            save("family", glass.photograph(glass.show(glass.family(family, 336f, 212f), 336f, 212f)))
            save("ok", glass.photograph(glass.show(glass.ok(s.facts(), 152f, 152f), 152f, 152f)))
            // The word is the same everywhere.
            if (places.lang == "en") save("sos", glass.photograph(glass.show(glass.sos(s.facts(), 152f, 152f), 152f, 152f)))
        }
    }
}
