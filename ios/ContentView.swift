// 重ね太鼓 iOS 入れ物アプリ
// ゲーム本体は Web 版をそのまま表示し、演奏のタッチだけをアプリ側で直接受け取ってゲームへ渡す。
// Safari（WebKit）は素早い2打目のタッチを捨てることがあるが、UIKit が受けるタッチには抜けがない。
//
// 使い方: Xcode で iOS の「App」（Interface: SwiftUI）を新規作成し、
// 生成された ContentView.swift の中身をこのファイルで丸ごと置き換える。

import SwiftUI
import WebKit
import AVFoundation
import UIKit.UIGestureRecognizerSubclass

private let gameURL = URL(string: "https://lencie040.github.io/kasane_taiko/")!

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
        webView.addGestureRecognizer(TouchForwarder(webView: webView))
        webView.load(URLRequest(url: gameURL))
        return webView
    }

    func updateUIView(_ webView: WKWebView, context: Context) {}
}

/// WebView に届くタッチを横から見て、指が置かれた瞬間をゲームへ送る。
/// タッチを奪わない（cancelsTouchesInView = false）ので、メニュー操作などは今までどおり Web 側で動く。
final class TouchForwarder: UIGestureRecognizer, UIGestureRecognizerDelegate {
    private weak var webView: WKWebView?

    init(webView: WKWebView) {
        self.webView = webView
        super.init(target: nil, action: nil)
        cancelsTouchesInView = false
        delaysTouchesBegan = false
        delaysTouchesEnded = false
        delegate = self
    }

    func gestureRecognizer(_ gestureRecognizer: UIGestureRecognizer,
                           shouldRecognizeSimultaneouslyWith other: UIGestureRecognizer) -> Bool { true }

    override func touchesBegan(_ touches: Set<UITouch>, with event: UIEvent) {
        guard let webView else { return }
        let now = ProcessInfo.processInfo.systemUptime
        // [x, y, 何ms前に触れたか, 指の番号] を画面の座標（pt）で送る。
        let items = touches.map { touch -> String in
            let p = touch.location(in: webView)
            let age = max(0, (now - touch.timestamp) * 1000)
            let id = ObjectIdentifier(touch).hashValue & 0x7fffffff
            return "[\(String(format: "%.1f", p.x)),\(String(format: "%.1f", p.y)),\(String(format: "%.1f", age)),\(id)]"
        }.joined(separator: ",")
        let size = webView.bounds.size
        webView.evaluateJavaScript(
            "window.kasaneNativeTouch&&window.kasaneNativeTouch([\(items)],\(size.width),\(size.height))")
    }

    override func touchesEnded(_ touches: Set<UITouch>, with event: UIEvent) { finishIfIdle(event) }
    override func touchesCancelled(_ touches: Set<UITouch>, with event: UIEvent) { finishIfIdle(event) }

    /// すべての指が離れたら次のタッチに備えて状態を戻す（この認識器は何も「認識」しない）。
    private func finishIfIdle(_ event: UIEvent) {
        let stillDown = event.allTouches?.contains { $0.phase != .ended && $0.phase != .cancelled } ?? false
        if !stillDown { state = .failed }
    }
}
