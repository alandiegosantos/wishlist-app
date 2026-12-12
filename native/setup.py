"""Generate stock build projects once, then add the platform share handlers."""
import pathlib,subprocess,tempfile,shutil,plistlib
P=pathlib.Path
with tempfile.TemporaryDirectory() as tmp:
    subprocess.run(['flutter','create','--no-pub','--platforms=android,ios','--project-name=year_round_wishlist',tmp],check=True)
    for name in ['android','ios']:
        shutil.copytree(P(tmp)/name,name)
root=P('android/app/src/main')
shutil.copy('native/MainActivity.kt',next(root.rglob('MainActivity.kt')))
m=root/'AndroidManifest.xml'
m.write_text(m.read_text().replace('<application','<uses-permission android:name="android.permission.INTERNET"/>\n    <application android:allowBackup="false"').replace('android:label="year_round_wishlist"','android:label="Year-Round Wishlist"').replace('</activity>','''<intent-filter>
                <action android:name="android.intent.action.SEND"/>
                <category android:name="android.intent.category.DEFAULT"/>
                <data android:mimeType="text/plain"/>
            </intent-filter>
        </activity>'''))
shutil.copy('native/AppDelegate.swift','ios/Runner/AppDelegate.swift')
p=P('ios/Runner/Info.plist')
info=plistlib.loads(p.read_bytes())
info.pop('UIApplicationSceneManifest',None)
info.update(CFBundleDisplayName='Year-Round Wishlist',FlutterDeepLinkingEnabled=False,CFBundleURLTypes=[dict(CFBundleURLSchemes=['yearroundwishlist'])])
p.write_bytes(plistlib.dumps(info))
