# iOS / iPadOS app plan (Xcode)

**Goal:** a native universal app «فصاحة» for iPhone and iPad. It runs the web app offline from the app bundle, and every feature must work:
- microphone recording and voice analysis
- dictation (speech to text)
- voices, and Gemini AI with the owner's own key
- backup export and import, and audio/video file import
- external links
- dark mode, rotation, and iPad multitasking

The build must have zero errors and zero warnings. Finish by installing the app on the owner's iPhone and iPad.

Work in `ios/`. The web app stays the single source of truth; the iOS app only wraps it.

## 0. Check the Mac
- Run `xcodebuild -version` and `xcode-select -p`.
  - The path must point into Xcode.app. If it does not, ask the owner to run `sudo xcode-select -s /Applications/Xcode.app/Contents/Developer`.
- Run `xcrun simctl list runtimes`. An iOS runtime must exist; if none does, run `xcodebuild -downloadPlatform iOS`.
- Run `python3 v4/build.py`, then `cp fasaha-app.html ios/Fasaha/Web/index.html`. Add `ios/sync-web.sh` to do both.

## 1. Project
- Generate the project with XcodeGen. Commit `ios/project.yml` together with the generated `ios/Fasaha.xcodeproj`.
  - No Homebrew is needed: download the release binary from `https://github.com/yonaskolb/XcodeGen/releases/latest/download/xcodegen.zip` into a temp folder.
  - If that fails, write the `.xcodeproj` by hand.
  - Either way, the project must open in Xcode with no warnings and have a shared scheme named `Fasaha`.
- Targets: `Fasaha` (the app) and `FasahaUITests` (UI tests).
- Build settings:
  - iOS 16.0 deployment target; `TARGETED_DEVICE_FAMILY = 1,2`.
  - Bundle id `com.grayrixx101.fasaha`. If the personal team cannot register it, add a short suffix.
  - `MARKETING_VERSION = 4.3`, `CURRENT_PROJECT_VERSION = 1`, `CODE_SIGN_STYLE = Automatic`.
  - `SWIFT_VERSION = 5.0`, or Swift 6 with correct `@MainActor` use. There must be no warnings either way.
  - No Mac Catalyst.
- `Assets.xcassets`:
  - `AppIcon`: a single 1024 size, from `ios-assets/AppIcon-1024.png`.
  - Colorset `LaunchBackground`: light `#F2F5F4`, dark `#0D1514` (the page backgrounds).
  - `AccentColor`: `#0E5C55`.
- Add `Web/` as a folder reference, so `Web/index.html` lands in the bundle at `Web/index.html`.

## 2. Info.plist
- `CFBundleDisplayName` = `فصاحة`, `CFBundleDevelopmentRegion` = `ar`, `CFBundleLocalizations` = [`ar`].
- `NSMicrophoneUsageDescription` = «يستمع فصاحة إلى صوتك أثناء التدريب ليقيس نبرتك وسرعتك ووقفاتك ويقارنها بالصوت المرجعي. تسجيلاتك تبقى على جهازك.»
- `NSSpeechRecognitionUsageDescription` = «يحوّل فصاحة كلامك إلى نص أثناء التدريب لمطابقة القراءة وعدّ كلمات الحشو.»
  - This key is required: WebKit's speech recognition refuses without it.
- `NSCameraUsageDescription` = «لتصوير مقطع تتدرّب عليه أو تقلّده.»
- `NSPhotoLibraryUsageDescription` = «لاختيار مقطع صوتي أو فيديو من مكتبتك لتقلّده.»
  - The studio and lab have `<input type=file accept="audio/*,video/*">`, and iOS offers "Take Video" from it. The app crashes there without the camera string.
- `UILaunchScreen` = { `UIColorName` = `LaunchBackground` }.
- Orientations: iPhone gets portrait and both landscapes; iPad gets all four. Set `UIRequiresFullScreen` = NO for Split View and Slide Over.
- `ITSAppUsesNonExemptEncryption` = NO and `UIApplicationSupportsIndirectInputEvents` = YES.
- No arbitrary-loads exceptions: everything is HTTPS.

