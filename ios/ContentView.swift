// 重ね太鼓 iOS 入れ物アプリ
// ゲーム本体は Web 版をそのまま表示し、演奏のタッチだけをアプリ側で直接受け取ってゲームへ渡す。
// Safari（WebKit）は素早い2打目のタッチを捨てることがあるが、UIKit が受けるタッチには抜けがない。
//
// 使い方: Xcode で iOS の「App」（Interface: SwiftUI）を新規作成し、
// 生成された ContentView.swift の中身をこのファイルで丸ごと置き換える。

import SwiftUI
import WebKit
import AVFoundation
import ObjectiveC

// 取りこぼしの確認中は ?debug=1 を付けている。確認が終わったら外してよい。
private let gameURL = URL(string: "https://lencie040.github.io/kasane_taiko/?debug=1")!

struct ContentView: View {
    var body: some View {
        KasaneWebView()
            .ignoresSafeArea()
            .statusBarHidden(true)
            .persistentSystemOverlays(.hidden)
    }
}

struct KasaneWebView: UIViewRepresentable {
    func makeUIView(context: Context) -> WKWebView {
        // マナーモードのスイッチに関係なく音を鳴らす（音ゲーなので）。
        try? AVAudioSession.sharedInstance().setCategory(.playback, mode: .default, options: [.mixWithOthers])
        try? AVAudioSession.sharedInstance().setActive(true)

        let config = WKWebViewConfiguration()
        config.allowsInlineMediaPlayback = true
        config.mediaTypesRequiringUserActionForPlayback = []
        // ゲームに「アプリの中で動いている」ことを伝える。
        config.userContentController.addUserScript(WKUserScript(
            source: "window.KASANE_NATIVE_TOUCH = 1;",
            injectionTime: .atDocumentStart,
            forMainFrameOnly: true))

        let webView = WKWebView(frame: .zero, configuration: config)
        webView.isOpaque = false
        webView.backgroundColor = .black
        webView.scrollView.bounces = false
        webView.scrollView.contentInsetAdjustmentBehavior = .never
        webView.allowsBackForwardNavigationGestures = false
        if #available(iOS 16.4, *) { webView.isInspectable = true }
        // 画面全体（ウィンドウ）に届くタッチを、どのジェスチャー判定よりも先に見てゲームへ送る。
        TouchBridge.webView = webView
        _ = UIWindow.kasaneSwizzle
        webView.load(URLRequest(url: gameURL))
        return webView
    }

    func updateUIView(_ webView: WKWebView, context: Context) {}
}

/// ゲームへタッチを送る窓口。
@MainActor
enum TouchBridge {
    static weak var webView: WKWebView?

    /// ウィンドウに届いたイベントのうち、今まさに置かれた指だけをゲームへ送る。
    static func observe(_ event: UIEvent) {
        guard event.type == .touches, let webView,
              let began = event.allTouches?.filter({ $0.phase == .began }), !began.isEmpty else { return }
        let now = ProcessInfo.processInfo.systemUptime
        // [x, y, 何ms前に触れたか, 指の番号] を画面の座標（pt）で送る。
        let items = began.map { touch -> String in
            let p = touch.location(in: webView)
            let age = max(0, (now - touch.timestamp) * 1000)
            let id = ObjectIdentifier(touch).hashValue & 0x7fffffff
            return "[\(String(format: "%.1f", p.x)),\(String(format: "%.1f", p.y)),\(String(format: "%.1f", age)),\(id)]"
        }.joined(separator: ",")
        let size = webView.bounds.size
        webView.evaluateJavaScript(
            "window.kasaneNativeTouch&&window.kasaneNativeTouch([\(items)],\(size.width),\(size.height))")
    }
}

/// UIWindow の sendEvent に割り込む。ジェスチャー認識（Safari のダブルタップ判定など）より前に
/// すべてのタッチがここを通るので、速い連打でも抜けない。
extension UIWindow {
    @objc func kasane_sendEvent(_ event: UIEvent) {
        TouchBridge.observe(event)
        kasane_sendEvent(event) // 入れ替え後なので、元の sendEvent が呼ばれる
    }

    static let kasaneSwizzle: Void = {
        guard let original = class_getInstanceMethod(UIWindow.self, #selector(UIWindow.sendEvent(_:))),
              let replacement = class_getInstanceMethod(UIWindow.self, #selector(UIWindow.kasane_sendEvent(_:)))
        else { return }
        method_exchangeImplementations(original, replacement)
    }()
}
