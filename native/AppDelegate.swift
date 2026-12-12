import Flutter
import UIKit

@main
@objc class AppDelegate: FlutterAppDelegate {
  private var imports: FlutterMethodChannel?
  override func application(_ application: UIApplication,
    didFinishLaunchingWithOptions options: [UIApplication.LaunchOptionsKey: Any]?) -> Bool {
    GeneratedPluginRegistrant.register(with: self)
    let vc = window!.rootViewController as! FlutterViewController
    let channel = FlutterMethodChannel(name: "wishlist/import", binaryMessenger: vc.binaryMessenger)
    imports = channel
    var initial = (options?[.url] as? URL)?.absoluteString
    channel.setMethodCallHandler { _, reply in
      reply(initial)
      initial = nil
    }
    return super.application(application, didFinishLaunchingWithOptions: options)
  }
  override func application(_ app: UIApplication, open url: URL,
    options: [UIApplication.OpenURLOptionsKey: Any] = [:]) -> Bool {
    if url.scheme == "yearroundwishlist" && url.host == "import" {
      imports?.invokeMethod("import", arguments: url.absoluteString)
      return true
    }
    return super.application(app, open: url, options: options)
  }
}
