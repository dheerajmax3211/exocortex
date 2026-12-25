import Foundation

#if canImport(FoundationModels)
import FoundationModels
#endif

/**
 * Real Apple Silicon macOS native bridge & probe compiled with Xcode Swift 6.4+.
 * Modes:
 *   - Default (no args): probes Apple FoundationModels availability (0 MB app bloat).
 *   - `--phrase <systemPrompt> <userPrompt>`: executes live on-device FoundationModels inference
 *     and prints JSON `{ text, backend, latencyMs }` for Stage 4 Fact-Verification Shield auditing.
 */
@main
struct ExocortexAppleIntelligenceProbe {
    static func main() async {
        let args = CommandLine.arguments
        if args.count >= 4 && args[1] == "--phrase" {
            await runPhrase(systemPrompt: args[2], userPrompt: args[3])
            return
        }

        let osVersion = ProcessInfo.processInfo.operatingSystemVersionString
        let fmFrameworkLinked: Bool
        var osAiAvailable = false
        var availabilityDetail = "Framework unavailable on this SDK"

        #if canImport(FoundationModels)
        fmFrameworkLinked = true
        if #available(macOS 26.0, *) {
            switch SystemLanguageModel.default.availability {
            case .available:
                osAiAvailable = true
                availabilityDetail = "Apple FoundationModels ready (0 MB app bloat)"
            case .unavailable(let reason):
                osAiAvailable = false
                availabilityDetail = "Unavailable: \(reason)"
            @unknown default:
                osAiAvailable = false
                availabilityDetail = "Unknown availability state"
            }
        } else {
            availabilityDetail = "Requires macOS 26+"
        }
        #else
        fmFrameworkLinked = false
        #endif

        emitJson([
            "platform": "macos",
            "osVersion": osVersion,
            "foundationModelsLinked": fmFrameworkLinked,
            "osAiAvailable": osAiAvailable,
            "detail": availabilityDetail,
        ])
    }

    static func runPhrase(systemPrompt: String, userPrompt: String) async {
        let start = Date()
        #if canImport(FoundationModels)
        if #available(macOS 26.0, *), SystemLanguageModel.default.isAvailable {
            do {
                let session = LanguageModelSession(instructions: systemPrompt)
                let response = try await session.respond(to: userPrompt)
                let elapsedMs = Int(Date().timeIntervalSince(start) * 1000)
                emitJson([
                    "ok": true,
                    "backend": "apple_foundation_models",
                    "text": response.content,
                    "latencyMs": elapsedMs,
                ])
                return
            } catch {
                emitJson([
                    "ok": false,
                    "backend": "apple_foundation_models",
                    "error": error.localizedDescription,
                ])
                return
            }
        }
        #endif
        emitJson([
            "ok": false,
            "backend": "deterministic_composer",
            "error": "Apple FoundationModels unavailable on this device",
        ])
    }

    static func emitJson(_ payload: [String: Any]) {
        if let data = try? JSONSerialization.data(withJSONObject: payload, options: [.sortedKeys]),
           let json = String(data: data, encoding: .utf8) {
            print(json)
        }
    }
}
