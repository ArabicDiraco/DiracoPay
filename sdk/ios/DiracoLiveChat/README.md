# DiracoLiveChat — iOS SDK (Swift Package)

Zero-dependency Swift Package for connecting an iOS app (SwiftUI or UIKit, iOS 15+) to **Diraco Pay Live Chat**, answered by staff in the ArabicDiraco admin (Diraco Pay → Live Chat).

## Features

- **Real-time bi-directional messaging** over HTTPS + Server-Sent Events (SSE) with automatic reconnection and exponential backoff.
- **Zero third-party dependencies** — pure Foundation, SwiftUI, and UIKit.
- **Drop-in UI** (`DiracoLiveChatView` for SwiftUI and `DiracoLiveChatViewController` for UIKit) or build your own UI on top of `DiracoLiveChatClient`.
- **Automatic session persistence** across app launches (`UserDefaultsChatSessionStore`, swappable for Keychain via `ChatSessionStore`).
- **Idempotent message sends**, customer identification, typing indicators, read receipts, and APNs push token registration.

## 1. Create an SDK key in the Admin Panel

1. Open the ArabicDiraco admin (admin.arabicdiraco.com) → Diraco Pay → Live Chat → SDK keys.
2. Click **Create key** (for example, `Diraco iOS App`).
3. Copy the generated `dlive_pk_...` publishable key.

## 2. Add the package in Xcode

1. In Xcode, open **File → Add Package Dependencies…**.
2. Click **Add Local…** and select `sdk/ios/DiracoLiveChat` (or paste your Git repository URL once pushed).
3. Add the **DiracoLiveChat** library to your iOS app target.

## 3. SwiftUI usage

```swift
import SwiftUI
import DiracoLiveChat

struct SupportChatScreen: View {
    @StateObject private var chat = DiracoLiveChatClient(
        config: DiracoLiveChatConfig(
            baseURL: URL(string: "https://diraco.com")!, // or http://localhost:3003 in Simulator
            apiKey: "dlive_pk_your_sdk_key_here"
        )
    )

    var body: some View {
        DiracoLiveChatView(
            client: chat,
            customer: ChatCustomerInput(
                externalUserId: "usr_123",
                name: "Omar Al Mansoori",
                email: "omar@example.com"
            )
        )
    }
}
```

## 4. UIKit usage

```swift
import UIKit
import DiracoLiveChat

let client = DiracoLiveChatClient(
    config: DiracoLiveChatConfig(
        baseURL: URL(string: "https://diraco.com")!,
        apiKey: "dlive_pk_your_sdk_key_here"
    )
)

let chatVC = DiracoLiveChatViewController(
    client: client,
    customer: ChatCustomerInput(name: "Omar Al Mansoori", email: "omar@example.com")
)
navigationController?.pushViewController(chatVC, animated: true)
```

## 5. Register APNs push token (optional)

```swift
func application(_ application: UIApplication, didRegisterForRemoteNotificationsWithDeviceToken deviceToken: Data) {
    Task {
        try? await chatClient.registerPushToken(deviceToken)
    }
}
```

## 6. Testing locally with the iOS Simulator

- Use `URL(string: "http://localhost:3003")!` in `DiracoLiveChatConfig` while `pnpm dev` is running.
- Remember to enable `NSAllowsLocalNetworking = YES` under `NSAppTransportSecurity` in your iOS target's `Info.plist` for local `http://localhost` development.

## Run SDK unit tests

```bash
cd sdk/ios/DiracoLiveChat
swift test
```
