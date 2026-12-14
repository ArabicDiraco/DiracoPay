import Foundation

public enum ChatConversationStatus: String, Codable, Equatable, Sendable {
    case open
    case pending
    case resolved
}

public enum ChatSenderRole: String, Codable, Equatable, Sendable {
    case customer
    case agent
    case system
}

public enum ChatPlatform: String, Codable, Equatable, Sendable {
    case ios
    case android
    case web
    case other
}

public enum ChatConnectionState: Equatable, Sendable {
    case disconnected
    case connecting
    case connected
    case reconnecting
}

public struct ChatCustomer: Codable, Equatable, Sendable {
    public var externalUserId: String?
    public var name: String
    public var email: String?
    public var locale: String?
    public var platform: ChatPlatform
    public var appVersion: String?
    public var osVersion: String?
    public var deviceModel: String?
    public var pushToken: String?
    public var metadata: [String: String]?

    public init(
        externalUserId: String? = nil,
        name: String,
        email: String? = nil,
        locale: String? = nil,
        platform: ChatPlatform = .ios,
        appVersion: String? = nil,
        osVersion: String? = nil,
        deviceModel: String? = nil,
        pushToken: String? = nil,
        metadata: [String: String]? = nil
    ) {
        self.externalUserId = externalUserId
        self.name = name
        self.email = email
        self.locale = locale
        self.platform = platform
        self.appVersion = appVersion
        self.osVersion = osVersion
        self.deviceModel = deviceModel
        self.pushToken = pushToken
        self.metadata = metadata
    }
}

public struct ChatCustomerInput: Encodable, Equatable, Sendable {
    public var externalUserId: String?
    public var name: String?
    public var email: String?
    public var locale: String?
    public var platform: ChatPlatform
    public var appVersion: String?
    public var osVersion: String?
    public var deviceModel: String?
    public var pushToken: String?
    public var metadata: [String: String]?

    public init(
        externalUserId: String? = nil,
        name: String? = nil,
        email: String? = nil,
        locale: String? = Locale.current.identifier,
        platform: ChatPlatform = .ios,
        appVersion: String? = nil,
        osVersion: String? = nil,
        deviceModel: String? = nil,
        pushToken: String? = nil,
        metadata: [String: String]? = nil
    ) {
        self.externalUserId = externalUserId
        self.name = name
        self.email = email
        self.locale = locale
        self.platform = platform
        self.appVersion = appVersion
        self.osVersion = osVersion
        self.deviceModel = deviceModel
        self.pushToken = pushToken
        self.metadata = metadata
    }
}

public struct ChatMessage: Codable, Identifiable, Equatable, Sendable {
    public let id: String
    public let conversationId: String
    public let senderRole: ChatSenderRole
    public let senderName: String
    public let body: String
    public let clientMessageId: String?
    public let createdAt: Date

    public init(
        id: String,
        conversationId: String,
        senderRole: ChatSenderRole,
        senderName: String,
        body: String,
        clientMessageId: String? = nil,
        createdAt: Date
    ) {
        self.id = id
        self.conversationId = conversationId
        self.senderRole = senderRole
        self.senderName = senderName
        self.body = body
        self.clientMessageId = clientMessageId
        self.createdAt = createdAt
    }
}

public struct ChatConversation: Codable, Identifiable, Equatable, Sendable {
    public let id: String
    public let status: ChatConversationStatus
    public let subject: String?
    public let customer: ChatCustomer
    public let assignedAgent: String?
    public let unreadForAgent: Int
    public let unreadForCustomer: Int
    public let lastMessagePreview: String
    public let lastMessageAt: Date
    public let createdAt: Date
    public let updatedAt: Date
}

public enum ChatRealtimeEvent: Equatable, Sendable {
    case hello(serverTime: Date)
    case conversationUpdated(ChatConversation)
    case messageCreated(conversation: ChatConversation, message: ChatMessage)
    case typing(conversationId: String, senderRole: ChatSenderRole, senderName: String, isTyping: Bool)
    case read(conversationId: String, reader: String)
}

