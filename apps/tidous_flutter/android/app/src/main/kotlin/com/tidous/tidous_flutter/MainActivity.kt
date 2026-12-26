package com.tidous.tidous_flutter

import android.content.ComponentName
import android.content.pm.PackageManager
import android.os.Bundle
import android.view.WindowManager
import io.flutter.embedding.android.FlutterActivity
import io.flutter.embedding.engine.FlutterEngine
import io.flutter.plugin.common.MethodChannel

class MainActivity : FlutterActivity() {
    /** Noms identiques aux alias du manifeste. */
    private val icons = listOf("tidous", "calculatrice", "meteo", "notes", "boussole")

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        // Captures interdites dès l'ouverture ; l'application les autorise pour les abonnés.
        window.addFlags(WindowManager.LayoutParams.FLAG_SECURE)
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
