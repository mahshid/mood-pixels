package app.moodpixels.widget

import java.time.ZonedDateTime

enum class Face {
    Sparkly,
    Cozy,
    Tired,
    Sad,
    Frustrated,
}

enum class Result {
    SAVED,
    EXISTS,
    RETRY,
    RECONNECT,
    DATE,
}

data class CheckIn(val mood: Face, val day: String, val offset: Int) {
    companion object {
        fun now(mood: Face, time: ZonedDateTime = ZonedDateTime.now()) =
            CheckIn(mood, time.toLocalDate().toString(), -time.offset.totalSeconds / 60)
    }

    fun selectionAfter(previous: Face?, result: Result): Face? =
        when (result) {
            Result.SAVED -> mood
            Result.RECONNECT -> null
            else -> previous
        }

    fun json() = """{"mood":"$mood","entryDate":"$day","offset":$offset}"""

    fun result(status: Int, saved: Boolean, exists: Boolean) =
        when {
            status == 201 && saved -> Result.SAVED
            status == 409 && exists -> Result.EXISTS
            status == 401 -> Result.RECONNECT
            status == 422 -> Result.DATE
            else -> Result.RETRY
        }
}
