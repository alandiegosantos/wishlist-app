package com.example.year_round_wishlist

import android.content.Intent
import io.flutter.embedding.android.FlutterActivity
import io.flutter.embedding.engine.FlutterEngine
import io.flutter.plugin.common.MethodChannel

class MainActivity: FlutterActivity() {
    private lateinit var channel: MethodChannel
    private fun text(i: Intent?) = if (i?.action == Intent.ACTION_SEND && i.type == "text/plain")
        i.getStringExtra(Intent.EXTRA_TEXT) else null
    override fun configureFlutterEngine(engine: FlutterEngine) {
        super.configureFlutterEngine(engine)
        channel = MethodChannel(engine.dartExecutor.binaryMessenger,"wishlist/import")
        channel.setMethodCallHandler { call, result ->
            if (call.method == "initial") result.success(text(intent)) else result.notImplemented()
        }
    }
    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        text(intent)?.let { channel.invokeMethod("import",it) }
    }
}
