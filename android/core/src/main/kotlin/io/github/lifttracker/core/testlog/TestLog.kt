// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.core.testlog

import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonObjectBuilder
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put
import java.io.BufferedOutputStream
import java.io.File
import java.io.FileOutputStream
import java.io.IOException
import java.io.OutputStream
import java.util.concurrent.ExecutionException
import java.util.concurrent.ScheduledThreadPoolExecutor
import java.util.concurrent.ThreadPoolExecutor
import java.util.concurrent.TimeUnit
import java.util.concurrent.TimeoutException

/** The clocks of the test log: [nanos] is the one of the motion file. */
class TestClock(
    val nanos: () -> Long,
    val millis: () -> Long,
    /** Local time as `yyyyMMdd-HHmmss`, for the file names. */
    val stamp: () -> String,
)

/**
 * The files of the test mode (`docs/test-mode.md`), written on a thread of its own. A failed write is
 * dropped: it never disturbs who calls. Call it from any thread.
 */
@Suppress("TooManyFunctions")
class TestLog(
    private val folder: File,
    private val clock: TestClock,
    /** Also gets every event line. */
    private val sink: (String) -> Unit = {},
    private val maxBytes: Long = MAX_BYTES,
) {
    private val executor =
        ScheduledThreadPoolExecutor(
            1,
            { task -> Thread(task, "lifttracker-test-log").apply { isDaemon = true } },
            ThreadPoolExecutor.DiscardPolicy(),
        )

    // Used on the executor's thread only.
    private var events: OutputStream? = null
    private var motion: OutputStream? = null
    private var total = -1L
    private val eventsName = "events-${clock.stamp()}.jsonl"

    init {
        executor.scheduleWithFixedDelay(::flushFiles, FLUSH_MS, FLUSH_MS, TimeUnit.MILLISECONDS)
    }

    fun event(
        type: String,
        fields: JsonObjectBuilder.() -> Unit = {},
    ) {
        val ns = clock.nanos()
        val ms = clock.millis()
        val line =
            buildJsonObject {
                put("ns", ns)
                put("ms", ms)
                put("type", type)
                fields()
            }
        executor.execute { writeEvent(line) }
    }

    /** One row of the motion file, opening a new file when none is open. [values] is copied. */
    fun motion(
        ns: Long,
        gyroNs: Long,
        values: DoubleArray,
    ) {
        val copy = values.copyOf()
        executor.execute {
            val stream = motion ?: open("motion-${clock.stamp()}.csv", MOTION_HEADER).also { motion = it }
            val row =
                buildString {
                    append(ns).append(',').append(gyroNs)
                    copy.forEach { append(',').append(it.toFloat()) }
                    append('\n')
                }
            if (stream != null && !write(stream, row)) motion = null
        }
    }

    /** The sensors stopped: the next sample starts a new file. */
    fun motionStop() {
        executor.execute {
            close(motion)
            motion = null
        }
    }

    /** Waits until everything handed over so far is in the files. */
    fun flush() = await { flushFiles() }

    /** Removes all the files; later writes start new ones. */
    fun delete() =
        await {
            closeAll()
            delete(folder)
            total = -1L
        }

    fun close() {
        executor.execute { closeAll() }
        executor.shutdown()
    }

    private fun await(task: () -> Unit) {
        if (executor.isShutdown) return
        try {
            executor.submit(task).get(WAIT_MS, TimeUnit.MILLISECONDS)
        } catch (_: ExecutionException) {
            // Nothing to do: the log never disturbs.
        } catch (_: TimeoutException) {
            // A very slow disk.
        }
    }

    private fun writeEvent(line: JsonObject) {
        val text = line.toString()
        sink(text)
        val stream = events ?: open(eventsName, null).also { events = it }
        if (stream != null && !write(stream, "$text\n")) events = null
    }

    private fun open(
        name: String,
        header: String?,
    ): OutputStream? {
        if (size() >= maxBytes) return null
        return try {
            folder.mkdirs()
            val file = File(folder, name)
            val empty = file.length() == 0L
            val stream = BufferedOutputStream(FileOutputStream(file, true))
            prune(file)
            if (header != null && empty) write(stream, header)
            stream
        } catch (_: IOException) {
            null
        }
    }

    /** False when the stream is broken and was closed. */
    private fun write(
        stream: OutputStream,
        text: String,
    ): Boolean {
        val bytes = text.toByteArray()
        if (size() + bytes.size > maxBytes) return true
        return try {
            stream.write(bytes)
            total += bytes.size
            true
        } catch (_: IOException) {
            close(stream)
            false
        }
    }

    private fun size(): Long {
        if (total < 0) total = files(folder).sumOf { it.length() }
        return total
    }

    private fun prune(opened: File) {
        val old = files(folder).filter { it != opened }.drop(MAX_FILES - 1)
        old.forEach {
            val length = it.length()
            if (it.delete() && total >= 0) total -= length
        }
    }

    private fun flushFiles() {
        listOfNotNull(events, motion).forEach {
            try {
                it.flush()
            } catch (_: IOException) {
                // The next write finds out.
            }
        }
    }

    private fun closeAll() {
        close(events)
        close(motion)
        events = null
        motion = null
    }

    private fun close(stream: OutputStream?) {
        try {
            stream?.close()
        } catch (_: IOException) {
            // Dropped.
        }
    }

    companion object {
        const val MAX_FILES = 100
        const val MAX_BYTES = 200L * 1024 * 1024
        private const val MOTION_HEADER = "ns,gyro_ns,ax,ay,az,gx,gy,gz\n"
        private const val FLUSH_MS = 2_000L
        private const val WAIT_MS = 2_000L
        private val NAME = Regex("""(events|motion)-(\d{8}-\d{6})\.(jsonl|csv)""")

        /** The files of the log in [folder], newest first. */
        fun files(folder: File): List<File> =
            folder
                .listFiles()
                .orEmpty()
                .filter { NAME.matches(it.name) }
                .sortedByDescending { NAME.matchEntire(it.name)?.groupValues?.get(2) }

        fun delete(folder: File) {
            files(folder).forEach { it.delete() }
        }
    }
}
