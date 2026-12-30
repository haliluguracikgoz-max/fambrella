package online.fambrella.core.internal

import java.net.URI
import java.net.URISyntaxException

/** Links that open a screen of the app: `fambrella://chat/1`, `https://www.fambrella.online/chat/1` or `/chat/1`. */
internal object Links {
    /**
     * The path of a link, for example `/sos/…`, or null when it does not belong to us. Everything after the path is
     * left out except a query, because links also come from other apps.
     */
    fun normalize(link: String?, host: String): String? {
        val text = link?.trim()?.takeIf { it.isNotEmpty() && it.length <= MAX } ?: return null
        // Nothing behind it: whoever wrote this just wants the app.
        if (text.trimEnd('/').equals("fambrella:", ignoreCase = true)) return HOME
        val uri = try {
            URI(text)
        } catch (_: URISyntaxException) {
            return null
        }
        val path = when (uri.scheme?.lowercase()) {
            null -> if (uri.rawAuthority == null) uri.rawPath else return null
            // The first part of fambrella://sos/1 is a host for everybody else.
            "fambrella" -> "/" + listOfNotNull(uri.rawAuthority, uri.rawPath?.trim('/')?.ifEmpty { null }).joinToString("/")
            "https" -> if (uri.host.equals(host, ignoreCase = true)) uri.rawPath.orEmpty() else return null
            else -> return null
        }
        val clean = "/" + path.orEmpty().split('/').filter { it.isNotEmpty() && it != "." && it != ".." }.joinToString("/")
        val screen = if (clean == "/") HOME else clean
        return uri.rawQuery?.let { "$screen?$it" } ?: screen
    }

    /**
     * The page behind a path, to compare it with another one. A page about something with an id is the same however it
     * was opened. One without, like `/today`, looks different in every family, so that belongs to it.
     */
    fun page(path: String): String {
        val page = path.substringBefore('?')
        if (page.any(Char::isDigit)) return page
        val family = path.substringAfter('?', "").split('&').firstOrNull { it.startsWith("family=") } ?: return page
        return "$page?$family"
    }

    private const val HOME = "/home"
    private const val MAX = 2000
}
