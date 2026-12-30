package online.fambrella.core.internal.service

import android.content.Context
import android.os.UserManager
import androidx.work.Constraints
import androidx.work.CoroutineWorker
import androidx.work.ExistingPeriodicWorkPolicy
import androidx.work.ExistingWorkPolicy
import androidx.work.NetworkType
import androidx.work.OneTimeWorkRequestBuilder
import androidx.work.PeriodicWorkRequestBuilder
import androidx.work.WorkManager
import androidx.work.WorkerParameters
import java.util.concurrent.TimeUnit
import online.fambrella.core.FbCore

/**
 * Jobs of Android's own scheduler, in case the alarms do not come: some makers delete the alarms of an app when they
 * end it, but not its jobs.
 */
internal class SecondNet(private val context: Context) {
    /** Looks after the service again and again. */
    fun keepLooking() = work {
        it.cancelUniqueWork(DAILY)
        it.enqueueUniquePeriodicWork(
            TICK,
            ExistingPeriodicWorkPolicy.KEEP,
            PeriodicWorkRequestBuilder<FbLookWorker>(15, TimeUnit.MINUTES).build(),
        )
    }

    /** Once a day, while the protection is stopped: reminders come from the server for a few days only. */
    fun daily() = work {
        it.cancelUniqueWork(TICK)
        it.enqueueUniquePeriodicWork(
            DAILY,
            ExistingPeriodicWorkPolicy.KEEP,
            PeriodicWorkRequestBuilder<FbDailyWorker>(24, TimeUnit.HOURS)
                .setConstraints(Constraints.Builder().setRequiredNetworkType(NetworkType.CONNECTED).build())
                .build(),
        )
    }

    /** Starts the app as soon as there is a network, because something waits to be sent. */
    fun onceOnline() = work {
        it.enqueueUniqueWork(
            FLUSH,
            ExistingWorkPolicy.KEEP,
            OneTimeWorkRequestBuilder<FbSendWorker>()
                .setConstraints(Constraints.Builder().setRequiredNetworkType(NetworkType.CONNECTED).build())
                .build(),
        )
    }

    fun cancel() = work {
        for (name in listOf(TICK, DAILY, FLUSH)) it.cancelUniqueWork(name)
    }

    private fun work(block: (WorkManager) -> Unit) {
        // The scheduler keeps its data where it cannot be read before the first unlock.
        val users = context.getSystemService(Context.USER_SERVICE) as UserManager
        if (users.isUserUnlocked) runCatching { block(WorkManager.getInstance(context)) }
    }

    private companion object {
        const val TICK = "fambrella.look"
        const val DAILY = "fambrella.daily"
        const val FLUSH = "fambrella.online"
    }
}

/** Looks whether everything still runs. */
class FbLookWorker(context: Context, params: WorkerParameters) : CoroutineWorker(context, params) {
    override suspend fun doWork(): Result {
        FbCore.impl(applicationContext).onJob()
        return Result.success()
    }
}

/** Sends what waits. While the protection is stopped nothing else would try again when the server does not answer. */
class FbSendWorker(context: Context, params: WorkerParameters) : CoroutineWorker(context, params) {
    override suspend fun doWork(): Result = if (FbCore.impl(applicationContext).onJob()) Result.success() else Result.retry()
}

/** Keeps the reminders of a phone going whose protection is stopped. */
class FbDailyWorker(context: Context, params: WorkerParameters) : CoroutineWorker(context, params) {
    override suspend fun doWork(): Result = if (FbCore.impl(applicationContext).onDailyJob()) Result.success() else Result.retry()
}
