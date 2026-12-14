#if canImport(SwiftUI)
import SwiftUI

/// Ready-to-use SwiftUI Live Chat screen that connects directly to the Diraco Pay Admin Panel.
public struct DiracoLiveChatView: View {
    @ObservedObject private var client: DiracoLiveChatClient
    private let customer: ChatCustomerInput?
    private let subject: String?
    private let title: String
    private let subtitle: String

    @State private var draft = ""
    @State private var isSending = false
    @State private var typingDebounceTask: Task<Void, Never>?

    public init(
        client: DiracoLiveChatClient,
        customer: ChatCustomerInput? = nil,
        subject: String? = "iOS App Support",
        title: String = "Diraco Support",
        subtitle: String = "We usually reply in a few minutes"
    ) {
        self.client = client
        self.customer = customer
        self.subject = subject
        self.title = title
        self.subtitle = subtitle
    }

    public var body: some View {
        VStack(spacing: 0) {
            headerBar
            Divider()
            messageList
            if let error = client.lastError {
                Text(error.localizedDescription)
                    .font(.caption)
                    .foregroundColor(.red)
                    .padding(.horizontal, 16)
                    .padding(.vertical, 6)
            }
            Divider()
            composerBar
        }
        .background(Color(red: 0.98, green: 0.985, blue: 0.99))
        .task {
            if client.connectionState == .disconnected {
                try? await client.connect(customer: customer, subject: subject)
            }
            await client.markAsRead()
        }
        .onDisappear {
            typingDebounceTask?.cancel()
            client.disconnect()
        }
    }

    private var headerBar: some View {
        HStack(spacing: 12) {
            VStack(alignment: .leading, spacing: 2) {
                Text(title)
                    .font(.headline)
                    .foregroundColor(Color(red: 0.07, green: 0.08, blue: 0.09))
                Text(subtitle)
                    .font(.caption)
                    .foregroundColor(.secondary)
            }
            Spacer()
            HStack(spacing: 6) {
                Circle()
                    .fill(statusColor)
                    .frame(width: 8, height: 8)
                Text(statusLabel)
                    .font(.caption.weight(.medium))
                    .foregroundColor(.secondary)
            }
            .padding(.horizontal, 10)
            .padding(.vertical, 5)
            .background(Color.black.opacity(0.05))
            .clipShape(Capsule())
        }
        .padding(.horizontal, 16)
        .padding(.vertical, 12)
        .background(Color.white)
    }

    private var messageList: some View {
        ScrollViewReader { proxy in
            ScrollView {
                LazyVStack(spacing: 12) {
                    if client.messages.isEmpty && client.connectionState == .connected {
                        Text("Send us a message to start chatting with Diraco Support.")
                            .font(.subheadline)
                            .foregroundColor(.secondary)
                            .multilineTextAlignment(.center)
                            .padding(.top, 36)
                            .padding(.horizontal, 24)
                    }

                    ForEach(client.messages) { message in
                        messageRow(message)
                            .id(message.id)
                    }

                    if client.isAgentTyping {
                        HStack {
                            Text("\(client.typingAgentName ?? "Support") is typing…")
                                .font(.caption)
                                .foregroundColor(.secondary)
                                .padding(.horizontal, 12)
                                .padding(.vertical, 8)
                                .background(Color.white)
                                .clipShape(RoundedRectangle(cornerRadius: 14, style: .continuous))
                            Spacer()
                        }
                        .id("typing-indicator")
                    }
                }
                .padding(16)
            }
            .onChange(of: client.messages.count) { _ in
                if let last = client.messages.last {
                    withAnimation(.easeOut(duration: 0.2)) {
                        proxy.scrollTo(last.id, anchor: .bottom)
                    }
                }
                Task { await client.markAsRead() }
            }
            .onChange(of: client.isAgentTyping) { typing in
                if typing {
                    withAnimation(.easeOut(duration: 0.2)) {
                        proxy.scrollTo("typing-indicator", anchor: .bottom)
                    }
                }
            }
        }
    }

