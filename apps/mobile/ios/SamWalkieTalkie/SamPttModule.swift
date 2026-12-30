import Foundation
import React
import UIKit

@objc(SamPttModule)
final class SamPttModule: RCTEventEmitter {

    private static weak var activeInstance: SamPttModule?
    private var currentCoverage = "AUTO-LINK"
    private var currentChannel = "ALPHA-01"
    private var currentCallsign = "SAM-UNIT"

    override init() {
        super.init()
        SamPttModule.activeInstance = self
    }

    override static func requiresMainQueueSetup() -> Bool { true }

    override func supportedEvents() -> [String]! {
        return [
            "SamLockScreenPttDown",
            "SamLockScreenPttUp",
            "SamMicAmplitude",
            "SamPushWakeReceived",
        ]
    }

    static func emitEvent(_ name: String, body: [String: Any]?) {
        DispatchQueue.main.async {
            activeInstance?.sendEvent(withName: name, body: body)
        }
    }

    @objc func startForegroundSession(
        _ params: NSDictionary,
        resolver resolve: @escaping RCTPromiseResolveBlock,
        rejecter reject: @escaping RCTPromiseRejectBlock
    ) {
        currentCallsign = (params["callsign"] as? String) ?? currentCallsign
        currentCoverage = (params["coverageCode"] as? String) ?? currentCoverage
        currentChannel = (params["channelCode"] as? String) ?? currentChannel

        let avatarImage = decodeImage(params["avatarDataUri"] as? String)
        SamPushToTalkManager.shared.startSystemPtt(
            channelLabel: "\(currentCoverage) · \(currentChannel)",
            speakerImage: avatarImage
        )
        SamLiveActivityBridge.shared.startOrUpdate(
            speakerCallsign: currentCallsign,
            coverageCode: currentCoverage,
            channelCode: currentChannel,
            isTransmitting: false,
            isReceiving: false,
            waveformBins: Array(repeating: 0.12, count: 12),
            avatarDataUri: params["avatarDataUri"] as? String
        )
        resolve(nil)
    }

    @objc func stopForegroundSession(
        _ resolve: @escaping RCTPromiseResolveBlock,
        rejecter reject: @escaping RCTPromiseRejectBlock
    ) {
        SamLiveActivityBridge.shared.endAll()
        SamAudioSessionManager.shared.deactivate()
        resolve(nil)
    }

    @objc func updateIncomingTransmission(
        _ params: NSDictionary,
        resolver resolve: @escaping RCTPromiseResolveBlock,
        rejecter reject: @escaping RCTPromiseRejectBlock
    ) {
        let active = (params["active"] as? Bool) ?? false
        let callsign = (params["speakerCallsign"] as? String) ?? currentCallsign
        let avatarUri = params["speakerAvatarDataUri"] as? String
        let bins = (params["waveformBins"] as? [Double]) ?? Array(repeating: 0.15, count: 12)

        if active {
            SamAudioSessionManager.shared.activateForPtt(speaker: true)
        }
        SamPushToTalkManager.shared.updateActiveSpeaker(
            callsign: callsign,
            avatarImage: decodeImage(avatarUri),
            active: active
        )
        SamLiveActivityBridge.shared.startOrUpdate(
            speakerCallsign: active ? callsign : currentCallsign,
            coverageCode: (params["coverageCode"] as? String) ?? currentCoverage,
            channelCode: (params["channelCode"] as? String) ?? currentChannel,
            isTransmitting: false,
            isReceiving: active,
            waveformBins: bins,
            avatarDataUri: avatarUri
        )
        resolve(nil)
    }

    @objc func updateLiveWaveform(
        _ params: NSDictionary,
        resolver resolve: @escaping RCTPromiseResolveBlock,
        rejecter reject: @escaping RCTPromiseRejectBlock
    ) {
        let bins = (params["waveformBins"] as? [Double]) ?? Array(repeating: 0.12, count: 12)
        let isTx = (params["isTransmitting"] as? Bool) ?? false
        let speaker = (params["speakerCallsign"] as? String) ?? currentCallsign

        SamLiveActivityBridge.shared.startOrUpdate(
            speakerCallsign: speaker,
            coverageCode: currentCoverage,
            channelCode: currentChannel,
            isTransmitting: isTx,
            isReceiving: !isTx,
            waveformBins: bins,
            avatarDataUri: nil
        )
        resolve(nil)
    }

    @objc func playTacticalToneBase64(
        _ wavBase64: String,
        resolver resolve: @escaping RCTPromiseResolveBlock,
        rejecter reject: @escaping RCTPromiseRejectBlock
    ) {
        SamAudioSessionManager.shared.playWavBase64(wavBase64)
        resolve(nil)
    }

    @objc func setSpeakerphoneRoute(
        _ enabled: Bool,
        resolver resolve: @escaping RCTPromiseResolveBlock,
        rejecter reject: @escaping RCTPromiseRejectBlock
    ) {
        SamAudioSessionManager.shared.setSpeakerphone(enabled)
        resolve(nil)
    }

    @objc func getBatteryLevel(
        _ resolve: @escaping RCTPromiseResolveBlock,
        rejecter reject: @escaping RCTPromiseRejectBlock
    ) {
        UIDevice.current.isBatteryMonitoringEnabled = true
        let level = UIDevice.current.batteryLevel
        resolve(level >= 0 ? Int(level * 100) : 100)
    }

    private func decodeImage(_ dataUri: String?) -> UIImage? {
        guard let uri = dataUri, !uri.isEmpty else { return nil }
        let rawB64 = uri.components(separatedBy: ",").last ?? uri
        guard let data = Data(base64Encoded: rawB64) else { return nil }
        return UIImage(data: data)
    }
}
