import Foundation
import Capacitor
import UserNotifications

#if canImport(FoundationModels)
import FoundationModels
#endif

/**
 * ExocortexNativeBridge (iOS 26+ / iPadOS 26+ / macOS Catalyst)
 *
 * Bridges three zero-bloat native capabilities to the Exocortex WebView:
 *   1. Apple On-Device Foundation Models (0 MB inside app binary — uses system Apple Intelligence runtime)
 *   2. Offline UNUserNotificationCenter scheduling (On This Day, Open Loops, Habit Drift)
 *   3. Local Application Support SQLite vault path for on-device FTS5 + float32 memory storage
 */
@objc(ExocortexNativeBridge)
public class ExocortexNativeBridge: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "ExocortexNativeBridge"
    public let jsName = "ExocortexNativeBridge"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "getCapabilities", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "generateConstrainedText", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "scheduleLocalNotification", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "getVaultPath", returnType: CAPPluginReturnPromise),
    ]

    private func resolveSqlitePath() -> String {
        let fm = FileManager.default
        let appSupport = fm.urls(for: .applicationSupportDirectory, in: .userDomainMask).first
            ?? fm.temporaryDirectory
        let dir = appSupport.appendingPathComponent("Exocortex", isDirectory: true)
        try? fm.createDirectory(at: dir, withIntermediateDirectories: true)
        return dir.appendingPathComponent("exocortex-brain.sqlite").path
    }

    private func isAppleFoundationModelAvailable() -> Bool {
        #if canImport(FoundationModels)
        if #available(iOS 26.0, macOS 26.0, *) {
            return SystemLanguageModel.default.isAvailable
        }
        #endif
        return false
    }

    @objc func getCapabilities(_ call: CAPPluginCall) {
        let osAiAvailable = isAppleFoundationModelAvailable()
        let isPad = UIDevice.current.userInterfaceIdiom == .pad
        call.resolve([
            "platform": isPad ? "ipados" : "ios",
            "osAiAvailable": osAiAvailable,
            "osAiBackend": osAiAvailable ? "apple_foundation_models" : "deterministic_composer",
            "osVersion": "iOS \(UIDevice.current.systemVersion)",
            "vaultPath": resolveSqlitePath(),
            "supportsLocalNotifications": true,
        ])
    }

    @objc func getVaultPath(_ call: CAPPluginCall) {
        call.resolve([
            "vaultPath": resolveSqlitePath(),
        ])
    }

    @objc func generateConstrainedText(_ call: CAPPluginCall) {
        let systemPrompt = call.getString("systemPrompt") ?? ""
        let userPrompt = call.getString("userPrompt") ?? ""
        guard !userPrompt.isEmpty else {
            call.reject("userPrompt is required")
            return
        }

        let start = Date()

        #if canImport(FoundationModels)
        if #available(iOS 26.0, macOS 26.0, *), SystemLanguageModel.default.isAvailable {
            Task {
                do {
                    let session = LanguageModelSession(instructions: systemPrompt)
                    let response = try await session.respond(to: userPrompt)
                    let elapsedMs = Int(Date().timeIntervalSince(start) * 1000)
                    call.resolve([
                        "text": response.content,
                        "backend": "apple_foundation_models",
                        "latencyMs": elapsedMs,
                    ])
                } catch {
                    call.reject("Apple Foundation Models generation failed: \(error.localizedDescription)")
                }
            }
            return
        }
        #endif

        call.reject("Apple Foundation Models is unavailable on this device; use deterministic composer.")
    }

    @objc func scheduleLocalNotification(_ call: CAPPluginCall) {
        let id = call.getInt("id") ?? Int.random(in: 10000...99999)
        let title = call.getString("title") ?? "Exocortex"
        let body = call.getString("body") ?? ""
        let triggerAtIso = call.getString("triggerAtIso")
        let deepLink = call.getString("deepLink") ?? "/today"

        let center = UNUserNotificationCenter.current()
        center.requestAuthorization(options: [.alert, .sound, .badge]) { granted, error in
            if let error = error {
                call.reject("Notification permission error: \(error.localizedDescription)")
                return
            }
            guard granted else {
                call.resolve(["scheduled": false])
                return
            }

            let content = UNMutableNotificationContent()
            content.title = title
            content.body = body
            content.sound = .default
            content.userInfo = ["deepLink": deepLink]

            var trigger: UNNotificationTrigger = UNTimeIntervalNotificationTrigger(
                timeInterval: 5,
                repeats: false
            )
            if let iso = triggerAtIso, let date = ISO8601DateFormatter().date(from: iso), date > Date() {
                let comps = Calendar.current.dateComponents([.year, .month, .day, .hour, .minute], from: date)
                trigger = UNCalendarNotificationTrigger(dateMatching: comps, repeats: false)
            }

            let request = UNNotificationRequest(
                identifier: "exocortex-\(id)",
                content: content,
                trigger: trigger
            )
            center.add(request) { addError in
                if let addError = addError {
                    call.reject("Failed to schedule notification: \(addError.localizedDescription)")
                } else {
                    call.resolve(["scheduled": true])
                }
            }
        }
    }
}