## 3. Swift (a SwiftUI app with one UIKit view controller)
- `FasahaApp` (`@main`, SwiftUI) shows a `UIViewControllerRepresentable` for `WebViewController`, with `.ignoresSafeArea()`.

### `LocalSchemeHandler` (`WKURLSchemeHandler` for scheme `fasaha`)
- The start URL is `fasaha://localhost/index.html`.
  - The host must be `localhost`. WebKit then treats the page as a secure context, so `getUserMedia` works. Capacitor uses `capacitor://localhost` for the same reason.
- Serve only files under `Bundle.main/Web`. Reject `..` and answer 404 for anything else.
- Reply with `HTTPURLResponse`:
  - Content-Type by file extension (`text/html; charset=utf-8` for html)
  - Content-Length
  - `Cache-Control: no-cache`
- Track stopped tasks. Never call `didReceive` or `didFinish` on a task after `stop`: WebKit raises an exception.

### `WKWebViewConfiguration`
- `setURLSchemeHandler(_, forURLScheme: "fasaha")` and `websiteDataStore = .default()`.
- `allowsInlineMediaPlayback = true` and `mediaTypesRequiringUserActionForPlayback = []`. The AI voice plays after a network reply, outside the tap, so it must not need a gesture.
- A `WKUserScript` at document start, main frame only: `window.fasahaNative = Object.freeze({platform:'ios', version:'<CFBundleShortVersionString>'});`
- Theme bridge:
  - A document-end script watches the `data-theme` attribute on `document.documentElement` (missing means auto; otherwise `light` or `dark`) and posts it to a `fasahaTheme` message handler.
  - Native code sets `overrideUserInterfaceStyle` (`.unspecified`, `.light` or `.dark`), so the status bar, keyboard and `prefers-color-scheme` follow the in-app theme.
  - Register message handlers through a weak proxy so there is no retain cycle.
- DEBUG only: forward `window.onerror`, `unhandledrejection`, `console.error` and `securitypolicyviolation` to a `fasahaLog` handler, printed with the prefix `FASAHA-JS`.

### `WKWebView`
- `isOpaque = false`, with background `LaunchBackground` on the view and on its `scrollView`.
- `scrollView.contentInsetAdjustmentBehavior = .never`. The CSS already pads with `env(safe-area-inset-*)`, and the page uses `viewport-fit=cover`.
- `allowsLinkPreview = false`, and pin the view to all four edges.
- DEBUG: `isInspectable = true` (iOS 16.4+).

### `WKUIDelegate`
- `requestMediaCapturePermissionFor`: `.grant` only when the origin is `fasaha://localhost`, otherwise `.deny`. Then only the system microphone prompt appears.
- `createWebViewWith` (target=_blank, window.open): open http(s) and mailto links in Safari with `UIApplication.shared.open`, and return nil. Settings has a link to https://aistudio.google.com/apikey.
- Alert, confirm and prompt panels: show a `UIAlertController` with «حسنًا» / «إلغاء». Call each completion handler exactly once, including when nothing can present.

### `WKNavigationDelegate`
- Action policy:
  - `shouldPerformDownload` → `.download`.
  - `fasaha:`, `about:`, `blob:` and `data:` → allow.
  - http, https, mailto and tel in the main frame → open externally and cancel.
  - Anything else → cancel.
- Response policy: `!canShowMIMEType` → `.download`.
- `didBecome download` (from an action or a response) → set the download delegate.
- `webViewWebContentProcessDidTerminate` → reload, or load the start URL.

### `WKDownloadDelegate`
Backup export uses `<a download>` with a blob URL (`saveFile` in `v4/src/js/00-util.js`).
- Save to a fresh temp folder with a sanitized version of the suggested filename.
- When it finishes, present `UIActivityViewController([fileURL])` with `popoverPresentationController.sourceView` and `sourceRect` set. iPad crashes without them.
- If it fails, show an Arabic alert.

### Audio and dictation
- Let WebKit manage `AVAudioSession`.
  - Only if device testing shows no sound with the ring/silent switch on, set `.playback` at launch, then test recording again.
