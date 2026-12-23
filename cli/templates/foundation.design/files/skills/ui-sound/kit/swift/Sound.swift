// construct-placeholder: temporary content, replace before release
//  Sound.swift — /sound kit for iOS 15+ (SwiftUI or UIKit). No dependencies.
//
//  Setup
//  1. Drag the world's folder (e.g. `keys/`) into Xcode. Either choice works:
//     - "Create folder references": files land at sounds/<world>/ in the bundle if the
//       folder you drag is `sounds/` (blue folder), or
//     - "Create groups": files land at the bundle root.
//     Make sure "Add to targets" has the app target ticked.
//  2. Once at launch:  Sound.shared.configure(world: .keys)
//  3. Use it:          Sound.shared.play(.success)
//                      Button("Pay") { … }.sound(.tap)
//                      Toggle("Alerts", isOn: $on).sound(.toggle, trigger: on)
//
//  Behaviour
//  - AVAudioSession category .ambient: respects the silent switch and mixes with music.
//  - One preloaded AVAudioPlayer per take (prepareToPlay), so a play starts at once.
//  - Random take, never the same take twice in a row.
//  - Haptics from prepared UIFeedbackGenerators. The OS "System Haptics" switch is
//    respected by UIKit itself. We also skip haptics while Reduce Motion is on.
//  - Mute is saved in UserDefaults ("sound.muted").
//
//  iOS 17+: SwiftUI also has `.sensoryFeedback(_:trigger:)`, e.g.
//  `.sensoryFeedback(.impact(weight: .light), trigger: count)` or
//  `.sensoryFeedback(.success, trigger: paid)`. This kit uses UIKit generators so it
//  works from iOS 15 and from non-SwiftUI code. Do not use both for the same moment.

import AVFoundation
import SwiftUI
import UIKit

public enum SoundMoment: String, CaseIterable, Sendable {
    case tap, toggle, send, success, error, notify, open
}

public enum SoundWorld: String, CaseIterable, Sendable {
    case keys, bell, wood, marimba, ceramic

    /// Moments this world has a sound for. The others play their haptic only.
    public var moments: [SoundMoment] {
        switch self {
        case .keys, .bell, .ceramic: return SoundMoment.allCases
        case .wood, .marimba: return [.tap, .toggle, .send, .success, .error, .notify]
        }
    }
}

@MainActor
public final class Sound {
    public static let shared = Sound()

    public private(set) var world: SoundWorld = .keys
    /// Master volume, 0...1.
    public var volume: Float = 0.6 {
        didSet { players.values.forEach { $0.forEach { $0.volume = volume } } }
    }
    /// Haptics on or off (independent of mute).
    public var hapticsEnabled = true

    /// Sound mute, saved across launches.
    public var isMuted: Bool {
        get { UserDefaults.standard.bool(forKey: Self.muteKey) }
        set { UserDefaults.standard.set(newValue, forKey: Self.muteKey) }
    }

    private static let muteKey = "sound.muted"
    private var players: [SoundMoment: [AVAudioPlayer]] = [:]
    private var lastTake: [SoundMoment: Int] = [:]
    private var configured = false

    private let lightImpact = UIImpactFeedbackGenerator(style: .light)
    private let mediumImpact = UIImpactFeedbackGenerator(style: .medium)
    private let softImpact = UIImpactFeedbackGenerator(style: .soft)
    private let selection = UISelectionFeedbackGenerator()
    private let notification = UINotificationFeedbackGenerator()

    private init() {}

    /// Call once at launch. `subdirectory` is where the folder reference puts the files.
    public func configure(world: SoundWorld = .keys, subdirectory: String = "sounds", volume: Float = 0.6, takes: Int = 4) {
        self.world = world
        self.volume = volume
        players = [:]
        lastTake = [:]
        configured = true

        let session = AVAudioSession.sharedInstance()
        try? session.setCategory(.ambient, mode: .default, options: [.mixWithOthers])
        try? session.setActive(true)

        for moment in world.moments {
            var list: [AVAudioPlayer] = []
            for take in 1...max(1, takes) {
                let name = "\(moment.rawValue)-\(take)"
                guard let url = Self.url(name: name, world: world, subdirectory: subdirectory) else { continue }
                guard let player = try? AVAudioPlayer(contentsOf: url) else { continue }
                player.volume = volume
                player.prepareToPlay()
                list.append(player)
            }
            if list.isEmpty {
                print("[Sound] No files for \(world.rawValue)/\(moment.rawValue). Is the folder added to the app target?")
            }
            players[moment] = list
        }
        prepareHaptics()
    }

