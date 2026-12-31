// SPDX-License-Identifier: AGPL-3.0-or-later
import LiftTrackerCore
import SwiftUI

/// The whole workout, only to look at: opened on the exercise to do, scrolled with the crown and the finger.
struct ExerciseList: View {
    let state: WorkoutScreenState
    let rows: [ListRow]
    let metrics: Metrics

    var body: some View {
        ScrollViewReader { list in
            ScrollView {
                VStack(alignment: .leading, spacing: 2) {
                    Text(Strings.count("finish_sets_done", state.doneSets, state.totalSets))
                        .font(Metrics.text(metrics.label))
                        .foregroundStyle(Palette.muted)
                        .lineLimit(1)
                        .minimumScaleFactor(0.7)
                        .frame(maxWidth: .infinity)
                    ForEach(rows) { row in
                        ExerciseRow(row: row, metrics: metrics).id(row.id)
                    }
                }
                .padding(.horizontal, metrics.side - 3)
                // So that the last row too is clear of the rounded corners.
                .padding(.bottom, metrics.cornerRadius * 0.8)
            }
            .onAppear {
                if let current = rows.first(where: \.current) { list.scrollTo(current.id, anchor: .center) }
            }
        }
        // Under the clock, which stays: nothing runs into it.
        .clipped()
        .overlay(alignment: .top) {
            LinearGradient(colors: [.black, .black.opacity(0)], startPoint: .top, endPoint: .bottom)
                .frame(height: 10)
                // The ring of the rest at the edge goes on whole.
                .padding(.horizontal, 5)
                .allowsHitTesting(false)
        }
        .padding(.top, metrics.topBand)
    }
}

/// Plain text without a ground: nothing here can be pressed.
private struct ExerciseRow: View {
    let row: ListRow
    let metrics: Metrics

    private var gap: CGFloat { 6 }

    var body: some View {
        VStack(alignment: .leading, spacing: 1) {
            if let heading = row.heading {
                Text(heading)
                    .font(Metrics.text(metrics.label))
                    .foregroundStyle(Palette.muted)
                    .lineLimit(1)
                    .padding(.leading, 6 + metrics.rowIcon + gap)
                    .padding(.top, 2)
            }
            content
                .padding(.horizontal, 6)
                .padding(.vertical, 4)
                .frame(maxWidth: .infinity, alignment: .leading)
                .overlay {
                    if row.current {
                        RoundedRectangle(cornerRadius: 13).strokeBorder(Palette.muted, lineWidth: 1.5)
                    }
                }
                .accessibilityElement(children: .combine)
        }
    }

    /// No line of the detail breaks: beside the icon if every one fits there, else all under it, where the count goes on a
    /// line of its own before the text gets smaller.
    private var content: some View {
        let text = detail
        let apart = WatchList.apart(text)
        return ViewThatFits(in: .horizontal) {
            HStack(alignment: .top, spacing: gap) {
                icon
                VStack(alignment: .leading, spacing: 0) {
                    name
                    line(text, metrics.label)
                }
            }
            under(text, metrics.label)
            under(apart, metrics.label)
            under(apart, metrics.label - 1)
            under(apart, metrics.label - 2)
        }
    }

    private func under(_ text: String, _ size: CGFloat) -> some View {
        VStack(alignment: .leading, spacing: 1) {
            HStack(alignment: .top, spacing: gap) {
                icon
                name
            }
            line(text, size)
        }
    }

    private func line(_ text: String, _ size: CGFloat) -> some View {
        Text(text)
            .font(Metrics.text(size))
            .foregroundStyle(row.state == .begun ? Palette.text : Palette.muted)
            .fixedSize(horizontal: false, vertical: true)
    }

    private var name: some View {
        let place = Text(verbatim: row.place.map { $0 + WatchList.joined } ?? "").foregroundStyle(Palette.muted)
        return (place + Text(row.name))
            .font(Metrics.title(metrics.name - 2))
            .lineLimit(2)
            .fixedSize(horizontal: false, vertical: true)
            // It may take two lines, so its length does not decide where the detail goes.
            .frame(minWidth: 0, idealWidth: 0, maxWidth: .infinity, alignment: .leading)
    }

    /// The icon, or its empty place, with the tick of a done exercise on a black disc at its corner.
    private var icon: some View {
        let file = ExerciseIcons.file(row.icon)
        return ZStack(alignment: file == nil ? .center : .bottomTrailing) {
            if let file { ExerciseIcon(file: file, size: metrics.rowIcon) }
            if row.state == .done {
                Image(systemName: "checkmark")
                    .font(.system(size: 10, weight: .heavy))
                    .foregroundStyle(Palette.ok)
                    .frame(width: 16, height: 16)
                    .background(Color.black, in: Circle())
                    .offset(x: file == nil ? 0 : 3, y: file == nil ? 0 : 3)
                    .accessibilityLabel(Strings.text("list_done"))
            }
        }
        .frame(width: metrics.rowIcon, height: metrics.rowIcon)
        .padding(.top, 1)
    }

    private var detail: String {
        let runs = WatchList.text(row.runs)
        let sets = Strings.count("complete_sets", row.setsTotal, 0)
        // With more than one load, the count stands on a line of its own as each load does.
        let several = row.runs.count > 1
        switch row.state {
        case .done:
            return runs.isEmpty ? sets : runs
        case .begun:
            let begun = Strings.count("list_begun", row.setsDone, row.setsTotal)
            return runs.isEmpty ? begun : begun + (several ? ":\n" : ": ") + runs
        case .toDo:
            return runs.isEmpty ? sets : sets + (several ? ":\n" : "\(WatchList.joined)· ") + runs
        }
    }
}

private struct OpenExercisesKey: EnvironmentKey {
    static let defaultValue: (@MainActor () -> Void)? = nil
}

extension EnvironmentValues {
    /// Opens the list; nil where there is none.
    var openExercises: (@MainActor () -> Void)? {
        get { self[OpenExercisesKey.self] }
        set { self[OpenExercisesKey.self] = newValue }
    }
}

extension View {
    /// For VoiceOver, which cannot swipe: an action of its own on what the screen says.
    func offersExercises() -> some View { modifier(OffersExercises()) }
}

private struct OffersExercises: ViewModifier {
    @Environment(\.openExercises) private var open

    func body(content: Content) -> some View {
        content.accessibilityActions {
            if let open { Button(Strings.text("list_open")) { open() } }
        }
    }
}
