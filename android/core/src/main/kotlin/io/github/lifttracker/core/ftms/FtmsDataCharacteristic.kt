// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.core.ftms

/** The data characteristics of a fitness machine, in the order in which they are preferred. The bike is last. */
enum class FtmsDataCharacteristic(
    val uuid: String,
    val kind: MachineKind,
    /** Throws [MalformedFtmsData] for a value shorter than its flags say. */
    val parse: (ByteArray) -> MachineData,
) {
    TREADMILL(Ftms.TREADMILL_DATA, MachineKind.TREADMILL, MachineData::parse),
    ELLIPTICAL(Ftms.CROSS_TRAINER_DATA, MachineKind.ELLIPTICAL, EllipticalData::parse),
    ROWER(Ftms.ROWER_DATA, MachineKind.ROWER, RowerData::parse),
    STEP_CLIMBER(Ftms.STEP_CLIMBER_DATA, MachineKind.CLIMBER, StepClimberData::parse),
    STAIR_CLIMBER(Ftms.STAIR_CLIMBER_DATA, MachineKind.CLIMBER, StairClimberData::parse),
    BIKE(Ftms.INDOOR_BIKE_DATA, MachineKind.BIKE, BikeData::parse),
    ;

    companion object {
        // Machine type bits of the advertised service data.
        private val TYPE_BITS =
            listOf(
                MachineKind.TREADMILL to 0x01,
                MachineKind.ELLIPTICAL to 0x02,
                MachineKind.ROWER to 0x10,
                MachineKind.CLIMBER to 0x0C,
                MachineKind.BIKE to 0x20,
            )

        /**
         * The kinds in the service data of the Fitness Machine service: a flags byte, then the type. The
         * bytes of the type are OR-ed, because some machines swap them or send only one.
         */
        fun advertisedKinds(serviceData: ByteArray?): List<MachineKind> {
            val type = serviceData?.drop(1)?.take(2)?.fold(0) { all, byte -> all or byte.toInt() } ?: 0
            return TYPE_BITS.filter { (_, bits) -> type and bits != 0 }.map { it.first }
        }

        /**
         * The characteristic to follow, given the [advertised] kinds and the characteristics the machine
         * has ([present], as UUIDs); null when it has none of them.
         */
        fun choose(
            advertised: List<MachineKind>,
            present: Set<String>,
        ): FtmsDataCharacteristic? {
            val found = entries.filter { it.uuid in present }
            return advertised.firstNotNullOfOrNull { kind -> found.firstOrNull { it.kind == kind } }
                ?: found.firstOrNull()
        }
    }
}