    /// Plays the moment's sound (unless muted) and its haptic.
    public func play(_ moment: SoundMoment) {
        if !configured { configure() }
        haptic(moment)
        guard !isMuted, let list = players[moment], !list.isEmpty else { return }

        var choices = Array(list.indices)
        if list.count > 1, let previous = lastTake[moment] {
            choices.removeAll { $0 == previous }
        }
        guard let take = choices.randomElement() else { return }
        lastTake[moment] = take

        let player = list[take]
        player.currentTime = 0
        player.play()
    }

    /// The haptic alone. Same table on every platform.
    public func haptic(_ moment: SoundMoment) {
        guard hapticsEnabled, !UIAccessibility.isReduceMotionEnabled else { return }
        switch moment {
        case .tap:
            lightImpact.impactOccurred()
        case .toggle:
            selection.selectionChanged()
        case .send:
            mediumImpact.impactOccurred()
        case .success:
            notification.notificationOccurred(.success)
        case .error:
            notification.notificationOccurred(.error)
        case .notify:
            lightImpact.impactOccurred()
            DispatchQueue.main.asyncAfter(deadline: .now() + 0.08) { [weak self] in
                self?.lightImpact.impactOccurred()
            }
        case .open:
            softImpact.impactOccurred()
        }
        prepareHaptics()
    }

    private func prepareHaptics() {
        lightImpact.prepare()
        mediumImpact.prepare()
        softImpact.prepare()
        selection.prepare()
        notification.prepare()
    }

    private static func url(name: String, world: SoundWorld, subdirectory: String) -> URL? {
        let bundle = Bundle.main
        let candidates: [String?] = ["\(subdirectory)/\(world.rawValue)", world.rawValue, nil]
        for ext in ["wav", "m4a"] {
            for dir in candidates {
                if let url = bundle.url(forResource: name, withExtension: ext, subdirectory: dir) {
                    return url
                }
            }
        }
        return nil
    }
}

// MARK: - SwiftUI helpers

public struct SoundTapModifier: ViewModifier {
    let moment: SoundMoment

    public func body(content: Content) -> some View {
        // Simultaneous, so the Button's own action still runs.
        content.simultaneousGesture(TapGesture().onEnded { Sound.shared.play(moment) })
    }
}

public struct SoundChangeModifier<Value: Equatable>: ViewModifier {
    let moment: SoundMoment
    let trigger: Value

    public func body(content: Content) -> some View {
        content.onChange(of: trigger) { _ in Sound.shared.play(moment) }
    }
}

public extension View {
    /// Plays on tap. For buttons whose feedback is the press itself.
    func sound(_ moment: SoundMoment) -> some View {
        modifier(SoundTapModifier(moment: moment))
    }

    /// Plays when `trigger` changes: Toggle values, a sheet's isPresented,
    /// a payment state that turns `.paid`.
    func sound<Value: Equatable>(_ moment: SoundMoment, trigger: Value) -> some View {
        modifier(SoundChangeModifier(moment: moment, trigger: trigger))
    }
}

/// A ButtonStyle that plays on press-down. Use it as the app's shared button style:
/// `.buttonStyle(SoundButtonStyle())`, or wrap your own style's body.
public struct SoundButtonStyle: ButtonStyle {
    let moment: SoundMoment

    public init(_ moment: SoundMoment = .tap) {
        self.moment = moment
    }

    public func makeBody(configuration: Configuration) -> some View {
        SoundButtonBody(configuration: configuration, moment: moment)
    }

    private struct SoundButtonBody: View {
        let configuration: ButtonStyleConfiguration
        let moment: SoundMoment

        var body: some View {
            configuration.label
                .opacity(configuration.isPressed ? 0.7 : 1)
                .onChange(of: configuration.isPressed) { pressed in
                    if pressed { Sound.shared.play(moment) }
                }
        }
    }
}
