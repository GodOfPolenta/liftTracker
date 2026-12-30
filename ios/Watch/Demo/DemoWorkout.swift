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
        var exercise = weighted("Panca piana con manubri")
        var set = SnapshotSet(id: "b", ex: 0, label: "2/4", type: "normal", target: "8–10", load: 22.5, reps: 10,
                              restS: 120, done: false)
        var restEndMs: Int64?
        var confirmation: SetConfirmation?
        var allDone = false
        switch name {
        case "rest", "dimmed":
            restEndMs = nowMs + 83_000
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
                                        repsLabel: "ripetizioni", loads: nil)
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
        case "held-side", "held-goal", "held-lead", "held-running", "held-load", "dimmed-held":
            exercise = SnapshotExercise(name: name == "held-load" ? "Plank zavorrato" : "Plank",
                                        weighted: name == "held-load", loadLabel: "kg", repsLabel: "",
                                        loads: nil, noReps: true, timed: true)
            set.target = nil
            set.reps = nil
            set.load = name == "held-load" ? 10 : nil
            set.goalS = 60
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
        if name == "delete" { first.done = false }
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

    private static func weighted(_ name: String, group: String? = nil) -> SnapshotExercise {
        SnapshotExercise(name: name, weighted: true, loadLabel: "kg per mano", repsLabel: "ripetizioni", loads: nil,
                         group: group)
    }
}
#endif
