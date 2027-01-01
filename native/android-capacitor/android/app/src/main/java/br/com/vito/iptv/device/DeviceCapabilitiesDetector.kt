package br.com.vito.iptv.device

import android.app.ActivityManager
import android.app.UiModeManager
import android.content.Context
import android.content.pm.PackageManager
import android.content.res.Configuration
import android.media.MediaCodecList
import android.os.Build
import android.util.DisplayMetrics
import android.view.WindowManager
import androidx.webkit.WebViewCompat
import com.getcapacitor.JSObject

/**
 * Detector de capacidades reais do dispositivo Android (Celular, Android TV, Google TV e TV Box AOSP).
 * Evita confiar em strings de versão adulteradas por fabricantes genéricos.
 */
object DeviceCapabilitiesDetector {
    private const val PREFS_NAME = "vito_iptv_device_prefs"
    private const val KEY_MANUAL_TV_MODE = "manual_tv_mode"

    fun isManualTvModeEnabled(context: Context): Boolean {
        return context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
            .getBoolean(KEY_MANUAL_TV_MODE, false)
    }

    fun setManualTvMode(context: Context, enabled: Boolean) {
        context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
            .edit()
            .putBoolean(KEY_MANUAL_TV_MODE, enabled)
            .apply()
    }

    fun isTelevisionUiMode(context: Context): Boolean {
        val uiModeManager = context.getSystemService(Context.UI_MODE_SERVICE) as? UiModeManager
        return uiModeManager?.currentModeType == Configuration.UI_MODE_TYPE_TELEVISION
    }

    fun isLowRamDevice(context: Context): Boolean {
        val am = context.getSystemService(Context.ACTIVITY_SERVICE) as? ActivityManager
        return am?.isLowRamDevice ?: false
    }

    fun totalMemoryMb(context: Context): Long {
        val am = context.getSystemService(Context.ACTIVITY_SERVICE) as? ActivityManager ?: return 0L
        val info = ActivityManager.MemoryInfo()
        am.getMemoryInfo(info)
        return info.totalMem / (1024L * 1024L)
    }

    fun availableMemoryMb(context: Context): Long {
        val am = context.getSystemService(Context.ACTIVITY_SERVICE) as? ActivityManager ?: return 0L
        val info = ActivityManager.MemoryInfo()
        am.getMemoryInfo(info)
        return info.availMem / (1024L * 1024L)
    }

    fun detectHardwareDecoders(): JSObject {
        var avc = false
        var hevc = false
        var vp9 = false
        var av1 = false

        try {
            val codecList = MediaCodecList(MediaCodecList.REGULAR_CODECS)
            for (info in codecList.codecInfos) {
                if (info.isEncoder) continue
                val isHardware = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                    !info.isSoftwareOnly
                } else {
                    val lower = info.name.lowercase()
                    !lower.startsWith("omx.google.") && !lower.startsWith("c2.android.")
                }
                if (!isHardware) continue
                for (type in info.supportedTypes) {
                    when (type.lowercase()) {
                        "video/avc" -> avc = true
                        "video/hevc" -> hevc = true
                        "video/x-vnd.on2.vp9" -> vp9 = true
                        "video/av01" -> av1 = true
                    }
                }
            }
        } catch (_: Exception) {
            // Mantém flags conservadoras como false se MediaCodecList falhar
        }

        return JSObject().apply {
            put("avcH264", avc)
            put("hevcH265", hevc)
            put("vp9", vp9)
            put("av1", av1)
        }
    }

    fun detectWebViewMajorVersion(context: Context): Int? {
        return try {
            val pkg = WebViewCompat.getCurrentWebViewPackage(context) ?: return null
            pkg.versionName?.substringBefore('.')?.toIntOrNull()
        } catch (_: Exception) {
            null
        }
    }

    fun collectAsJson(context: Context): JSObject {
        val isTvUi = isTelevisionUiMode(context)
        val manualTv = isManualTvModeEnabled(context)
        val hasTouch = context.packageManager.hasSystemFeature(PackageManager.FEATURE_TOUCHSCREEN)
        val hasLeanback = context.packageManager.hasSystemFeature(PackageManager.FEATURE_LEANBACK)
        val lowRam = isLowRamDevice(context)
        val totalMb = totalMemoryMb(context)
        val availMb = availableMemoryMb(context)

        val metrics = DisplayMetrics()
        @Suppress("DEPRECATION")
        (context.getSystemService(Context.WINDOW_SERVICE) as? WindowManager)
            ?.defaultDisplay?.getRealMetrics(metrics)
        val widthPx = metrics.widthPixels
        val heightPx = metrics.heightPixels

        // TV Box AOSP frequentemente não declara Leanback nem UI_MODE_TELEVISION, mas não tem touchscreen
        val effectiveTv = manualTv || isTvUi || hasLeanback || !hasTouch
        val formFactor = when {
            effectiveTv -> "tv"
            minOf(widthPx, heightPx) >= 1200 -> "desktop"
            else -> "mobile"
        }
        val primaryInput = if (effectiveTv) "dpad" else if (hasTouch) "touch" else "pointer"

        return JSObject().apply {
            put("platform", "android-apk")
            put("formFactor", formFactor)
            put("primaryInput", primaryInput)
            put("isTelevisionUiMode", isTvUi)
            put("manualTvModeEnabled", manualTv)
            put("hasTouchscreen", hasTouch)
            put("isLowRamDevice", lowRam || (totalMb in 1..1536L))
            put("totalMemoryMb", totalMb)
            put("availableMemoryMb", availMb)
            put("screenWidthPx", widthPx)
            put("screenHeightPx", heightPx)
            put("supportsNativeMedia3", true)
            put("androidApiLevel", Build.VERSION.SDK_INT)
            detectWebViewMajorVersion(context)?.let { put("webViewMajorVersion", it) }
            put("hardwareDecoders", detectHardwareDecoders())
        }
    }
}
