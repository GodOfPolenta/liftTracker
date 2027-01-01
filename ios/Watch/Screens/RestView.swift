// SPDX-License-Identifier: AGPL-3.0-or-later
import LiftTrackerCore
import SwiftUI

/// The middle of the screen: during a rest the time left and what is to be done, then the numbers to change,
/// the one fading into the other.
struct RestOrNumbers<Numbers: View>: View {
    let set: SetToDo
    let metrics: Metrics
    let resting: Bool
    /// The set whose numbers were asked for during its rest.
    @Binding var asked: String?
    @ViewBuilder let numbers: Numbers

    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @Environment(\.accessibilityVoiceOverEnabled) private var voiceOver
    /// Grows with every touch.
    @State private var touches = 0

    var body: some View {
        ZStack {
            if resting {
                RestView(set: set, metrics: metrics) { asked = set.setId }
                    .transition(.asymmetric(insertion: .identity, removal: leaves))
            } else {
                numbers
                    .transition(.asymmetric(insertion: comes, removal: .identity))
            }
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity)
        // The rest comes at once, and goes little by little.
        .animation(resting || reduceMotion ? nil : .linear(duration: seconds(restFadeMs)), value: resting)
        .simultaneousGesture(DragGesture(minimumDistance: 0).onChanged { _ in touches &+= 1 },
                             including: waits ? .all : .subviews)
        .onChange(of: set.shownLoad) { _, _ in touches &+= 1 }
        .onChange(of: set.shownReps) { _, _ in touches &+= 1 }
        .task(id: Untouched(waits: waits, touches: touches)) {
            guard waits else { return }
            try? await Task.sleep(for: .milliseconds(numbersStayMs))
            if !Task.isCancelled { asked = nil }
        }
    }

    /// The numbers are there for a moment only. VoiceOver takes its time: they stay.
    private var waits: Bool { asked == set.setId && set.rest?.leftS ?? 0 > 0 && !voiceOver }

    private var leaves: AnyTransition {
        reduceMotion ? .identity
            : .opacity.combined(with: .scale(scale: 0.85)).animation(.linear(duration: seconds(restOutMs)))
    }

    private var comes: AnyTransition {
        reduceMotion ? .identity
            : .opacity.animation(.linear(duration: seconds(restFadeMs - restOutMs)).delay(seconds(restOutMs)))
    }

    private func seconds(_ ms: Int64) -> Double { Double(ms) / 1000 }

    private struct Untouched: Equatable {
        let waits: Bool
        let touches: Int
    }
}

/// The time left, and under it the values to do. One tap target; the crown does the same.
private struct RestView: View {
    let set: SetToDo
    let metrics: Metrics
    let onOpen: @MainActor () -> Void

    @FocusState private var hearsCrown: Bool
    @State private var crown = 0.0

    var body: some View {
        GeometryReader { room in
            RestMiddle(set: set, metrics: metrics, height: room.size.height)
                .frame(width: room.size.width, height: room.size.height)
        }
        .padding(.horizontal, metrics.side)
        .contentShape(Rectangle())
        .focusable(true)
        .focused($hearsCrown)
        .digitalCrownRotation($crown, from: -100, through: 100, by: 1, sensitivity: .low, isContinuous: false,
                              isHapticFeedbackEnabled: false)
        .digitalCrownAccessory(.hidden)
        .focusEffectDisabled()
        .task {
            // The turn of the crown that sent the icon away does not bring the numbers too.
            try? await Task.sleep(for: .milliseconds(pictureOutMs))
            if !Task.isCancelled { hearsCrown = true }
        }
        .onChange(of: crown) { _, turned in if abs(turned) >= 1 { onOpen() } }
        .onTapGesture { SwipeGuard.tap(onOpen) }
        .accessibilityElement(children: .combine)
        .accessibilityAddTraits(.isButton)
        .accessibilityHint(Strings.text("rest_change"))
        .accessibilityAction { onOpen() }
        .offersExercises()
    }
}

/// The time left and the values to do, as large as the height allows.
private struct RestMiddle: View {
    let set: SetToDo
    let metrics: Metrics
    let height: CGFloat

