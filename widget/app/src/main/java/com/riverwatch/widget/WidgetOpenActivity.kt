package com.riverwatch.widget

import android.app.Activity
import android.content.ComponentName
import android.content.Intent
import android.content.pm.LauncherApps
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Bundle
import android.os.Process
import android.util.Log
import android.widget.Toast

/** Resolve the installed launcher at the moment a user touches the widget. */
class WidgetOpenActivity : Activity() {
    private var opened = false
    private val rootUrl = "https://nims1894.github.io/riverwatch/"
    private val fallbackUrl = "https://nims1894.github.io/riverwatch/legacy/secure-preview.html"

    override fun onPostResume() {
        super.onPostResume()
        if (opened) return
        opened = true
        try {
            if (!WidgetAuth.hasSession(this)) {
                startActivity(Intent(this, WidgetLoginActivity::class.java))
                return
            }
            openRiverWatch()
        } finally {
            finish()
        }
    }

    private fun isRiverWatchLabel(value: CharSequence?): Boolean {
        val label = value?.toString()?.trim().orEmpty()
        return label.equals("RiverWatch", true) || label.equals("RiverWatch · RV Koru", true)
    }

    private fun openRiverWatch() {
        val pm = packageManager
        val launcher = getSystemService(LauncherApps::class.java)
        val user = Process.myUserHandle()
        val root = Intent(Intent.ACTION_VIEW, Uri.parse(rootUrl)).addCategory(Intent.CATEGORY_BROWSABLE)

        // A URL handler proves scope where the OS reports it, but Samsung and
        // other web-app installers may instead expose only a launcher activity.
        val urlPackages = runCatching {
            pm.queryIntentActivities(root, PackageManager.MATCH_DEFAULT_ONLY)
                .map { it.activityInfo.packageName }.toSet()
        }.getOrDefault(emptySet())

        val fromLauncher = runCatching {
            launcher?.getActivityList(null, user).orEmpty().filter {
                it.componentName.packageName != packageName &&
                    (isRiverWatchLabel(it.label) ||
                        isRiverWatchLabel(pm.getApplicationLabel(it.applicationInfo)))
            }.map { it.componentName }
        }.getOrDefault(emptyList())
        val fromPm = runCatching {
            pm.queryIntentActivities(Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_LAUNCHER), 0)
                .filter { it.activityInfo.packageName != packageName &&
                    (isRiverWatchLabel(it.loadLabel(pm)) ||
                        isRiverWatchLabel(pm.getApplicationLabel(it.activityInfo.applicationInfo))) }
                .map { ComponentName(it.activityInfo.packageName, it.activityInfo.name) }
        }.getOrDefault(emptyList())

        // Launcher aliases may yield several components for the same installed app.
        // Resolve ambiguity by package, preferring the LauncherApps component.
        val candidates = (fromLauncher + fromPm).distinctBy { it.packageName }
        val matchesScope = candidates.filter { it.packageName in urlPackages }
        val selection = (if (matchesScope.isNotEmpty()) matchesScope else candidates).singleOrNull()

        if (selection != null) {
            Log.i("RW_LAUNCH", "Selected " + selection.flattenToShortString())
            // This is the Android launcher API used by home-screen app icons.
            val launchedByIcon = runCatching {
                requireNotNull(launcher).startMainActivity(selection, user, null, null)
            }.isSuccess
            if (launchedByIcon) {
                Toast.makeText(this, "RiverWatch 앱 직접 실행", Toast.LENGTH_SHORT).show()
                return
            }

            // Emulate the app icon intent without attaching a URL or clearing the task.
            val launchedByIntent = runCatching {
                startActivity(Intent.makeMainActivity(selection).addFlags(
                    Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_RESET_TASK_IF_NEEDED))
            }.isSuccess
            if (launchedByIntent) {
                Toast.makeText(this, "RiverWatch 앱 실행 (Launcher Intent)", Toast.LENGTH_SHORT).show()
                return
            }
        }

        // Ambiguous or missing app: no arbitrary package is launched.
        Log.i("RW_LAUNCH", "Browser fallback; matching launchers=" + candidates.size)
        Toast.makeText(this, "RiverWatch 앱 검색 결과 " + candidates.size + "개 · 웹 연결", Toast.LENGTH_LONG).show()
        runCatching { startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(fallbackUrl))
            .addCategory(Intent.CATEGORY_BROWSABLE).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)) }
    }
}
