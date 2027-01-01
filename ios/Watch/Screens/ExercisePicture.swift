// SPDX-License-Identifier: AGPL-3.0-or-later
import LiftTrackerCore
import SwiftUI

/// The icon of a new exercise, for the screens of a set.
struct ShownPicture: Sendable {
    /// Nil when it is not its moment.
    var file: URL?
    var gone: @MainActor @Sendable () -> Void = {}
}

private struct ShownPictureKey: EnvironmentKey {
    static let defaultValue = ShownPicture()
}

extension EnvironmentValues {
    var shownPicture: ShownPicture {
        get { self[ShownPictureKey.self] }
        set { self[ShownPictureKey.self] = newValue }
    }
}

extension View {
    /// Decides whether the icon of a new exercise is up, for the screens inside. Kept above them, so that the wrist down or
    /// the list never replays one, and none is shown late. `hidden` while the set is not on show.
    func introduces(_ set: SetToDo?, hidden: Bool) -> some View {
        modifier(Introduction(set: set, hidden: hidden))
    }

    /// The middle of a set, which gives its place to the icon while that is up.
    func givesWayToPicture() -> some View { modifier(GivesWay()) }
}

private struct Introduction: ViewModifier {
    let set: SetToDo?
    let hidden: Bool

    @Environment(\.accessibilityVoiceOverEnabled) private var voiceOver
    /// The set whose icon has had its turn.
    @State private var past: String?
    /// The set for which it has been decided.
    @State private var due: String?

    func body(content: Content) -> some View {
        content
            .environment(\.shownPicture, ShownPicture(file: file, gone: { end() }))
            .task(id: self.set?.setId) {
                guard let set else { return }
                if past != set.setId && picturePast(set, unseen: unseen) { past = set.setId }
                due = set.setId
                #if DEBUG
                if Demo.requested?.hasPrefix("picture") == true { return }
                #endif
                try? await Task.sleep(for: .milliseconds(pictureMs - pictureOutMs))
                if !Task.isCancelled { past = set.setId }
            }
            // The one that was up gives way for good: to another set, a running time, the wrist down or the list.
            .onChange(of: file == nil ? nil : self.set?.setId) { was, _ in if let was { past = was } }
    }

    private var unseen: Bool { hidden || voiceOver }

    /// Decided at once, so that nothing else is drawn before the icon.
    private var file: URL? {
        guard let set, !unseen, showsPicture(set, pastSetId: past),
              due == set.setId || !picturePast(set, unseen: false) else { return nil }
        return ExerciseIcons.file(set.picture)
    }

    private func end() { past = self.set?.setId }
}

private struct GivesWay: ViewModifier {
    @Environment(\.shownPicture) private var picture
    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    func body(content: Content) -> some View {
        ZStack {
            if let file = picture.file {
                Picture(file: file, gone: picture.gone)
                    .id(file)
                    .transition(.asymmetric(insertion: .identity,
                                            removal: reduceMotion ? .identity : .opacity.combined(with: .scale(scale: 0.9))))
            } else {
                content
                    .transition(.asymmetric(insertion: reduceMotion ? .identity : .opacity, removal: .identity))
            }
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity)
        // It comes at once, and goes little by little.
        .animation(picture.file != nil || reduceMotion ? nil : .linear(duration: Double(pictureOutMs) / 1000),
                   value: picture.file)
    }
}

/// As large as its place allows. A tap or the crown sends it away, and does nothing else.
private struct Picture: View {
    private static let most: CGFloat = 96

    let file: URL
    let gone: @MainActor @Sendable () -> Void

    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @FocusState private var hearsCrown: Bool
    @State private var crown = 0.0
    @State private var arrived = false

    var body: some View {
        GeometryReader { room in
            ExerciseIcon(file: file, size: max(min(room.size.width, room.size.height - 4, Self.most), 1))
                .scaleEffect(arrived || reduceMotion ? 1 : 0.8)
                .opacity(arrived || reduceMotion ? 1 : 0)
                .frame(width: room.size.width, height: room.size.height)
        }
        .contentShape(Rectangle())
        .focusable(true)
        .focused($hearsCrown)
        .digitalCrownRotation($crown, from: -100, through: 100, by: 1, sensitivity: .low, isContinuous: false,
                              isHapticFeedbackEnabled: false)
        .digitalCrownAccessory(.hidden)
        .focusEffectDisabled()
        .onAppear {
            withAnimation(.easeOut(duration: Double(pictureInMs) / 1000)) { arrived = true }
            Task { @MainActor in hearsCrown = true }
        }
        .onChange(of: crown) { _, turned in if abs(turned) >= 1 { gone() } }
        .onTapGesture { SwipeGuard.tap(gone) }
    }
}
