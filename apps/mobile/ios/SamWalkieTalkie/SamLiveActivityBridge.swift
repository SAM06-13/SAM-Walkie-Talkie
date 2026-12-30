import Foundation
#if canImport(ActivityKit)
import ActivityKit
#endif

/// Shared ActivityAttributes definition compiled into both the main app and SamLockScreenWidget extension.
#if canImport(ActivityKit)
@available(iOS 16.1, *)
public struct SamRadioActivityAttributes: ActivityAttributes {
    public struct ContentState: Codable, Hashable {
        public var speakerCallsign: String
        public var coverageCode: String
        public var channelCode: String
        public var isTransmitting: Bool
        public var isReceiving: Bool
        public var waveformBins: [Double]
        public var avatarFilePath: String?

        public init(
            speakerCallsign: String,
            coverageCode: String,
            channelCode: String,
            isTransmitting: Bool,
            isReceiving: Bool,
            waveformBins: [Double],
            avatarFilePath: String?
        ) {
            self.speakerCallsign = speakerCallsign
            self.coverageCode = coverageCode
            self.channelCode = channelCode
            self.isTransmitting = isTransmitting
            self.isReceiving = isReceiving
            self.waveformBins = waveformBins
            self.avatarFilePath = avatarFilePath
        }
    }

    public var channelTitle: String

    public init(channelTitle: String) {
        self.channelTitle = channelTitle
    }
}
#endif

final class SamLiveActivityBridge {
    static let shared = SamLiveActivityBridge()
    private let appGroupId = "group.com.samwalkietalkie.shared"

    func startOrUpdate(
        speakerCallsign: String,
        coverageCode: String,
        channelCode: String,
        isTransmitting: Bool,
        isReceiving: Bool,
        waveformBins: [Double],
        avatarDataUri: String?
    ) {
        let avatarPath = cacheAvatarToAppGroup(avatarDataUri)

#if canImport(ActivityKit)
        if #available(iOS 16.1, *) {
            let state = SamRadioActivityAttributes.ContentState(
                speakerCallsign: speakerCallsign,
                coverageCode: coverageCode,
                channelCode: channelCode,
                isTransmitting: isTransmitting,
                isReceiving: isReceiving,
                waveformBins: Array(waveformBins.prefix(12)),
                avatarFilePath: avatarPath
            )

            Task {
                if let existing = Activity<SamRadioActivityAttributes>.activities.first {
                    await existing.update(ActivityContent(state: state, staleDate: nil))
                } else if ActivityAuthorizationInfo().areActivitiesEnabled {
                    let attrs = SamRadioActivityAttributes(channelTitle: "\(coverageCode) // \(channelCode)")
                    _ = try? Activity<SamRadioActivityAttributes>.request(
                        attributes: attrs,
                        content: ActivityContent(state: state, staleDate: nil),
                        pushType: .token
                    )
                }
            }
        }
#endif
    }

    func endAll() {
#if canImport(ActivityKit)
        if #available(iOS 16.1, *) {
            Task {
                for act in Activity<SamRadioActivityAttributes>.activities {
                    await act.end(nil, dismissalPolicy: .immediate)
                }
            }
        }
#endif
    }

    private func cacheAvatarToAppGroup(_ dataUri: String?) -> String? {
        guard let uri = dataUri, !uri.isEmpty,
              let container = FileManager.default.containerURL(forSecurityApplicationGroupIdentifier: appGroupId) else {
            return nil
        }
        let rawB64 = uri.components(separatedBy: ",").last ?? uri
        guard let data = Data(base64Encoded: rawB64) else { return nil }
        let fileURL = container.appendingPathComponent("active_speaker_avatar.jpg")
        try? data.write(to: fileURL, options: .atomic)
        return fileURL.path
    }
}
