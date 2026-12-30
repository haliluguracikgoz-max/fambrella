package online.fambrella.watchlink

import java.io.File
import kotlin.test.assertEquals
import kotlin.test.assertNotNull
import kotlin.test.assertTrue
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import org.junit.Assume.assumeTrue
import org.junit.Test

/** The watch app and its page about the link: `wear/` in this repository, or the folder in the property `fb.watch`. */
internal object WatchApp {
    private fun above(path: String): File? =
        generateSequence(File("").absoluteFile) { it.parentFile }.map { File(it, path) }.firstOrNull { it.exists() }

    private val folder: File? = (System.getProperty("fb.watch")?.let(::File) ?: above("wear"))?.takeIf { File(it, "PROTOCOL.md").exists() }

    /** A file of the watch app. A test ends here, without a fault, where the watch app is not there. */
    fun file(path: String): File {
        assumeTrue("the watch app is not here", folder != null)
        return File(folder, path)
    }

    /** Our own copy of a file. */
    fun ours(path: String): File = assertNotNull(above(path))

    /** The examples on the page for one path. */
    fun examples(path: String): List<String> {
        val page = file("PROTOCOL.md").readText().replace("\r\n", "\n")
        val chapter = page.substringAfter("\n### `$path`", "").substringBefore("\n### ").substringBefore("\n## ")
        val examples = Regex("```json\n(.*?)```", RegexOption.DOT_MATCHES_ALL).findAll(chapter).map { it.groupValues[1] }.toList()
        assertTrue(examples.isNotEmpty(), "no example for $path")
        return examples
    }
}

/** The two sides of the watch link live in different builds. This keeps them from drifting apart. */
class ProtocolTest {
    @Test
    fun `both sides use the same file, byte for byte`() {
        val theirs = WatchApp.file("app/src/main/kotlin/online/fambrella/watchlink/WatchLink.kt")
        assertEquals(theirs.readText(), WatchApp.ours("src/main/kotlin/online/fambrella/watchlink/WatchLink.kt").readText())
    }

    /** Knows every field of the example and loses none of it. */
    private inline fun <reified T> same(path: String) {
        for (example in WatchApp.examples(path)) {
            val read = assertNotNull(WatchLink.decode<T>(example.encodeToByteArray()), example)
            val again = WatchLink.json.parseToJsonElement(WatchLink.encode(read).decodeToString())
            assertEquals(WatchLink.json.parseToJsonElement(example).bare(), again.bare())
        }
    }

    /** Null and "not there" mean the same. */
    private fun JsonElement.bare(): JsonElement = when (this) {
        is JsonObject -> JsonObject(filterValues { it != JsonNull }.mapValues { it.value.bare() })
        is JsonArray -> JsonArray(map { it.bare() })
        else -> this
    }

    @Test
    fun `what we send is what the page says`() {
        same<Summary>(WatchLink.SUMMARY)
        same<Result>(WatchLink.RESULT)
        same<AlertEnd>(WatchLink.ALERT_END)
    }

    /** With the example of `docs/api/device.md`: watch, phone and server have to arrive at the same id. */
    @Test
    fun `a call for help has the same id everywhere`() {
        assertEquals("708c72d2-29aa-8f73-bd5a-0bb46451b1d9", helpSosId("help-checkin-1"))
    }
}
