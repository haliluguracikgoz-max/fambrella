package online.fambrella.wear.fake

import android.content.Intent
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.wear.compose.material3.AppScaffold
import online.fambrella.wear.app
import online.fambrella.wear.ui.MainActivity
import online.fambrella.wear.ui.theme.FambrellaTheme
import online.fambrella.wear.ui.theme.Look
import online.fambrella.wear.ui.theme.Page
import online.fambrella.wear.ui.theme.Pill
import online.fambrella.wear.ui.theme.Title

/** Debug builds only: chooses what the pretended phone plays, on a watch without a cable. */
class FakeActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        val fake = app as FakeApp
        setContent {
            var lang by remember { mutableStateOf("tr") }
            FambrellaTheme("en") {
                AppScaffold {
                    Page {
                        text("title") { Title("Fake phone") }
                        item("lang") { modifier, transformation ->
                            Pill("Language: $lang", { lang = next(lang) }, modifier, transformation, Look.main)
                        }
                        items(Scene.entries, { it.name }) { scene, modifier, transformation ->
                            Pill(scene.about, { play(fake, scene, lang) }, modifier, transformation)
                        }
                    }
                }
            }
        }
    }

    private fun next(lang: String): String = LANGUAGES[(LANGUAGES.indexOf(lang) + 1) % LANGUAGES.size]

    private fun play(fake: FakeApp, scene: Scene, lang: String) {
        fake.play(scene, lang, after = 1_500)
        startActivity(Intent(this, MainActivity::class.java))
        finish()
    }

    private companion object {
        val LANGUAGES = listOf("tr", "en", "fr", "de", "es", "pt", "ar")
    }
}
