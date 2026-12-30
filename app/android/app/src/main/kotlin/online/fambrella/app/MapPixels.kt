package online.fambrella.app

import android.graphics.Bitmap
import android.view.TextureView
import android.view.View
import android.view.ViewGroup
import kotlin.math.abs

/**
 * What the maps have really drawn. MapLibre cannot say it: its own snapshot is another map
 * that is drawn anew, without the faces.
 */
internal object MapPixels {
    private const val MAP = "org.maplibre.android.maps.MapView"

    /** A quarter of the width and height is enough, and a sixteenth of the memory. */
    private const val SCALE = 4

    /**
     * The colours at [points] (x, y, x, y, …) of every map that is [width] and [height] pixels
     * large. Empty when none of them shows anything yet.
     */
    fun read(
        root: View,
        width: Int,
        height: Int,
        points: IntArray,
    ): List<IntArray> {
        if (width < SCALE || height < SCALE) return emptyList()
        return surfacesIn(root, isMap = false)
            .filter { it.isAvailable && abs(it.width - width) <= 2 && abs(it.height - height) <= 2 }
            .mapNotNull { surface -> colours(surface, points) }
    }

    private fun colours(
        surface: TextureView,
        points: IntArray,
    ): IntArray? {
        val small =
            Bitmap.createBitmap(
                surface.width / SCALE,
                surface.height / SCALE,
                Bitmap.Config.ARGB_8888,
            )
        try {
            surface.getBitmap(small)
            return IntArray(points.size / 2) { i ->
                small.getPixel(
                    (points[2 * i] / SCALE).coerceIn(0, small.width - 1),
                    (points[2 * i + 1] / SCALE).coerceIn(0, small.height - 1),
                )
            }
        } catch (_: RuntimeException) {
            return null
        } finally {
            small.recycle()
        }
    }

    private fun surfacesIn(
        view: View,
        isMap: Boolean,
    ): List<TextureView> =
        when {
            view is TextureView -> if (isMap) listOf(view) else emptyList()
            view is ViewGroup -> {
                val inside = isMap || view.javaClass.name == MAP
                (0 until view.childCount).flatMap { surfacesIn(view.getChildAt(it), inside) }
            }
            else -> emptyList()
        }
}
