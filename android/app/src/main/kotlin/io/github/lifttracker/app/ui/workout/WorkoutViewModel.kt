// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.app.ui.workout

import android.app.Application
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.viewModelScope
import io.github.lifttracker.app.LiftTrackerApplication
import io.github.lifttracker.app.R
import io.github.lifttracker.app.data.WorkoutExport
import io.github.lifttracker.app.db.ExerciseEntity
import io.github.lifttracker.app.db.WorkoutEntity
import io.github.lifttracker.app.db.WorkoutExerciseEntity
import io.github.lifttracker.app.db.WorkoutSetEntity
import io.github.lifttracker.app.db.WorkoutSummary
import io.github.lifttracker.app.sensor.SessionPhase
import io.github.lifttracker.app.sensor.SessionState
import io.github.lifttracker.app.sync.UploadWorker
import io.github.lifttracker.core.sync.UploadRules
import io.github.lifttracker.core.sync.UploadState
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.channels.Channel
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.flatMapLatest
import kotlinx.coroutines.flow.flowOf
import kotlinx.coroutines.flow.receiveAsFlow
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import java.time.LocalDate
import java.util.Locale

/** An exercise of the workout with its sets. */
data class ExerciseBlock(
    val entry: WorkoutExerciseEntity,
    val exercise: ExerciseEntity?,
    val sets: List<WorkoutSetEntity>,
)

data class WorkoutUiState(
    val loading: Boolean = true,
    val workout: WorkoutEntity? = null,
    val blocks: List<ExerciseBlock> = emptyList(),
    val history: List<WorkoutSummary> = emptyList(),
    /** Upload state per workout id of [history]. */
    val uploads: Map<String, UploadState> = emptyMap(),
    val query: String = "",
    val suggestions: List<ExerciseEntity> = emptyList(),
    val canAddQuery: Boolean = false,
    val picking: Boolean = false,
    /** Set of the workout that has started and not ended yet. */
    val openSet: WorkoutSetEntity? = null,
    /** Set that has just ended and shows the optional reps / load inputs. */
    val editSet: WorkoutSetEntity? = null,
    val finishing: Boolean = false,
)

private data class LocalState(
    val query: String = "",
    val picking: Boolean = false,
    val editSetId: String? = null,
    val finishing: Boolean = false,
)

