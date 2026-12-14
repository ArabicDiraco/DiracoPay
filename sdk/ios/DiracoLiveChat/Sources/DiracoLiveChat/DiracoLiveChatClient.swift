import Foundation
import Combine
#if canImport(UIKit)
import UIKit
#endif

/// Main client for connecting an iOS app to the Diraco Pay Admin Panel Live Chat.
///
/// Handles session bootstrap & persistence, real-time Server-Sent Events (SSE) streaming with
/// automatic reconnection, idempotent message delivery, typing indicators, and APNs push token registration.
@MainActor
public final class DiracoLiveChatClient: ObservableObject {
    public let config: DiracoLiveChatConfig

    @Published public private(set) var conversation: ChatConversation?
    @Published public private(set) var messages: [ChatMessage] = []
    @Published public private(set) var connectionState: ChatConnectionState = .disconnected
    @Published public private(set) var isAgentTyping: Bool = false
    @Published public private(set) var typingAgentName: String?
    @Published public private(set) var unreadCount: Int = 0
    @Published public private(set) var lastError: DiracoLiveChatError?

    private var session: StoredChatSession?
    private var streamTask: Task<Void, Never>?
    private var typingResetTask: Task<Void, Never>?
    private let decoder = LiveChatJSON.makeDecoder()
    private let encoder = LiveChatJSON.makeEncoder()

    public init(config: DiracoLiveChatConfig) {
        self.config = config
        self.session = config.sessionStore.loadSession(forKey: config.storageKey)
    }

    deinit {
        streamTask?.cancel()
        typingResetTask?.cancel()
    }

    // MARK: - Public API

    /// Connects (or resumes) the user's live chat session and starts the real-time stream.
    public func connect(
        customer: ChatCustomerInput? = nil,
        subject: String? = nil,
        initialMessage: String? = nil,
        startStream: Bool = true
    ) async throws {
        connectionState = .connecting
        lastError = nil

        let enrichedCustomer = enrichCustomer(customer)
        let payload = CreateSessionRequest(
            sessionToken: session?.sessionToken,
            subject: subject,
            initialMessage: initialMessage,
            customer: enrichedCustomer
        )

        do {
            let response: CreateSessionResponse = try await request(
                path: "/api/v1/live-chat/sessions",
                method: "POST",
                body: payload,
                authMode: .sdkKey
            )

            let stored = StoredChatSession(
                conversationId: response.conversation.id,
                sessionToken: response.sessionToken
            )
            self.session = stored
            config.sessionStore.saveSession(stored, forKey: config.storageKey)
            self.conversation = response.conversation
            self.messages = response.messages
            self.unreadCount = response.conversation.unreadForCustomer

            if startStream {
                startRealtimeStream()
            } else {
                connectionState = .connected
            }
        } catch let error as DiracoLiveChatError {
            connectionState = .disconnected
            lastError = error
            throw error
        } catch {
            let wrapped = DiracoLiveChatError.networkError(error.localizedDescription)
            connectionState = .disconnected
            lastError = wrapped
            throw wrapped
        }
    }

    /// Stops the real-time SSE stream without clearing the saved conversation session.
    public func disconnect() {
        streamTask?.cancel()
        streamTask = nil
        typingResetTask?.cancel()
        typingResetTask = nil
        isAgentTyping = false
        connectionState = .disconnected
    }

    /// Clears the saved local session so the next `connect()` starts a fresh conversation.
    public func resetSession() {
        disconnect()
        session = nil
        conversation = nil
        messages = []
        unreadCount = 0
        config.sessionStore.clearSession(forKey: config.storageKey)
    }

    /// Sends a text message from the iOS user with optimistic rendering and idempotent retries.
    @discardableResult
    public func sendMessage(_ text: String) async throws -> ChatMessage {
        let trimmed = text.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !trimmed.isEmpty else { throw DiracoLiveChatError.emptyMessage }
        guard let activeSession = session else { throw DiracoLiveChatError.notConnected }

        let clientMessageId = "ios_\(UUID().uuidString.lowercased())"
        let optimistic = ChatMessage(
            id: "local_\(clientMessageId)",
            conversationId: activeSession.conversationId,
            senderRole: .customer,
            senderName: conversation?.customer.name ?? "You",
            body: trimmed,
            clientMessageId: clientMessageId,
            createdAt: Date()
        )
        messages.append(optimistic)

        do {
            let response: SendMessageResponse = try await request(
                path: "/api/v1/live-chat/conversations/\(activeSession.conversationId)/messages",
                method: "POST",
                body: SendMessageRequest(body: trimmed, clientMessageId: clientMessageId),
                authMode: .sessionToken(activeSession.sessionToken)
            )
            self.conversation = response.conversation
            replaceOrAppend(message: response.message, replacingClientMessageId: clientMessageId)
            return response.message
        } catch {
            messages.removeAll { $0.clientMessageId == clientMessageId && $0.id.hasPrefix("local_") }
            if let chatErr = error as? DiracoLiveChatError {
                lastError = chatErr
                throw chatErr
            }
            let wrapped = DiracoLiveChatError.networkError(error.localizedDescription)
            lastError = wrapped
            throw wrapped
        }
    }

