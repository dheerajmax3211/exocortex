import Capacitor
import Foundation
#if canImport(FoundationModels)
import FoundationModels
#endif

/// Lets Ask read memories with the model that comes with the phone. Nothing leaves the device.
@objc(PhoneAi)
final class PhoneAi: CAPPlugin, CAPBridgedPlugin {
    let identifier = "PhoneAi"
    let jsName = "PhoneAi"
    let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "state", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "read", returnType: CAPPluginReturnPromise),
    ]

    @objc func state(_ call: CAPPluginCall) {
        call.resolve(["state": Self.currentState()])
    }

    @objc func read(_ call: CAPPluginCall) {
        guard let system = call.getString("system"), let user = call.getString("user") else {
            return call.reject("A question is needed.")
        }
        #if canImport(FoundationModels)
        if #available(iOS 26.0, *), Self.currentState() == "ready" {
            Task {
                do {
                    call.resolve(["reply": try await MemoryReader.read(system: system, user: user)])
                } catch {
                    if MemoryReader.wasTooLong(error) {
                        call.reject("Too many memories at once.", "TOO_LONG")
                    } else {
                        call.reject("The phone's AI did not answer: \(error.localizedDescription)")
                    }
                }
            }
            return
        }
        #endif
        call.reject("This phone's AI is not ready.")
    }

    private static func currentState() -> String {
        #if canImport(FoundationModels)
        if #available(iOS 26.0, *) {
            switch SystemLanguageModel.default.availability {
            case .available: return "ready"
            case .unavailable(.appleIntelligenceNotEnabled): return "off"
            case .unavailable(.modelNotReady): return "preparing"
            default: return "missing"
            }
        }
        #endif
        return "missing"
    }
}

#if canImport(FoundationModels)
@available(iOS 26.0, *)
private enum MemoryReader {
    /// The model fills this in, so its reply always has the shape Ask expects.
    @Generable
    struct Reply {
        @Guide(description: "Numbers of the memories that contain the answer. Empty when none do.")
        var sources: [Int]
        @Guide(description: "True only when those memories contain the answer.")
        var found: Bool
        @Guide(description: "The answer in one to three short plain sentences.")
        var answer: String
    }

    /// iOS 27 reports this with a different error than iOS 26.
    static func wasTooLong(_ error: Error) -> Bool {
        if #available(iOS 27.0, *), case LanguageModelError.contextSizeExceeded = error { return true }
        if case LanguageModelSession.GenerationError.exceededContextWindowSize = error { return true }
        return false
    }

    static func read(system: String, user: String) async throws -> String {
        let session = LanguageModelSession(instructions: system)
        let reply = try await session.respond(to: user, generating: Reply.self, options: GenerationOptions(temperature: 0)).content
        let json: [String: Any] = ["found": reply.found, "answer": reply.answer, "sources": reply.sources]
        return String(decoding: try JSONSerialization.data(withJSONObject: json), as: UTF8.self)
    }
}
#endif
