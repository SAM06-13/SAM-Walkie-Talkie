import ActivityKit
import AppIntents
import SwiftUI
import UIKit
import WidgetKit

@available(iOS 17.0, *)
public struct SamLockScreenReplyIntent: AudioPlaybackIntent {
    public static var title: LocalizedStringResource = "Responder PTT Sam Walkie Talkie"
    public static var isDiscoverable: Bool = false

    @Parameter(title: "Toggle Transmit")
    public var shouldTransmit: Bool

    public init() {
        self.shouldTransmit = true
    }

    public init(shouldTransmit: Bool) {
        self.shouldTransmit = shouldTransmit
    }

    public func perform() async throws -> some IntentResult {
        NotificationCenter.default.post(
            name: Notification.Name(shouldTransmit ? "SamWidgetPttStart" : "SamWidgetPttStop"),
            object: nil
        )
        return .result()
    }
}

@available(iOS 16.2, *)
@main
struct SamLockScreenLiveActivity: Widget {
    var body: some WidgetConfiguration {
        ActivityConfiguration(for: SamRadioActivityAttributes.self) { context in
            HStack(spacing: 12) {
                SpeakerAvatarView(path: context.state.avatarFilePath, callsign: context.state.speakerCallsign)

                VStack(alignment: .leading, spacing: 6) {
                    HStack {
                        Text(context.state.isReceiving ? "RX EN VIVO" : context.state.isTransmitting ? "TX ACTIVO" : "STANDBY")
                            .font(.system(.caption2, design: .monospaced).bold())
                            .foregroundColor(context.state.isTransmitting ? .red : Color(red: 1.0, green: 0.69, blue: 0.0))
                        Spacer()
                        Text("\(context.state.coverageCode) · \(context.state.channelCode)")
                            .font(.system(.caption2, design: .monospaced))
                            .foregroundColor(Color(red: 0.55, green: 0.72, blue: 0.19))
                    }

                    Text(context.state.speakerCallsign)
                        .font(.system(.headline, design: .monospaced).bold())
                        .foregroundColor(.white)

                    HStack(alignment: .bottom, spacing: 3) {
                        ForEach(Array(context.state.waveformBins.enumerated()), id: \.offset) { _, val in
                            RoundedRectangle(cornerRadius: 1.5)
                                .fill(context.state.isTransmitting ? Color.red : Color(red: 1.0, green: 0.69, blue: 0.0))
                                .frame(width: 6, height: max(4, CGFloat(val) * 24))
                        }
                    }
                    .frame(height: 24)
                }

                if #available(iOS 17.0, *) {
                    Button(intent: SamLockScreenReplyIntent(shouldTransmit: !context.state.isTransmitting)) {
                        VStack(spacing: 2) {
                            Image(systemName: context.state.isTransmitting ? "stop.circle.fill" : "mic.circle.fill")
                                .font(.title2)
                            Text(context.state.isTransmitting ? "SOLTAR" : "HABLAR")
                                .font(.system(size: 9, weight: .black, design: .monospaced))
                        }
                        .padding(8)
                        .background(context.state.isTransmitting ? Color.red : Color(red: 0.42, green: 0.56, blue: 0.14))
                        .foregroundColor(.black)
                        .clipShape(RoundedRectangle(cornerRadius: 8))
                    }
                    .buttonStyle(.plain)
                }
            }
            .padding(14)
            .activityBackgroundTint(Color(red: 0.05, green: 0.06, blue: 0.05))
        } dynamicIsland: { context in
            DynamicIsland {
                DynamicIslandExpandedRegion(.leading) {
                    Text(context.state.speakerCallsign)
                        .font(.system(.caption, design: .monospaced).bold())
                        .foregroundColor(.white)
                }
                DynamicIslandExpandedRegion(.trailing) {
                    Text(context.state.channelCode)
                        .font(.system(.caption2, design: .monospaced))
                        .foregroundColor(Color(red: 1.0, green: 0.69, blue: 0.0))
                }
                DynamicIslandExpandedRegion(.bottom) {
                    HStack(spacing: 3) {
                        ForEach(Array(context.state.waveformBins.enumerated()), id: \.offset) { _, val in
                            RoundedRectangle(cornerRadius: 1)
                                .fill(Color(red: 1.0, green: 0.69, blue: 0.0))
                                .frame(width: 8, height: max(4, CGFloat(val) * 20))
                        }
                    }
                }
            } compactLeading: {
                Image(systemName: "waveform")
                    .foregroundColor(Color(red: 1.0, green: 0.69, blue: 0.0))
            } compactTrailing: {
                Text(context.state.speakerCallsign.prefix(5))
                    .font(.system(.caption2, design: .monospaced))
            } minimal: {
                Image(systemName: "mic.fill")
            }
        }
    }
}

struct SpeakerAvatarView: View {
    let path: String?
    let callsign: String

    var body: some View {
        if let path, let uiImg = UIImage(contentsOfFile: path) {
            Image(uiImage: uiImg)
                .resizable()
                .scaledToFill()
                .frame(width: 48, height: 48)
                .clipShape(RoundedRectangle(cornerRadius: 8))
        } else {
            ZStack {
                RoundedRectangle(cornerRadius: 8)
                    .fill(Color(red: 0.22, green: 0.28, blue: 0.1))
                Text(String(callsign.prefix(2)))
                    .font(.system(.headline, design: .monospaced).bold())
                    .foregroundColor(Color(red: 0.55, green: 0.72, blue: 0.19))
            }
            .frame(width: 48, height: 48)
        }
    }
}