public enum DiracoLiveChatError: LocalizedError, Equatable {
    case invalidURL
    case notConnected
    case emptyMessage
    case serverError(statusCode: Int, code: String, message: String)
    case decodingError(String)
    case networkError(String)

    public var errorDescription: String? {
        switch self {
        case .invalidURL:
            return "Invalid Live Chat server URL."
        case .notConnected:
            return "Live Chat session is not connected yet."
        case .emptyMessage:
            return "Message cannot be empty."
        case let .serverError(_, _, message):
            return message
        case let .decodingError(detail):
            return "Could not decode Live Chat response: \(detail)"
        case let .networkError(detail):
            return "Network error: \(detail)"
        }
    }
}

// MARK: - Wire payloads & ISO-8601 coding

struct CreateSessionRequest: Encodable {
    let sessionToken: String?
    let subject: String?
    let initialMessage: String?
    let customer: ChatCustomerInput?
}

struct CreateSessionResponse: Decodable {
    let sessionToken: String
    let conversation: ChatConversation
    let messages: [ChatMessage]
    let resumed: Bool
}

struct ConversationMessagesResponse: Decodable {
    let conversation: ChatConversation
    let messages: [ChatMessage]
}

struct SendMessageRequest: Encodable {
    let body: String
    let clientMessageId: String
}

struct SendMessageResponse: Decodable {
    let conversation: ChatConversation
    let message: ChatMessage
}

struct ConversationWrapperResponse: Decodable {
    let conversation: ChatConversation
}

struct TypingRequest: Encodable {
    let isTyping: Bool
}

struct ServerErrorPayload: Decodable {
    let error: String?
    let message: String?
}

struct RealtimeEventEnvelope: Decodable {
    let type: String
    let serverTime: Date?
    let conversation: ChatConversation?
    let message: ChatMessage?
    let conversationId: String?
    let senderRole: ChatSenderRole?
    let senderName: String?
    let isTyping: Bool?
    let reader: String?

    func toEvent() -> ChatRealtimeEvent? {
        switch type {
        case "hello":
            return .hello(serverTime: serverTime ?? Date())
        case "conversation.updated":
            guard let conversation else { return nil }
            return .conversationUpdated(conversation)
        case "message.created":
            guard let conversation, let message else { return nil }
            return .messageCreated(conversation: conversation, message: message)
        case "typing":
            guard let conversationId, let senderRole else { return nil }
            return .typing(
                conversationId: conversationId,
                senderRole: senderRole,
                senderName: senderName ?? "Support",
                isTyping: isTyping ?? false
            )
        case "read":
            guard let conversationId, let reader else { return nil }
            return .read(conversationId: conversationId, reader: reader)
        default:
            return nil
        }
    }
}

enum LiveChatJSON {
    static func makeDecoder() -> JSONDecoder {
        let decoder = JSONDecoder()
        decoder.dateDecodingStrategy = .custom { decoder in
            let container = try decoder.singleValueContainer()
            let raw = try container.decode(String.self)
            if let date = parseISO8601(raw) {
                return date
            }
            throw DecodingError.dataCorruptedError(
                in: container,
                debugDescription: "Invalid ISO-8601 date: \(raw)"
            )
        }
        return decoder
    }

    static func makeEncoder() -> JSONEncoder {
        let encoder = JSONEncoder()
        encoder.dateEncodingStrategy = .iso8601
        return encoder
    }

    private static func parseISO8601(_ value: String) -> Date? {
        let withFractional = ISO8601DateFormatter()
        withFractional.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
        if let d = withFractional.date(from: value) {
            return d
        }
        let standard = ISO8601DateFormatter()
        standard.formatOptions = [.withInternetDateTime]
        return standard.date(from: value)
    }
}