    /// Updates the customer's identity, email, or custom metadata on the active conversation.
    public func identify(_ customer: ChatCustomerInput) async throws {
        guard let activeSession = session else { throw DiracoLiveChatError.notConnected }
        let response: ConversationWrapperResponse = try await request(
            path: "/api/v1/live-chat/conversations/\(activeSession.conversationId)/customer",
            method: "PATCH",
            body: enrichCustomer(customer),
            authMode: .sessionToken(activeSession.sessionToken)
        )
        self.conversation = response.conversation
    }

    /// Registers an APNs push token (raw Data from `didRegisterForRemoteNotificationsWithDeviceToken`).
    public func registerPushToken(_ deviceTokenData: Data) async throws {
        let hex = deviceTokenData.map { String(format: "%02x", $0) }.joined()
        try await registerPushToken(hexString: hex)
    }

    /// Registers an APNs push token as a hex string.
    public func registerPushToken(hexString: String) async throws {
        try await identify(ChatCustomerInput(pushToken: hexString))
    }

    /// Broadcasts whether the iOS user is currently typing.
    public func setTyping(_ isTyping: Bool) async {
        guard let activeSession = session else { return }
        _ = try? await requestVoid(
            path: "/api/v1/live-chat/conversations/\(activeSession.conversationId)/typing",
            method: "POST",
            body: TypingRequest(isTyping: isTyping),
            authMode: .sessionToken(activeSession.sessionToken)
        )
    }

    /// Marks support agent replies as read and clears `unreadCount`.
    public func markAsRead() async {
        guard let activeSession = session else { return }
        if let response: ConversationWrapperResponse = try? await request(
            path: "/api/v1/live-chat/conversations/\(activeSession.conversationId)/read",
            method: "POST",
            body: Optional<String>.none,
            authMode: .sessionToken(activeSession.sessionToken)
        ) {
            self.conversation = response.conversation
            self.unreadCount = response.conversation.unreadForCustomer
        }
    }

    /// Fetches any messages sent while the app was backgrounded or offline.
    public func refreshMessages() async throws {
        guard let activeSession = session else { throw DiracoLiveChatError.notConnected }
        let lastServerId = messages.last(where: { !$0.id.hasPrefix("local_") })?.id
        let query = lastServerId.map { [URLQueryItem(name: "after", value: $0)] } ?? []
        let response: ConversationMessagesResponse = try await request(
            path: "/api/v1/live-chat/conversations/\(activeSession.conversationId)",
            method: "GET",
            queryItems: query,
            body: Optional<String>.none,
            authMode: .sessionToken(activeSession.sessionToken)
        )
        self.conversation = response.conversation
        self.unreadCount = response.conversation.unreadForCustomer
        for msg in response.messages {
            replaceOrAppend(message: msg, replacingClientMessageId: msg.clientMessageId)
        }
    }

    // MARK: - Real-time SSE Streaming

    private func startRealtimeStream() {
        streamTask?.cancel()
        guard let activeSession = session else { return }

        streamTask = Task { [weak self] in
            guard let self else { return }
            var attempt = 0

            while !Task.isCancelled {
                do {
                    try await self.consumeStream(session: activeSession)
                    attempt = 0
                } catch is CancellationError {
                    break
                } catch {
                    if !self.config.autoReconnect || Task.isCancelled {
                        self.connectionState = .disconnected
                        break
                    }
                    attempt += 1
                    self.connectionState = .reconnecting
                    let delay = min(self.config.reconnectBaseDelay * pow(1.6, Double(attempt - 1)), 30.0)
                    try? await Task.sleep(nanoseconds: UInt64(delay * 1_000_000_000))
                    try? await self.refreshMessages()
                }
            }
        }
    }

    private func consumeStream(session activeSession: StoredChatSession) async throws {
        guard let url = config.endpointURL(path: "/api/v1/live-chat/conversations/\(activeSession.conversationId)/stream") else {
            throw DiracoLiveChatError.invalidURL
        }

        var urlRequest = URLRequest(url: url)
        urlRequest.httpMethod = "GET"
        urlRequest.timeoutInterval = 300
        urlRequest.setValue("text/event-stream", forHTTPHeaderField: "Accept")
        urlRequest.setValue("Bearer \(activeSession.sessionToken)", forHTTPHeaderField: "Authorization")

        let (bytes, response) = try await config.urlSession.bytes(for: urlRequest)
        guard let http = response as? HTTPURLResponse, (200...299).contains(http.statusCode) else {
            let code = (response as? HTTPURLResponse)?.statusCode ?? 0
            throw DiracoLiveChatError.serverError(statusCode: code, code: "STREAM_ERROR", message: "SSE stream rejected (\(code)).")
        }

        connectionState = .connected
        var parser = SSEEventParser()

        for try await line in bytes.lines {
            if Task.isCancelled { break }
            if let frame = parser.feed(line: line) {
                handleSSEFrame(frame)
            }
        }
    }

