import AVFoundation
import CallKit
import Foundation
import PushKit
import UIKit

#if canImport(PushToTalk)
import PushToTalk
#endif

/// Manages iOS 16+ system PushToTalk framework (`PTChannelManager`) for Lock-Screen PTT UI
/// and background audio wake, plus PushKit + CallKit fallback for environments awaiting Apple PTT entitlement.
final class SamPushToTalkManager: NSObject {
    static let shared = SamPushToTalkManager()

    private let channelUUID = UUID(uuidString: "A18E7420-8B4D-4E53-9F70-5A3A10000001")!
    private var voipRegistry: PKPushRegistry?
    private var callKitProvider: CXProvider?

#if canImport(PushToTalk)
    @available(iOS 16.0, *)
    private var ptChannelManager: PTChannelManager?
#endif

    func startSystemPtt(channelLabel: String, speakerImage: UIImage?) {
        SamAudioSessionManager.shared.activateForPtt(speaker: true)
        setupVoipPushKitFallback()

#if canImport(PushToTalk)
        if #available(iOS 16.0, *) {
            Task {
                do {
                    let manager = try await PTChannelManager.channelManager(
                        delegate: self,
                        restorationDelegate: self
                    )
                    self.ptChannelManager = manager
                    let descriptor = PTChannelDescriptor(name: channelLabel, image: speakerImage)
                    manager.requestJoinChannel(channelUUID: channelUUID, descriptor: descriptor)
                } catch {
                    NSLog("[SamPTT] PTChannelManager unavailable (fallback to Audio/VoIP): %@", error.localizedDescription)
                }
            }
        }
#endif
    }

    func updateActiveSpeaker(callsign: String, avatarImage: UIImage?, active: Bool) {
#if canImport(PushToTalk)
        if #available(iOS 16.0, *), let manager = ptChannelManager {
            Task {
                let participant: PTParticipant? = active
                    ? PTParticipant(name: callsign, image: avatarImage)
                    : nil
                try? await manager.setActiveRemoteParticipant(participant, channelUUID: channelUUID)
            }
        }
#endif
    }

    private func setupVoipPushKitFallback() {
        if voipRegistry != nil { return }
        let config = CXProviderConfiguration()
        config.supportsVideo = false
        config.maximumCallsPerCallGroup = 1
        config.supportedHandleTypes = [.generic]
        callKitProvider = CXProvider(configuration: config)
        callKitProvider?.setDelegate(self, queue: nil)

        let registry = PKPushRegistry(queue: DispatchQueue.main)
        registry.delegate = self
        registry.desiredPushTypes = [.voIP]
        voipRegistry = registry
    }
}

#if canImport(PushToTalk)
@available(iOS 16.0, *)
extension SamPushToTalkManager: PTChannelManagerDelegate, PTChannelRestorationDelegate {
    func channelDescriptor(restoredChannelUUID channelUUID: UUID) -> PTChannelDescriptor {
        return PTChannelDescriptor(name: "Sam Tactical Radio", image: nil)
    }

    func channelManager(_ channelManager: PTChannelManager, didJoinChannel channelUUID: UUID, reason: PTChannelJoinReason) {
        NSLog("[SamPTT] Joined system PTT channel")
    }

    func channelManager(_ channelManager: PTChannelManager, didLeaveChannel channelUUID: UUID, reason: PTChannelLeaveReason) {
        NSLog("[SamPTT] Left system PTT channel")
    }

    func channelManager(_ channelManager: PTChannelManager, failedToJoinChannel channelUUID: UUID, error: Error) {
        NSLog("[SamPTT] Failed to join channel: %@", error.localizedDescription)
    }

    func channelManager(_ channelManager: PTChannelManager, failedToLeaveChannel channelUUID: UUID, error: Error) {
        NSLog("[SamPTT] Failed to leave channel: %@", error.localizedDescription)
    }

    func channelManager(_ channelManager: PTChannelManager, failedToBeginTransmittingInChannel channelUUID: UUID, error: Error) {
        NSLog("[SamPTT] Failed to begin transmitting: %@", error.localizedDescription)
    }

    func channelManager(_ channelManager: PTChannelManager, failedToStopTransmittingInChannel channelUUID: UUID, error: Error) {
        NSLog("[SamPTT] Failed to stop transmitting: %@", error.localizedDescription)
    }

    func channelManager(_ channelManager: PTChannelManager, channelUUID: UUID, didBeginTransmittingFrom source: PTChannelTransmitRequestSource) {
        SamAudioSessionManager.shared.activateForPtt(speaker: true)
        SamPttModule.emitEvent("SamLockScreenPttDown", body: nil)
    }

    func channelManager(_ channelManager: PTChannelManager, channelUUID: UUID, didEndTransmittingFrom source: PTChannelTransmitRequestSource) {
        SamPttModule.emitEvent("SamLockScreenPttUp", body: nil)
    }

    func channelManager(_ channelManager: PTChannelManager, receivedEphemeralPushToken pushToken: Data) {
        let tokenHex = pushToken.map { String(format: "%02x", $0) }.joined()
        SamPttModule.emitEvent("SamPushWakeReceived", body: ["apnsPttToken": tokenHex])
    }

    func incomingPushResult(channelManager: PTChannelManager, channelUUID: UUID, pushPayload: [String: Any]) -> PTPushResult {
        let speakerName = (pushPayload["speakerCallsign"] as? String) ?? "OPERADOR"
        let participant = PTParticipant(name: speakerName, image: nil)
        SamAudioSessionManager.shared.activateForPtt(speaker: true)
        SamPttModule.emitEvent("SamPushWakeReceived", body: ["speakerCallsign": speakerName])
        return .activeRemoteParticipant(participant)
    }

    func channelManager(_ channelManager: PTChannelManager, didActivate audioSession: AVAudioSession) {
        SamAudioSessionManager.shared.activateForPtt(speaker: true)
    }

    func channelManager(_ channelManager: PTChannelManager, didDeactivate audioSession: AVAudioSession) {}
}
#endif

extension SamPushToTalkManager: PKPushRegistryDelegate, CXProviderDelegate {
    func pushRegistry(_ registry: PKPushRegistry, didUpdate pushCredentials: PKPushCredentials, for type: PKPushType) {
        let tokenHex = pushCredentials.token.map { String(format: "%02x", $0) }.joined()
        SamPttModule.emitEvent("SamPushWakeReceived", body: ["apnsVoipToken": tokenHex])
    }

    func pushRegistry(
        _ registry: PKPushRegistry,
        didReceiveIncomingPushWith payload: PKPushPayload,
        for type: PKPushType,
        completion: @escaping () -> Void
    ) {
        let speaker = (payload.dictionaryPayload["speakerCallsign"] as? String) ?? "SAM RADIO"
        let update = CXCallUpdate()
        update.remoteHandle = CXHandle(type: .generic, value: speaker)
        update.localizedCallerName = "PTT: \(speaker)"
        callKitProvider?.reportNewIncomingCall(with: UUID(), update: update) { _ in
            SamAudioSessionManager.shared.activateForPtt(speaker: true)
            SamPttModule.emitEvent("SamPushWakeReceived", body: ["speakerCallsign": speaker])
            completion()
        }
    }

    func providerDidReset(_ provider: CXProvider) {}
}
