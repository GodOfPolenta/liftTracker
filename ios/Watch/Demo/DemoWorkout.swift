// SPDX-License-Identifier: AGPL-3.0-or-later
#if DEBUG
import Foundation
import LiftTrackerCore

/// The made up state behind each demo screen.
enum DemoWorkout {
    static func state(_ name: String, nowMs: Int64) -> WorkoutState {
        if name == "none" { return WorkoutState(connected: true) }
        if ["home", "home-long", "home-one", "list", "picked", "saved", "dimmed-home"].contains(name) {
            var state = WorkoutState()
            state.routines = routines(name)
            if name == "saved" {
                state.ended = EndedHere(workoutId: "demo", seq: 9, deleted: false, waitUntilElapsedMs: 0)
            }
            return state
        }
        if name.contains("superset-") || ["rest-superset", "picture-superset", "dimmed-superset", "exercises", "exercises-done"].contains(name) {
            return whole(name, nowMs: nowMs)
        }
        var exercise = weighted("Panca piana con manubri")
        var set = SnapshotSet(id: "b", ex: 0, label: "2/4", type: "normal", target: "8–10", load: 22.5, reps: 10,
                              restS: 120, done: false)
        var restEndMs: Int64?
        var confirmation: SetConfirmation?
        var allDone = false
        switch name {
        case "rest", "dimmed":
            restEndMs = nowMs + 83_000
        case "rest-long":
            exercise = weighted("Alzate laterali ai cavi incrociate su panca inclinata", group: "Circuito B12", icon: "cable-lateral-raise")
            exercise.repsLabel = "rip. per lato"
            set.load = 102.75
            restEndMs = nowMs + 683_000
        case "picture":
            set.label = "1/4"
        case "rest-over":
            restEndMs = nowMs - 2_000
        case "superset":
            exercise = weighted("Curl con bilanciere", group: "Superserie 1/2")
        case "warmup":
            set.label = "Riscaldamento"
            set.type = "warmup"
            set.target = nil
            set.load = 10
        case "bodyweight":
            exercise = SnapshotExercise(name: "Piegamenti sulle braccia", weighted: false, loadLabel: "",
                                        repsLabel: "rip.", loads: nil)
            set.load = nil
            set.target = "12–15"
            set.reps = nil
        case "long":
            exercise = weighted("Alzate laterali ai cavi incrociate su panca inclinata")
            set.load = 102.75
        case "undo":
            restEndMs = nowMs + 119_000
            // Tapped a moment ago, past the guard against a second tap.
            confirmation = SetConfirmation(workoutId: "demo", setId: "a", atElapsedMs: 98_000)
        case "complete", "all-done":
            allDone = true
        case "held-side", "held-goal", "held-lead", "held-running", "held-load", "dimmed-held", "rest-held", "rest-load",
             "picture-held":
            exercise = SnapshotExercise(name: name.hasSuffix("load") ? "Plank zavorrato" : "Plank",
                                        weighted: name.hasSuffix("load"), loadLabel: "kg", repsLabel: "",
                                        loads: nil, noReps: true, timed: true, icon: "front-plank")
            set.target = nil
            set.reps = nil
            set.load = name.hasSuffix("load") ? 10 : nil
            set.goalS = 60
            if name.hasPrefix("rest") || name == "picture-held" { restEndMs = nowMs + 41_000 }
            if name == "held-side" {
                exercise.name = "Plank laterale"
                set.label = "2/3 sinistro"
            }
            if name == "held-lead" { set.startedMs = nowMs + 3_000 }
            if name == "held-running" || name == "dimmed-held" { set.startedMs = nowMs - 34_000 }
        case _ where name.contains("cardio"):
            exercise = SnapshotExercise(name: name.contains("far") ? "Corsa" : "Camminata in pendenza", weighted: false,
                                        loadLabel: "", repsLabel: "", loads: nil, noReps: true, cardio: true)
            set = SnapshotSet(id: "b", ex: 0, label: "1/1", type: "normal", target: nil, load: nil, reps: nil, restS: 60,
                              done: false, goalS: 1_800, startedMs: nowMs - 760_000)
            switch name {
            case "cardio-idle": set.startedMs = nil
            case "cardio-goal": set.startedMs = nowMs - 1_820_000
            case "cardio-free": set.goalS = nil
            case "cardio-far", "cardio-far-set":
                set.goalS = nil
                set.goalM = 3_000
                set.distanceM = 1_950
                set.recording = true
                if name == "cardio-far-set" { set.label = "2/6" }
            case "cardio-rest":
                set.label = "2/6"
                set.startedMs = nil
                restEndMs = nowMs + 50_000
            default: break
            }
        default:
            break
        }
        var first = set
        first.id = "a"
        first.label = "1/4"
        first.done = true
        first.goalS = nil
        first.startedMs = nil
        set.done = allDone
        if name == "delete" || name.hasPrefix("picture") { first.done = false }
        var workout = SnapshotWorkout(id: "demo", name: "Spinta", restEndMs: restEndMs, loads: [],
                                      exercises: [exercise], sets: [first, set])
        if ["finish", "delete", "hint", "all-done"].contains(name) {
            workout.canEnd = true
            workout.startedMs = nowMs - 47 * 60_000
        }
        let view = WatchView(workout: workout, current: allDone ? nil : 1, restEndMs: restEndMs, restS: 120,
                             lastDone: "a")
        // Nothing read for a while.
        let heart = name == "cardio-no-heart" ? nil : HeartReading(bpm: name.contains("cardio") ? 138 : 128, atElapsedMs: 99_000)
        var state = WorkoutState(view: view, connected: name != "warmup", confirmation: confirmation,
                                 heart: heart, measuringSinceElapsedMs: heart == nil ? 0 : nil)
        if name == "hint" { state.hintAtElapsedMs = 99_000 }
        return state
    }

