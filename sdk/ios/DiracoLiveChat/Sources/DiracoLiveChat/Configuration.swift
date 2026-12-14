import Foundation

public struct DiracoLiveChatConfig {
    /// Base URL of your Diraco Pay server, e.g. `https://pay.diraco.com` or `http://localhost:3003`.
    public let baseURL: URL
    /// Publishable SDK key (`dlive_pk_...`) created in the Admin Panel under Live chat.
    public let apiKey: String
    /// Namespace key used when persisting the customer's chat session locally.
    public let storageKey: String
    /// URLSession used for REST and Server-Sent Events streaming.
    public let urlSession: URLSession
    /// Persistence backend for resuming the user's conversation across app launches.
    public let sessionStore: ChatSessionStore
    /// Automatically reconnect the real-time SSE stream when the network drops.
    public let autoReconnect: Bool
    /// Base delay in seconds before attempting a stream reconnect (exponential backoff up to 30s).
    public let reconnectBaseDelay: TimeInterval

    public init(
        baseURL: URL,
        apiKey: String,
        storageKey: String = "default",
        urlSession: URLSession = .shared,
        sessionStore: ChatSessionStore = UserDefaultsChatSessionStore(),
        autoReconnect: Bool = true,
        reconnectBaseDelay: TimeInterval = 2.0
    ) {
        self.baseURL = baseURL
        self.apiKey = apiKey
        self.storageKey = storageKey
        self.urlSession = urlSession
        self.sessionStore = sessionStore
        self.autoReconnect = autoReconnect
        self.reconnectBaseDelay = reconnectBaseDelay
    }

    func endpointURL(path: String, queryItems: [URLQueryItem] = []) -> URL? {
        let baseString = baseURL.absoluteString.trimmingCharacters(in: CharacterSet(charactersIn: "/"))
        let cleanPath = path.hasPrefix("/") ? path : "/\(path)"
        guard var components = URLComponents(string: baseString + cleanPath) else { return nil }
        if !queryItems.isEmpty {
            components.queryItems = queryItems
        }
        return components.url
    }
}
