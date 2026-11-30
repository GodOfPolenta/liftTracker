// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.app.db

import android.content.Context
import androidx.room.Database
import androidx.room.Room
import androidx.room.RoomDatabase

@Database(
    version = 1,
    exportSchema = true,
    entities = [
        UserEntity::class,
        BodyMeasurementEntity::class,
        StationEntity::class,
        EquipmentEntity::class,
        ExerciseEntity::class,
        FolderEntity::class,
        RoutineEntity::class,
        RoutineRevisionEntity::class,
        RoutineProposalEntity::class,
        ProgramEntity::class,
        ProgramBlockEntity::class,
        ProgramDayEntity::class,
        ProgressionRuleEntity::class,
        WorkoutEntity::class,
        WorkoutExerciseEntity::class,
        WorkoutSetEntity::class,
        DeviceEntity::class,
        SetDeviceEntity::class,
        RecordingEntity::class,
        RepEntity::class,
        CoachMemoryEntity::class,
        CoachCommentEntity::class,
    ],
)
abstract class LiftTrackerDatabase : RoomDatabase() {
    abstract fun userDao(): UserDao

    abstract fun exerciseDao(): ExerciseDao

    abstract fun workoutDao(): WorkoutDao

    abstract fun recordingDao(): RecordingDao

    companion object {
        const val FILE_NAME = "lifttracker.db"

        fun create(context: Context): LiftTrackerDatabase =
            Room
                .databaseBuilder(context, LiftTrackerDatabase::class.java, FILE_NAME)
                // Migrations are added here as the schema version grows; never destructive.
                .build()
    }
}
