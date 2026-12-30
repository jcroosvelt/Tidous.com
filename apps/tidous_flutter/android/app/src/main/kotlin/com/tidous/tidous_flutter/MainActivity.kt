package com.tidous.tidous_flutter

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.content.ComponentName
import android.content.pm.PackageManager
import android.graphics.Bitmap
import android.graphics.Color
import android.graphics.pdf.PdfRenderer
import android.os.Build
import android.os.Bundle
import android.os.ParcelFileDescriptor
import android.view.WindowManager
import io.flutter.embedding.android.FlutterActivity
import io.flutter.embedding.engine.FlutterEngine
import io.flutter.plugin.common.MethodChannel
import java.io.ByteArrayOutputStream
import java.io.File
import kotlin.concurrent.thread

class MainActivity : FlutterActivity() {
    /** Noms identiques aux alias du manifeste. */
    private val icons = listOf("tidous", "calculatrice", "meteo", "notes", "boussole")

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        // Captures interdites dès l'ouverture ; l'application les autorise pour les abonnés.
        window.addFlags(WindowManager.LayoutParams.FLAG_SECURE)
        // Le canal des notifications ; son contenu reste caché sur l'écran verrouillé si le téléphone le demande.
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            val channel = NotificationChannel("tidous", "Notifications", NotificationManager.IMPORTANCE_HIGH)
            channel.lockscreenVisibility = Notification.VISIBILITY_PRIVATE
            getSystemService(NotificationManager::class.java).createNotificationChannel(channel)
        }
    }

    override fun configureFlutterEngine(flutterEngine: FlutterEngine) {
        super.configureFlutterEngine(flutterEngine)
        MethodChannel(flutterEngine.dartExecutor.binaryMessenger, "tidous/shield").setMethodCallHandler { call, result ->
            when (call.method) {
                "secure" -> {
                    if (call.arguments == true) window.addFlags(WindowManager.LayoutParams.FLAG_SECURE)
                    else window.clearFlags(WindowManager.LayoutParams.FLAG_SECURE)
                    result.success(null)
                }
                "icon" -> result.success(icons.firstOrNull { enabled(it) } ?: "tidous")
                "setIcon" -> {
                    val name = call.arguments as? String
                    if (name == null || name !in icons) {
                        result.error("unknown_icon", null, null)
                    } else {
                        // La nouvelle d'abord : l'application ne doit jamais rester sans icône.
                        set(name, true)
                        icons.filter { it != name }.forEach { set(it, false) }
                        result.success(null)
                    }
                }
                else -> result.notImplemented()
            }
        }
        MethodChannel(flutterEngine.dartExecutor.binaryMessenger, "tidous/update").setMethodCallHandler(Updater(this))
        MethodChannel(flutterEngine.dartExecutor.binaryMessenger, "tidous/pdf").setMethodCallHandler { call, result ->
            val bytes = call.arguments as? ByteArray
            if (call.method != "pages" || bytes == null) {
                result.notImplemented()
            } else {
                thread {
                    val pages = runCatching { pdfPages(bytes) }.getOrNull()
                    runOnUiThread { if (pages == null) result.error("unreadable_pdf", null, null) else result.success(pages) }
                }
            }
        }
    }

    /** Les pages d'un PDF en images : une pièce d'identité se lit dans Tidous, sans autre application. */
    private fun pdfPages(bytes: ByteArray): List<ByteArray> {
        val file = File.createTempFile("piece", ".pdf", cacheDir)
        try {
            file.writeBytes(bytes)
            ParcelFileDescriptor.open(file, ParcelFileDescriptor.MODE_READ_ONLY).use { descriptor ->
                PdfRenderer(descriptor).use { pdf ->
                    return (0 until minOf(pdf.pageCount, 10)).map { index ->
                        pdf.openPage(index).use { page ->
                            // 1600 points au plus grand côté : lisible une fois agrandi, sans épuiser la mémoire.
                            val scale = 1600f / maxOf(page.width, page.height)
                            val bitmap = Bitmap.createBitmap(maxOf(1, (page.width * scale).toInt()), maxOf(1, (page.height * scale).toInt()), Bitmap.Config.ARGB_8888)
                            bitmap.eraseColor(Color.WHITE)
                            page.render(bitmap, null, null, PdfRenderer.Page.RENDER_MODE_FOR_DISPLAY)
                            val png = ByteArrayOutputStream()
                            bitmap.compress(Bitmap.CompressFormat.PNG, 100, png)
                            bitmap.recycle()
                            png.toByteArray()
                        }
                    }
                }
            }
        } finally {
            file.delete()
        }
    }

    private fun component(name: String) = ComponentName(this, "$packageName.Icon_$name")

    private fun enabled(name: String): Boolean {
        val state = packageManager.getComponentEnabledSetting(component(name))
        return state == PackageManager.COMPONENT_ENABLED_STATE_ENABLED ||
            (state == PackageManager.COMPONENT_ENABLED_STATE_DEFAULT && name == "tidous")
    }

    private fun set(name: String, on: Boolean) = packageManager.setComponentEnabledSetting(
        component(name),
        if (on) PackageManager.COMPONENT_ENABLED_STATE_ENABLED else PackageManager.COMPONENT_ENABLED_STATE_DISABLED,
        PackageManager.DONT_KILL_APP,
    )
}
