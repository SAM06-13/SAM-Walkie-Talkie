import AVFoundation
import Foundation

/// Configures low-latency full-duplex hardware audio path (AEC, NS, AGC via `.voiceChat`)
/// with loudspeaker override so locked iPhones play incoming PTT transmissions out loud.
final class SamAudioSessionManager {
    static let shared = SamAudioSessionManager()

    private var tonePlayer: AVAudioPlayer?
    private var speakerEnabled = true

    private init() {
        registerNotifications()
    }

    func activateForPtt(speaker: Bool = true) {
        speakerEnabled = speaker
        let session = AVAudioSession.sharedInstance()
        do {
            try session.setCategory(
                .playAndRecord,
                mode: .voiceChat,
                options: [.defaultToSpeaker, .allowBluetooth, .allowBluetoothA2DP]
            )
            try session.setPreferredIOBufferDuration(0.01) // 10 ms ultra-low latency buffer
            try session.setPreferredSampleRate(48_000)
            try session.setActive(true)
            if speaker {
                try session.overrideOutputAudioPort(.speaker)
            } else {
                try session.overrideOutputAudioPort(.none)
            }
        } catch {
            NSLog("[SamAudioSession] Activation error: %@", error.localizedDescription)
        }
    }

    func setSpeakerphone(_ enabled: Bool) {
        speakerEnabled = enabled
        do {
            let session = AVAudioSession.sharedInstance()
            try session.overrideOutputAudioPort(enabled ? .speaker : .none)
        } catch {
            NSLog("[SamAudioSession] Route override error: %@", error.localizedDescription)
        }
    }

    func deactivate() {
        do {
            try AVAudioSession.sharedInstance().setActive(false, options: .notifyOthersOnDeactivation)
        } catch {
            NSLog("[SamAudioSession] Deactivate error: %@", error.localizedDescription)
        }
    }

    func playWavBase64(_ wavBase64: String) {
        guard let data = Data(base64Encoded: wavBase64) else { return }
        DispatchQueue.main.async {
            do {
                self.tonePlayer = try AVAudioPlayer(data: data)
                self.tonePlayer?.volume = 0.85
                self.tonePlayer?.prepareToPlay()
                self.tonePlayer?.play()
            } catch {
                NSLog("[SamAudioSession] Tone error: %@", error.localizedDescription)
            }
        }
    }

    private func registerNotifications() {
        NotificationCenter.default.addObserver(
            self,
            selector: #selector(handleInterruption),
            name: AVAudioSession.interruptionNotification,
            object: nil
        )
        NotificationCenter.default.addObserver(
            self,
            selector: #selector(handleRouteChange),
            name: AVAudioSession.routeChangeNotification,
            object: nil
        )
    }

    @objc private func handleInterruption(_ notification: Notification) {
        guard let info = notification.userInfo,
              let rawType = info[AVAudioSessionInterruptionTypeKey] as? UInt,
              let type = AVAudioSession.InterruptionType(rawValue: rawType) else { return }

        if type == .ended {
            activateForPtt(speaker: speakerEnabled)
        }
    }

    @objc private func handleRouteChange(_ notification: Notification) {
        if speakerEnabled {
            setSpeakerphone(true)
        }
    }
}