    private func handleSSEFrame(_ frame: RawSSEMessage) {
        guard let data = frame.data.data(using: .utf8),
              let envelope = try? decoder.decode(RealtimeEventEnvelope.self, from: data),
              let event = envelope.toEvent() else {
            return
        }

        switch event {
        case .hello:
            connectionState = .connected
        case let .conversationUpdated(updated):
            conversation = updated
            unreadCount = updated.unreadForCustomer
        case let .messageCreated(updated, message):
            conversation = updated
            unreadCount = updated.unreadForCustomer
            replaceOrAppend(message: message, replacingClientMessageId: message.clientMessageId)
            if message.senderRole == .agent {
                isAgentTyping = false
                typingAgentName = nil
            }
        case let .typing(_, senderRole, senderName, isTyping):
            guard senderRole == .agent else { return }
            isAgentTyping = isTyping
            typingAgentName = isTyping ? senderName : nil
            typingResetTask?.cancel()
            if isTyping {
                typingResetTask = Task { [weak self] in
                    try? await Task.sleep(nanoseconds: 6_000_000_000)
                    guard !Task.isCancelled else { return }
                    self?.isAgentTyping = false
                    self?.typingAgentName = nil
                }
            }
        case .read:
            break
        }
    }

    // MARK: - Helpers

    private func replaceOrAppend(message: ChatMessage, replacingClientMessageId: String?) {
        if let existingIndex = messages.firstIndex(where: { $0.id == message.id }) {
            messages[existingIndex] = message
            return
        }
        if let clientId = replacingClientMessageId,
           let localIndex = messages.firstIndex(where: { $0.clientMessageId == clientId }) {
            messages[localIndex] = message
            return
        }
        messages.append(message)
    }

    private func enrichCustomer(_ input: ChatCustomerInput?) -> ChatCustomerInput {
        var customer = input ?? ChatCustomerInput()
        if customer.appVersion == nil {
            let short = Bundle.main.infoDictionary?["CFBundleShortVersionString"] as? String
            let build = Bundle.main.infoDictionary?["CFBundleVersion"] as? String
            if let short, let build {
                customer.appVersion = "\(short) (\(build))"
            } else {
                customer.appVersion = short
            }
        }
        #if canImport(UIKit)
        if customer.deviceModel == nil {
            customer.deviceModel = UIDevice.current.model
        }
        if customer.osVersion == nil {
            customer.osVersion = "\(UIDevice.current.systemName) \(UIDevice.current.systemVersion)"
        }
        #endif
        return customer
    }

    private enum AuthMode {
        case sdkKey
        case sessionToken(String)
    }

    private func request<Body: Encodable, Response: Decodable>(
        path: String,
        method: String,
        queryItems: [URLQueryItem] = [],
        body: Body?,
        authMode: AuthMode
    ) async throws -> Response {
        let data = try await executeRaw(path: path, method: method, queryItems: queryItems, body: body, authMode: authMode)
        do {
            return try decoder.decode(Response.self, from: data)
        } catch {
            throw DiracoLiveChatError.decodingError(error.localizedDescription)
        }
    }

    private func requestVoid<Body: Encodable>(
        path: String,
        method: String,
        queryItems: [URLQueryItem] = [],
        body: Body?,
        authMode: AuthMode
    ) async throws {
        _ = try await executeRaw(path: path, method: method, queryItems: queryItems, body: body, authMode: authMode)
    }

    private func executeRaw<Body: Encodable>(
        path: String,
        method: String,
        queryItems: [URLQueryItem],
        body: Body?,
        authMode: AuthMode
    ) async throws -> Data {
        guard let url = config.endpointURL(path: path, queryItems: queryItems) else {
            throw DiracoLiveChatError.invalidURL
        }

        var urlRequest = URLRequest(url: url)
        urlRequest.httpMethod = method
        urlRequest.setValue("application/json", forHTTPHeaderField: "Accept")

        switch authMode {
        case .sdkKey:
            urlRequest.setValue(config.apiKey, forHTTPHeaderField: "X-Diraco-Chat-Key")
        case let .sessionToken(token):
            urlRequest.setValue("Bearer \(token)", forHTTPHeaderField: "Authorization")
        }

        if let body {
            urlRequest.setValue("application/json", forHTTPHeaderField: "Content-Type")
            urlRequest.httpBody = try encoder.encode(body)
        }

        let (data, response) = try await config.urlSession.data(for: urlRequest)
        guard let http = response as? HTTPURLResponse else {
            throw DiracoLiveChatError.networkError("Invalid server response.")
        }

        guard (200...299).contains(http.statusCode) else {
            let errPayload = try? decoder.decode(ServerErrorPayload.self, from: data)
            throw DiracoLiveChatError.serverError(
                statusCode: http.statusCode,
                code: errPayload?.error ?? "HTTP_\(http.statusCode)",
                message: errPayload?.message ?? "Server returned status \(http.statusCode)."
            )
        }

        return data
    }
}
