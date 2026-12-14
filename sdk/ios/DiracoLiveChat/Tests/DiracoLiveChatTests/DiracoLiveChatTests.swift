import Foundation
import XCTest
@testable import DiracoLiveChat

final class MockURLProtocol: URLProtocol {
    static var handler: ((URLRequest) throws -> (HTTPURLResponse, Data))?

    override class func canInit(with request: URLRequest) -> Bool { true }
    override class func canonicalRequest(for request: URLRequest) -> URLRequest { request }

    override func startLoading() {
        guard let handler = MockURLProtocol.handler else {
            client?.urlProtocol(self, didFailWithError: URLError(.badServerResponse))
            return
        }
        do {
            let (response, data) = try handler(request)
            client?.urlProtocol(self, didReceive: response, cacheStoragePolicy: .notAllowed)
            client?.urlProtocol(self, didLoad: data)
            client?.urlProtocolDidFinishLoading(self)
        } catch {
            client?.urlProtocol(self, didFailWithError: error)
        }
    }

    override func stopLoading() {}
}

final class DiracoLiveChatTests: XCTestCase {
    private func makeMockSession() -> URLSession {
        let config = URLSessionConfiguration.ephemeral
        config.protocolClasses = [MockURLProtocol.self]
        return URLSession(configuration: config)
    }

    func testSSEParserHandlesEventsMultilineDataAndHeartbeats() {
        var parser = SSEEventParser()
        XCTAssertNil(parser.feed(line: ": ping 123456"))
        XCTAssertNil(parser.feed(line: "event: message.created"))
        XCTAssertNil(parser.feed(line: "data: {\"type\":\"message.created\","))
        XCTAssertNil(parser.feed(line: "data: \"ok\":true}"))
        let frame = parser.feed(line: "")

        XCTAssertEqual(frame?.event, "message.created")
        XCTAssertEqual(frame?.data, "{\"type\":\"message.created\",\n\"ok\":true}")
    }

    @MainActor
    func testConnectSendMessageAndPersistSession() async throws {
        let store = InMemoryChatSessionStore()
        let session = makeMockSession()
        let baseURL = URL(string: "https://pay.diraco.com")!
        let config = DiracoLiveChatConfig(
            baseURL: baseURL,
            apiKey: "dlive_pk_test1234567890",
            storageKey: "unit-test",
            urlSession: session,
            sessionStore: store,
            autoReconnect: false
        )

        MockURLProtocol.handler = { req in
            let url = req.url!.absoluteString
            if url.hasSuffix("/api/v1/live-chat/sessions") {
                XCTAssertEqual(req.value(forHTTPHeaderField: "X-Diraco-Chat-Key"), "dlive_pk_test1234567890")
                let json = """
                {
                  "sessionToken": "dlive_st_session_abc",
                  "resumed": false,
                  "conversation": {
                    "id": "chat_100",
                    "status": "open",
                    "subject": "iOS Help",
                    "customer": { "name": "Amina", "platform": "ios" },
                    "assignedAgent": null,
                    "unreadForAgent": 0,
                    "unreadForCustomer": 0,
                    "lastMessagePreview": "",
                    "lastMessageAt": "2026-12-14T15:00:00.000Z",
                    "createdAt": "2026-12-14T15:00:00.000Z",
                    "updatedAt": "2026-12-14T15:00:00.000Z"
                  },
                  "messages": []
                }
                """
                let resp = HTTPURLResponse(url: req.url!, statusCode: 201, httpVersion: nil, headerFields: nil)!
                return (resp, Data(json.utf8))
            }

            if url.hasSuffix("/api/v1/live-chat/conversations/chat_100/messages") {
                XCTAssertEqual(req.value(forHTTPHeaderField: "Authorization"), "Bearer dlive_st_session_abc")
                let json = """
                {
                  "conversation": {
                    "id": "chat_100",
                    "status": "open",
                    "subject": "iOS Help",
                    "customer": { "name": "Amina", "platform": "ios" },
                    "assignedAgent": null,
                    "unreadForAgent": 1,
                    "unreadForCustomer": 0,
                    "lastMessagePreview": "Hello support!",
                    "lastMessageAt": "2026-12-14T15:01:00.000Z",
                    "createdAt": "2026-12-14T15:00:00.000Z",
                    "updatedAt": "2026-12-14T15:01:00.000Z"
                  },
                  "message": {
                    "id": "msg_200",
                    "conversationId": "chat_100",
                    "senderRole": "customer",
                    "senderName": "Amina",
                    "body": "Hello support!",
                    "createdAt": "2026-12-14T15:01:00.000Z"
                  }
                }
                """
                let resp = HTTPURLResponse(url: req.url!, statusCode: 201, httpVersion: nil, headerFields: nil)!
                return (resp, Data(json.utf8))
            }

            XCTFail("Unexpected URL: \(url)")
            throw URLError(.unsupportedURL)
        }

        let client = DiracoLiveChatClient(config: config)
        try await client.connect(customer: ChatCustomerInput(name: "Amina"), subject: "iOS Help", startStream: false)

        XCTAssertEqual(client.conversation?.id, "chat_100")
        XCTAssertEqual(store.loadSession(forKey: "unit-test")?.sessionToken, "dlive_st_session_abc")

        let sent = try await client.sendMessage("Hello support!")
        XCTAssertEqual(sent.id, "msg_200")
        XCTAssertEqual(client.messages.last?.body, "Hello support!")

        client.resetSession()
        XCTAssertNil(store.loadSession(forKey: "unit-test"))
        XCTAssertNil(client.conversation)
    }
}