    @ViewBuilder
    private func messageRow(_ message: ChatMessage) -> some View {
        if message.senderRole == .system {
            Text(message.body)
                .font(.caption)
                .foregroundColor(.secondary)
                .padding(.horizontal, 12)
                .padding(.vertical, 5)
                .background(Color.black.opacity(0.05))
                .clipShape(Capsule())
                .frame(maxWidth: .infinity, alignment: .center)
        } else {
            let isCustomer = message.senderRole == .customer
            HStack {
                if isCustomer { Spacer(minLength: 44) }
                VStack(alignment: isCustomer ? .trailing : .leading, spacing: 4) {
                    Text(message.body)
                        .font(.body)
                        .foregroundColor(isCustomer ? .white : Color(red: 0.07, green: 0.08, blue: 0.09))
                        .padding(.horizontal, 14)
                        .padding(.vertical, 10)
                        .background(isCustomer ? Color(red: 0.07, green: 0.08, blue: 0.09) : Color.white)
                        .overlay(
                            RoundedRectangle(cornerRadius: 16, style: .continuous)
                                .stroke(isCustomer ? Color.clear : Color.black.opacity(0.08), lineWidth: 1)
                        )
                        .clipShape(RoundedRectangle(cornerRadius: 16, style: .continuous))

                    Text(message.createdAt, style: .time)
                        .font(.caption2)
                        .foregroundColor(.secondary)
                }
                if !isCustomer { Spacer(minLength: 44) }
            }
        }
    }

    private var composerBar: some View {
        HStack(spacing: 10) {
            TextField("Message support…", text: $draft)
                .textFieldStyle(.plain)
                .padding(.horizontal, 14)
                .padding(.vertical, 10)
                .background(Color.black.opacity(0.05))
                .clipShape(RoundedRectangle(cornerRadius: 20, style: .continuous))
                .onChange(of: draft) { newValue in
                    typingDebounceTask?.cancel()
                    let typing = !newValue.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty
                    typingDebounceTask = Task {
                        await client.setTyping(typing)
                        if typing {
                            try? await Task.sleep(nanoseconds: 3_000_000_000)
                            if !Task.isCancelled {
                                await client.setTyping(false)
                            }
                        }
                    }
                }
                .onSubmit {
                    submitMessage()
                }

            Button(action: submitMessage) {
                Image(systemName: "arrow.up")
                    .font(.system(size: 15, weight: .semibold))
                    .foregroundColor(.white)
                    .frame(width: 36, height: 36)
                    .background(canSend ? Color(red: 0.07, green: 0.08, blue: 0.09) : Color.gray.opacity(0.35))
                    .clipShape(Circle())
            }
            .disabled(!canSend)
        }
        .padding(.horizontal, 14)
        .padding(.vertical, 10)
        .background(Color.white)
    }

    private var canSend: Bool {
        !isSending && !draft.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty
    }

    private var statusColor: Color {
        switch client.connectionState {
        case .connected:
            return Color(red: 0.12, green: 0.62, blue: 0.33)
        case .connecting, .reconnecting:
            return .orange
        case .disconnected:
            return .gray
        }
    }

    private var statusLabel: String {
        switch client.connectionState {
        case .connected:
            return "Live"
        case .connecting:
            return "Connecting"
        case .reconnecting:
            return "Reconnecting"
        case .disconnected:
            return "Offline"
        }
    }

    private func submitMessage() {
        let text = draft.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !text.isEmpty, !isSending else { return }
        draft = ""
        isSending = true
        typingDebounceTask?.cancel()

        Task {
            defer { isSending = false }
            await client.setTyping(false)
            do {
                _ = try await client.sendMessage(text)
            } catch {
                draft = text
            }
        }
    }
}

#if canImport(UIKit)
import UIKit

/// UIKit drop-in view controller wrapping `DiracoLiveChatView` for UIKit-based iOS apps.
public final class DiracoLiveChatViewController: UIHostingController<DiracoLiveChatView> {
    public init(
        client: DiracoLiveChatClient,
        customer: ChatCustomerInput? = nil,
        subject: String? = "iOS App Support",
        title: String = "Diraco Support",
        subtitle: String = "We usually reply in a few minutes"
    ) {
        let root = DiracoLiveChatView(
            client: client,
            customer: customer,
            subject: subject,
            title: title,
            subtitle: subtitle
        )
        super.init(rootView: root)
        self.title = title
    }

    @MainActor required dynamic init?(coder aDecoder: NSCoder) {
        fatalError("init(coder:) has not been implemented")
    }
}
#endif
#endif
