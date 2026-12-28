package com.cadence.app;

import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.graphics.Color;
import android.os.Build;
import android.os.Bundle;
import android.view.View;
import android.view.Window;
import androidx.core.graphics.Insets;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.core.view.WindowInsetsControllerCompat;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    protected void onCreate(Bundle savedInstanceState) {
        registerPlugin(CadenceUpdaterPlugin.class);
        super.onCreate(savedInstanceState);
        createCadenceNotificationChannels();

        Window window = getWindow();
        window.setStatusBarColor(Color.parseColor("#111113"));
        window.setNavigationBarColor(Color.parseColor("#111113"));
        WindowInsetsControllerCompat controller =
            new WindowInsetsControllerCompat(window, window.getDecorView());
        controller.setAppearanceLightStatusBars(false);
        controller.setAppearanceLightNavigationBars(false);

        View contentView = findViewById(android.R.id.content);
        if (contentView != null) {
            contentView.setBackgroundColor(Color.parseColor("#111113"));
            ViewCompat.setOnApplyWindowInsetsListener(contentView, (v, windowInsets) -> {
                Insets bars = windowInsets.getInsets(
                    WindowInsetsCompat.Type.systemBars()
                    | WindowInsetsCompat.Type.displayCutout()
                    | WindowInsetsCompat.Type.ime()
                );
                v.setPadding(bars.left, bars.top, bars.right, bars.bottom);
                return WindowInsetsCompat.CONSUMED;
            });
        }
    }

    private void createCadenceNotificationChannels() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return;
        NotificationManager nm = getSystemService(NotificationManager.class);
        if (nm == null) return;

        Object[][] channels = new Object[][] {
            { "cadence_calendar", "Calendar & Reminders", NotificationManager.IMPORTANCE_HIGH, "Upcoming events and schedule reminders" },
            { "cadence_exams", "Exams & Study", NotificationManager.IMPORTANCE_HIGH, "Exam countdowns and revision alerts" },
            { "cadence_tasks", "Tasks & Productivity", NotificationManager.IMPORTANCE_DEFAULT, "Pending and overdue task reminders" },
            { "cadence_coding", "Coding & Streaks", NotificationManager.IMPORTANCE_DEFAULT, "LeetCode, GitHub, and daily habit streaks" },
            { "cadence_jobs", "Jobs & Internships", NotificationManager.IMPORTANCE_DEFAULT, "Grouped job matches and CRM deadlines" },
            { "cadence_achievements", "Achievements", NotificationManager.IMPORTANCE_DEFAULT, "Goal completion and streak milestones" },
            { "cadence_system", "System Notifications", NotificationManager.IMPORTANCE_LOW, "Updates and account status" },
        };

        for (Object[] c : channels) {
            NotificationChannel ch = new NotificationChannel((String) c[0], (String) c[1], (int) c[2]);
            ch.setDescription((String) c[3]);
            nm.createNotificationChannel(ch);
        }
    }
}
