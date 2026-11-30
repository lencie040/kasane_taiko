# 重ね太鼓 iOS 入れ物アプリ

iPhone の Safari は、素早く続けて叩いたタップの一部をページに渡さずに捨てる（16分の連打で半分前後が抜ける）。
このアプリは Web 版をそのまま表示しつつ、演奏のタッチだけをアプリ側で直接受け取ってゲームに渡すことで、取りこぼしをなくす。

## 作り方（Mac + Xcode）

1. Xcode → File → New → Project… → iOS の **App** を選ぶ。
   - Product Name: `KasaneTaiko`（何でもよい）
   - Interface: **SwiftUI** / Language: **Swift**
2. 左の一覧の `ContentView.swift` を開き、中身をこのフォルダの `ContentView.swift` で丸ごと置き換える。
3. 左上のプロジェクト（青いアイコン）→ TARGETS → **Signing & Capabilities** で Team に自分の Apple ID を選ぶ
   （Xcode → Settings → Accounts で Apple ID を追加しておく）。
4. iPhone をケーブルで Mac につなぎ、上部の実行先で自分の iPhone を選んで ▶（Run）。
5. 初回は iPhone で「設定 → 一般 → VPNとデバイス管理」から自分の Apple ID の開発元を信頼する。
   また「設定 → プライバシーとセキュリティ → デベロッパモード」をオンにする（再起動あり）。

無料の Apple ID で入れたアプリは、一般に約7日で起動できなくなる。そのときはもう一度 ▶ で入れ直す。

## 補足

- 記録や設定はアプリの中に別に保存される（Safari で遊んだ記録は引き継がれない）。
- マナーモードのスイッチに関係なく音が鳴る。
- `?debug=1` で確認したい場合は `ContentView.swift` の `gameURL` の末尾に `?debug=1` を付ける。