@Suppress("TooManyFunctions")
@OptIn(ExperimentalCoroutinesApi::class)
class WorkoutViewModel(
    application: Application,
) : AndroidViewModel(application) {
    private val container = (application as LiftTrackerApplication).container
    private val profiles = container.profiles
    private val repo = container.workouts
    private val sensor = container.sensorSession
    private val sync = container.sync
    private val italian = Locale.getDefault().language == "it"

    private val local = MutableStateFlow(LocalState())
    private val exports = Channel<WorkoutExport>(Channel.BUFFERED)

    val sensorState: StateFlow<SessionState> = sensor.state

    /** Workouts ready to be shared. */
    val exportReady: Flow<WorkoutExport> = exports.receiveAsFlow()

    private val userId = profiles.activeProfileId

    private val workout: Flow<WorkoutEntity?> =
        userId.flatMapLatest { id -> if (id == null) flowOf(null) else repo.activeWorkout(id) }

    private val blocks: Flow<List<ExerciseBlock>> =
        workout.flatMapLatest { w ->
            if (w == null) {
                flowOf(emptyList())
            } else {
                repo.exercises(w.id).flatMapLatest { entries ->
                    combine(
                        repo.exercisesById(entries.map { it.exerciseId }.distinct()),
                        repo.sets(w.id),
                    ) { exercises, sets ->
                        val byId = exercises.associateBy { it.id }
                        val byEntry = sets.groupBy { it.workoutExerciseId }
                        entries.map { ExerciseBlock(it, byId[it.exerciseId], byEntry[it.id].orEmpty()) }
                    }
                }
            }
        }

    private val history: Flow<Pair<List<WorkoutSummary>, Map<String, UploadState>>> =
        combine(
            userId.flatMapLatest { id -> if (id == null) flowOf(emptyList()) else repo.history(id) },
            sync.snapshot,
        ) { rows, snap ->
            rows to
                rows.associate {
                    it.id to
                        UploadRules.stateOf(snap.config != null, it.updatedAt, snap.uploaded[it.id], snap.errors[it.id])
                }
        }

    private val catalog: Flow<List<ExerciseEntity>> =
        userId.flatMapLatest { id -> if (id == null) flowOf(emptyList()) else repo.catalog(id) }

    val state: StateFlow<WorkoutUiState> =
        combine(workout, blocks, history, catalog, local) { w, b, h, c, l ->
            val allSets = b.flatMap { it.sets }
            WorkoutUiState(
                loading = false,
                workout = w,
                blocks = b,
                history = h.first,
                uploads = h.second,
                query = l.query,
                suggestions = suggestExercises(l.query, c),
                canAddQuery = l.query.isNotBlank() && !hasExactMatch(l.query, c),
                picking = l.picking || b.isEmpty(),
                openSet = allSets.firstOrNull { it.endedAt == null },
                editSet = allSets.firstOrNull { it.id == l.editSetId && it.endedAt != null },
                finishing = l.finishing,
            )
        }.stateIn(viewModelScope, SharingStarted.WhileSubscribed(STOP_TIMEOUT_MS), WorkoutUiState())

    fun displayName(exercise: ExerciseEntity?): String = exercise?.displayName(italian).orEmpty()

    fun startWorkout() {
        val user = userId.value ?: return
        viewModelScope.launch {
            val name =
                getApplication<Application>().getString(
                    R.string.workout_default_name,
                    LocalDate.now().toString(),
                )
            val workout = repo.startWorkout(user, name)
            if (sensor.state.value.phase == SessionPhase.CONNECTED) sensor.startRecording(workout.id)
        }
    }

    fun startRecording() {
        val workout = state.value.workout ?: return
        sensor.startRecording(workout.id)
    }

    fun onQueryChange(query: String) = local.update { it.copy(query = query) }

    fun changeExercise() = local.update { it.copy(picking = true) }

    fun cancelPicking() = local.update { it.copy(picking = false, query = "") }

    fun select(exercise: ExerciseEntity) {
        val workout = state.value.workout ?: return
        viewModelScope.launch {
            repo.selectExercise(workout.id, exercise.id)
            local.update { it.copy(picking = false, query = "") }
        }
    }

    fun addCustom() {
        val workout = state.value.workout ?: return
        val user = userId.value ?: return
        val name = local.value.query.trim()
        if (name.isEmpty()) return
        viewModelScope.launch {
            val exercise = repo.createCustomExercise(user, name)
            repo.selectExercise(workout.id, exercise.id)
            local.update { it.copy(picking = false, query = "") }
        }
    }

    /** Big button: starts the set, or ends the one in progress. */
    fun toggleSet() {
        val s = state.value
        if (s.workout == null || s.finishing) return
        viewModelScope.launch {
            val open = s.openSet
            if (open != null) {
                endSet(open, s.blocks)
            } else {
                val block = s.blocks.lastOrNull() ?: return@launch
                val recording = sensor.state.value.phase == SessionPhase.RECORDING
                val set = repo.startSet(block.entry.id, if (recording) "wrist" else null)
                sensor.markSet(true, block.exercise?.nameEn, set.id, set.position)
                local.update { it.copy(editSetId = null) }
            }
        }
    }

    private suspend fun endSet(
        open: WorkoutSetEntity,
        blocks: List<ExerciseBlock>,
    ) {
        val block = blocks.firstOrNull { it.entry.id == open.workoutExerciseId }
        val ended = repo.endSet(open.id) ?: return
        sensor.markSet(false, block?.exercise?.nameEn, ended.id, ended.position)
        local.update { it.copy(editSetId = ended.id) }
    }

    fun saveSet(
        set: WorkoutSetEntity,
        reps: Int?,
        loadKg: Double?,
        setType: String,
    ) {
        val mode =
            state.value.blocks
                .firstOrNull { it.entry.id == set.workoutExerciseId }
                ?.exercise
                ?.defaultLoadMode
        viewModelScope.launch {
            repo.updateSet(set.id, reps, loadKg, setType, mode ?: "total")
            local.update { if (it.editSetId == set.id) it.copy(editSetId = null) else it }
        }
    }

    fun deleteSet(set: WorkoutSetEntity) {
        viewModelScope.launch {
            repo.deleteSet(set.id)
            local.update { if (it.editSetId == set.id) it.copy(editSetId = null) else it }
        }
    }

    /** Ends the workout: closes the open set, stops the recording and waits until it is saved and linked. */
    fun finish() {
        val s = state.value
        val workout = s.workout ?: return
        if (s.finishing) return
        local.update { it.copy(finishing = true) }
        viewModelScope.launch {
            try {
                s.openSet?.let { endSet(it, s.blocks) }
                sensor.stopRecordingAndAwait()
                repo.finishWorkout(workout.id)
                if (sync.config != null) UploadWorker.enqueue(getApplication(), workout.id)
            } finally {
                local.update { it.copy(finishing = false, editSetId = null, picking = false, query = "") }
            }
        }
    }

    fun export(workoutId: String) {
        viewModelScope.launch { repo.export(workoutId)?.let { exports.send(it) } }
    }

    /** Queues the upload of one workout (also the retry after an error). */
    fun send(workoutId: String) = UploadWorker.enqueue(getApplication(), workoutId)

    /** Queues every finished workout that is not on the server yet. */
    fun sendAllPending() {
        val s = state.value
        s.history
            .filter { UploadRules.needsUpload(s.uploads[it.id] ?: UploadState.NotConfigured) }
            .forEach { send(it.id) }
    }

    private companion object {
        const val STOP_TIMEOUT_MS = 5_000L
    }
}
