# R8 rules for the release build.
#
# Everything R8 cannot see statically has to be kept here — reflection and the
# WebView bridge both look like dead code to it.

# --- WebView JS bridge ------------------------------------------------------
# The Angular app calls these methods by name off the injected window property,
# so R8 must neither rename nor drop them.
-keepclassmembers class com.superproductivity.superproductivity.webview.JavaScriptInterface {
    @android.webkit.JavascriptInterface <methods>;
}

# --- Capacitor plugin permissions -------------------------------------------
# Nothing in the program ever constructs a @CapacitorPlugin — annotation
# instances are runtime-generated proxies — so R8 concludes
# PluginHandle.pluginAnnotation can only ever hold null and folds permission
# calls down to `throw null` unless PluginHandle is kept.
-keep class com.getcapacitor.PluginHandle { *; }