    var body: some View {
        // The line of the font is taller than the digits, and is not given more than they need.
        let heights = metrics.restDigits.map { $0 * 0.85 }
        let chosen = restTimeSize(room: height - metrics.valueSizes[0] * 1.2, heights: heights.map { Double($0) })
        let time = heights[chosen]
        // What stands above and below is never touched: with little room the values are written smaller.
        let fitting = metrics.valueSizes.filter { time + $0 * 1.2 <= height }
        let sizes = fitting.isEmpty ? Array(metrics.valueSizes.suffix(1)) : fitting
        return VStack(spacing: min(max(height - time - sizes[0] * 1.2, 0), 4)) {
            // While it goes, the last second shown stays.
            Text(Strings.clock(max(set.rest?.leftS ?? 1, 1)))
                .font(Metrics.title(metrics.restDigits[chosen]))
                .lineLimit(1)
                .fixedSize()
                .frame(height: time)
            ViewThatFits(in: .horizontal) {
                ForEach(sizes, id: \.self) { size in
                    set.restValues(size: size)?.lineLimit(1)
                }
                // Where even the smaller numbers do not fit, two lines rather than a cut.
                set.restValues(size: sizes[sizes.count - 1])?.lineLimit(2).multilineTextAlignment(.center)
            }
        }
    }
}

/// The rest with the wrist down: what stands there with the wrist up, in the same places, in grey and without button.
struct DimmedRest: View {
    let set: SetToDo
    let metrics: Metrics

    var body: some View {
        VStack(spacing: 3) {
            VStack(spacing: 0) {
                Color.clear.frame(height: metrics.topBand)
                SetHeader(set: set, metrics: metrics, hint: .none, resting: true, moves: false)
            }
            VStack(spacing: 3) {
                GeometryReader { room in
                    RestMiddle(set: set, metrics: metrics, height: room.size.height)
                        .frame(width: room.size.width, height: room.size.height)
                }
                .padding(.horizontal, metrics.side)
                // These two only hold their places.
                if let next = set.next { ThenLine(next: next, metrics: metrics).hidden() }
            }
            ConfirmButton(undo: .none, metrics: metrics, onConfirm: {}, onUndo: {}).hidden()
        }
        .foregroundStyle(Palette.text)
        .opacity(0.66)
        .allowsHitTesting(false)
    }
}

/// "Then A2 Pull-up", just above the button: the name gives way, never the place.
struct ThenLine: View {
    let next: NextExercise
    let metrics: Metrics

    var body: some View {
        HStack(spacing: 3) {
            Text([Strings.text("workout_then"), next.place].compactMap { $0 }.joined(separator: " "))
                .foregroundStyle(Palette.muted)
                .fixedSize()
            // Not a second title.
            Text(next.name)
                .truncationMode(.tail)
        }
        .font(.custom("Barlow-Regular", fixedSize: metrics.label + 1))
        .lineLimit(1)
        .padding(.horizontal, metrics.side + 4)
        .accessibilityElement(children: .combine)
    }
}

extension SetToDo {
    /// "22 kg × 10 reps", the numbers larger than their units; nil for an exercise with neither.
    func valuesText(size: CGFloat, units: Bool = true) -> Text? {
        func number(_ text: String) -> Text { Text(verbatim: text).font(Metrics.title(size)) }
        func word(_ text: String?) -> Text {
            guard units, let text, !text.isEmpty else { return Text(verbatim: "") }
            return Text(verbatim: WatchList.joined + text).font(Metrics.text(size * 0.68))
        }
        let load = weighted ? number(Strings.load(shownLoad)) + word(WatchList.unit(loadLabel)) : nil
        if noReps { return load }
        let label = shownReps == 1 ? WatchList.singular(repsLabel) : repsLabel
        let reps = number(Strings.reps(shownReps)) + word(label)
        return load.map { $0 + number(" × ") + reps } ?? reps
    }

    /// The same, or "Goal 1:00" of a timed set, after its load if it has one.
    fileprivate func restValues(size: CGFloat) -> Text? {
        guard timed else { return valuesText(size: size) }
        let goal = Strings.clock(Int64(goalS ?? 0))
        guard weighted else { return Text(Strings.format("workout_goal", goal)).font(Metrics.title(size)) }
        let load = Text(verbatim: Strings.load(shownLoad)) + Text(verbatim: WatchList.joined + (WatchList.unit(loadLabel) ?? ""))
        return (load + Text(verbatim: " · " + Strings.format("workout_rest_goal", goal))).font(Metrics.title(size))
    }
}