- If `webkitSpeechRecognition` is missing in WKWebView, the app hides dictation by itself (`Listener.kind()` returns null).
  - Report it to the owner.
  - Do not use private APIs. A bridge built on `SFSpeechRecognizer` is a possible later step.

## 4. Verify (definition of done)
1. `xcodebuild -project ios/Fasaha.xcodeproj -scheme Fasaha -destination 'generic/platform=iOS Simulator' build` gives 0 errors and 0 warnings. Grep the log for `warning:`.
2. The device build compiles with `-destination 'generic/platform=iOS'` (with signing).
3. `FasahaUITests` pass on an iPhone simulator and an iPad simulator.
   - The web content appears: the home title «فصاحة» and the tab bar.
   - Open settings («الإعدادات والذكاء») and come back.
   - Attach screenshots.
   - Pre-grant the mic first: `xcrun simctl privacy <udid> grant microphone <bundle id>`.
4. DEBUG diagnostics: launch with `-FasahaDiagnostics YES` and print one JSON line prefixed `FASAHA-DIAG`. Check that:
   - `isSecureContext` is true and `location.origin` is `fasaha://localhost`.
   - `navigator.mediaDevices.getUserMedia` is present.
   - `MediaRecorder` is present and supports `audio/mp4`.
   - `webkitSpeechRecognition` is present.
   - It reports how many Arabic voices `speechSynthesis` has.
   - Opening IndexedDB and writing to it works, and a `localStorage` round-trip works.
   - There are no `FASAHA-JS` errors and no CSP violations.
5. Look at the screenshots on iPhone and iPad, portrait and landscape, light and dark.
   - Nothing sits under the status bar or the home indicator.
   - RTL is correct and the tab bar is placed right.
6. Data persists: change a setting, terminate the app, relaunch, and it is still there.
7. File flows:
   - Backup export opens the share sheet on iPhone and on iPad, with no crash.
   - Import accepts the exported file.
   - The audio/video file pickers open.
8. The AI Studio link opens Safari.
9. On the owner's real iPhone and iPad:
   - The app installs, and the microphone prompt shows the Arabic text.
   - Recording in the studio works, and playback is audible, also with the silent switch on.
   - Dictation works.
   - An AI request works after the owner pastes their key in «الإعدادات والذكاء».

## 5. Signing and devices
- Team ID:
  - List identities with `security find-identity -v -p codesigning`.
  - The team is the `OU` in `security find-certificate -c "Apple Development" -p | openssl x509 -noout -subject`.
  - If Xcode has no Apple account, ask the owner to add it once (Xcode → Settings → Accounts → + → Apple ID). Then build with `-allowProvisioningUpdates`.
- Devices:
  - List them with `xcrun devicectl list devices`.
  - Build for `platform=iOS,id=<udid>`.
  - Install with `xcrun devicectl device install app --device <udid> <path>.app`.
  - Launch with `xcrun devicectl device process launch --device <udid> com.grayrixx101.fasaha`.
- The owner must enable Developer Mode on each device (Settings → Privacy & Security → Developer Mode).
- With a free Apple ID, the owner must also trust the developer once (Settings → General → VPN & Device Management). Free-account installs expire after 7 days, and installing again renews them.

## 6. Tell the owner when done (in Arabic)
- The app starts with empty data, because its storage is separate from the website's.
  - To move progress: export a backup on the website («نسخة احتياطية»), then import it in the app.
  - The Gemini key is never in backups, so they paste it again in «الإعدادات والذكاء».
- If Google answers `API_KEY_HTTP_REFERRER_BLOCKED`, the key is restricted to websites. Use an unrestricted key or add an iOS-app restriction.
- Fonts load from Google when online; offline, the system Arabic fonts are used.
  - Optional later: bundle the three OFL fonts and allow `font-src 'self'` in an iOS-specific head in `build.py`.

## Don'ts
- No private WebKit APIs.
- Never put the owner's key in the app, in files or in logs.
- Don't change the `fasaha://localhost` origin.
- Don't edit built HTML by hand.
