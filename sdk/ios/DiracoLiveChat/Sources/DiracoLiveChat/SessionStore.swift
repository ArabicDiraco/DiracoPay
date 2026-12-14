import Foundation

public struct StoredChatSession: Codable, Equatable, Sendable {
    public let conversationId: String
    public let sessionToken: String

    public init(conversationId: String, sessionToken: String) {
        self.conversationId = conversationId
        self.sessionToken = sessionToken
    }
}

public protocol ChatSessionStore: AnyObject {
    func loadSession(forKey key: String) -> StoredChatSession?
    func saveSession(_ session: StoredChatSession, forKey key: String)
    func clearSession(forKey key: String)
}

public final class UserDefaultsChatSessionStore: ChatSessionStore {
    private let defaults: UserDefaults
    private let prefix: String

    public init(defaults: UserDefaults = .standard, prefix: String = "com.diraco.livechat.session.") {
        self.defaults = defaults
        self.prefix = prefix
    }

    public func loadSession(forKey key: String) -> StoredChatSession? {
        guard let data = defaults.data(forKey: prefix + key) else { return nil }
        return try? JSONDecoder().decode(StoredChatSession.self, from: data)
    }

    public func saveSession(_ session: StoredChatSession, forKey key: String) {
        guard let data = try? JSONEncoder().encode(session) else { return }
        defaults.set(data, forKey: prefix + key)
    }

    public func clearSession(forKey key: String) {
        defaults.removeObject(forKey: prefix + key)
    }
}

public final class InMemoryChatSessionStore: ChatSessionStore {
    private var storage: [String: StoredChatSession] = [:]

    public init() {}

    public func loadSession(forKey key: String) -> StoredChatSession? {
        storage[key]
    }

    public func saveSession(_ session: StoredChatSession, forKey key: String) {
        storage[key] = session
    }

    public func clearSession(forKey key: String) {
        storage.removeValue(forKey: key)
    }
}
