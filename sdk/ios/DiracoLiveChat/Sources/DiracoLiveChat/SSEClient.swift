import Foundation

/// Parsed raw Server-Sent Event frame (`event:` + joined `data:` lines).
public struct RawSSEMessage: Equatable, Sendable {
    public let event: String
    public let data: String

    public init(event: String, data: String) {
        self.event = event
        self.data = data
    }
}

/// Incremental line-by-line Server-Sent Events (SSE) parser.
public struct SSEEventParser {
    private var currentEvent: String = "message"
    private var dataLines: [String] = []

    public init() {}

    /// Feeds one line (without trailing newline) into the parser.
    /// Returns a completed `RawSSEMessage` when an empty delimiter line finishes a frame.
    public mutating func feed(line: String) -> RawSSEMessage? {
        let normalized = line.hasSuffix("\r") ? String(line.dropLast()) : line

        if normalized.isEmpty {
            guard !dataLines.isEmpty else {
                currentEvent = "message"
                return nil
            }
            let message = RawSSEMessage(event: currentEvent, data: dataLines.joined(separator: "\n"))
            currentEvent = "message"
            dataLines.removeAll(keepingCapacity: true)
            return message
        }

        if normalized.hasPrefix(":") {
            // Comment / heartbeat ping
            return nil
        }

        if normalized.hasPrefix("event:") {
            currentEvent = normalized.dropFirst(6).trimmingCharacters(in: .whitespaces)
        } else if normalized.hasPrefix("data:") {
            var value = String(normalized.dropFirst(5))
            if value.hasPrefix(" ") {
                value.removeFirst()
            }
            dataLines.append(value)
        }

        return nil
    }
}