    /// Routines as the page prepares them; the first is today's.
    private static func routines(_ demo: String) -> WatchRoutines? {
        var names = ["Spinta A", "Gambe", "Tirata B", "Parte alta con sovraccarico progressivo"]
        if demo == "home-long" { names[0] = "Parte alta con sovraccarico progressivo e lavoro per le spalle" }
        if demo == "home-one" { names = ["Tutto il corpo"] }
        let list = names.enumerated().map { index, name in
            #"{"about":"6 esercizi, circa 55 min","workout":{"id":"\#(["a", "b", "c", "d"][index])","name":"\#(name)","loads":[],"#
                + #""exercises":[{"name":"Panca","weighted":true,"load_label":"kg","reps_label":"rip","loads":null}],"#
                + #""sets":[{"id":"s\#(index)","ex":0,"label":"1/1","type":"normal","load":20,"reps":8,"rest_s":90,"done":false}]}}"#
        }
        let lines = demo == "home-one" ? #"[0,"Ultima volta: lunedì"]"#
            : #"[0,"In programma oggi"],[1,"Era in programma lunedì"],[2,"Ultima volta: 23 dicembre"]"#
        return WatchRoutines.parse(#"{"schema":"lifttracker.watch-routines/1","made_ms":1,"#
            + #""routines":[\#(list.joined(separator: ","))],"days":{"2026-12-30":[\#(lines)]}}"#)
    }

    /// A workout with a superset, half done.
    private static func whole(_ demo: String, nowMs: Int64) -> WorkoutState {
        let done = demo == "exercises-done"
        let exercises = [
            SnapshotExercise(name: "Squat con bilanciere", weighted: true, loadLabel: "kg", repsLabel: "rip.", loads: nil, icon: "back-squat"),
            weighted("Panca piana con manubri", group: "Superserie A1"),
            SnapshotExercise(name: "Trazioni alla sbarra", weighted: false, loadLabel: "", repsLabel: "rip.", loads: nil,
                             group: "Superserie A2", icon: "pull-up"),
            weighted("Alzate laterali ai cavi incrociate su panca inclinata"),
            SnapshotExercise(name: "Plank", weighted: false, loadLabel: "", repsLabel: "", loads: nil, noReps: true, timed: true,
                             icon: "front-plank"),
        ]
        func set(_ id: String, _ ex: Int, _ load: Double?, _ reps: Int?, _ target: String?, made: Bool, goalS: Int? = nil) -> SnapshotSet {
            SnapshotSet(id: id, ex: ex, label: "2/3", type: "normal", target: target, load: load, reps: reps, restS: 90,
                        done: made || done, goalS: goalS)
        }
        let sets = [
            set("a", 0, 80, 8, nil, made: true), set("b", 0, 80, 8, nil, made: true), set("c", 0, 82.5, 6, nil, made: true),
            set("d", 1, 22, 10, "8–10", made: !isNew), set("e", 2, nil, 8, nil, made: !isNew),
            set("f", 1, 22, 10, "8–10", made: false), set("g", 2, nil, 8, nil, made: false),
            set("h", 1, 22, 10, "8–10", made: false), set("i", 2, nil, 8, nil, made: false),
            set("j", 3, 8, 12, "12–15", made: false), set("k", 3, 8, 12, "12–15", made: false),
            set("l", 4, nil, nil, nil, made: false, goalS: 60), set("m", 4, nil, nil, nil, made: false, goalS: 60),
        ]
        let isNew = demo == "picture-superset"
        let resting = isNew || demo == "rest-superset" || demo == "exercises" || demo == "dimmed-superset"
        let restEndMs = resting ? nowMs + 57_000 : nil
        var workout = SnapshotWorkout(id: "demo", name: "Spinta", restEndMs: restEndMs, loads: [], exercises: exercises, sets: sets)
        workout.canEnd = true
        workout.startedMs = nowMs - 27 * 60_000
        let view = WatchView(workout: workout, current: done ? nil : (isNew ? 3 : 5), restEndMs: restEndMs, restS: 90, lastDone: "e")
        var state = WorkoutState(view: view, connected: true, heart: HeartReading(bpm: 128, atElapsedMs: 99_000))
        if demo == "superset-hint" {
            state.hintAtElapsedMs = 99_000
            state.hintOfList = true
        }
        return state
    }

    private static func weighted(_ name: String, group: String? = nil, icon: String? = "dumbbell-bench-press") -> SnapshotExercise {
        SnapshotExercise(name: name, weighted: true, loadLabel: "kg per mano", repsLabel: "rip.", loads: nil,
                         group: group, icon: icon)
    }
}
#endif
