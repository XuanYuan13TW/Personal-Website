package com.xuanyuan13.zhaizhaizai;

import android.app.job.JobInfo;
import android.app.job.JobParameters;
import android.app.job.JobScheduler;
import android.app.job.JobService;
import android.content.ComponentName;
import android.content.Context;

/**
 * 天氣小工具的背景更新：交給系統排程，等有網路時才執行。
 * 小工具廣播裡直接連網常被省電機制擋掉，所以改走 JobScheduler。
 */
public class WeatherJob extends JobService {
    static final int ONCE = 4101, PERIODIC = 4102;

    static void schedule(Context c, boolean now) {
        JobScheduler js = (JobScheduler) c.getSystemService(Context.JOB_SCHEDULER_SERVICE);
        if (js == null) return;
        ComponentName cn = new ComponentName(c, WeatherJob.class);
        try {
            if (now) {
                JobInfo.Builder b = new JobInfo.Builder(ONCE, cn).setRequiredNetworkType(JobInfo.NETWORK_TYPE_ANY);
                if (android.os.Build.VERSION.SDK_INT >= 31) b.setExpedited(true);   // 使用者按了更新：馬上跑
                else b.setOverrideDeadline(60 * 1000L);
                try { js.schedule(b.build()); }
                catch (Throwable e) { js.schedule(new JobInfo.Builder(ONCE, cn).setRequiredNetworkType(JobInfo.NETWORK_TYPE_ANY).setOverrideDeadline(60 * 1000L).build()); }
            }
            boolean has = false;
            for (JobInfo j : js.getAllPendingJobs()) if (j.getId() == PERIODIC) has = true;
            if (!has) {
                js.schedule(new JobInfo.Builder(PERIODIC, cn)
                        .setRequiredNetworkType(JobInfo.NETWORK_TYPE_ANY)
                        .setPeriodic(30 * 60 * 1000L)
                        .setPersisted(false).build());
            }
        } catch (Throwable ignored) {
        }
    }

    static void cancel(Context c) {
        JobScheduler js = (JobScheduler) c.getSystemService(Context.JOB_SCHEDULER_SERVICE);
        if (js != null) { js.cancel(ONCE); js.cancel(PERIODIC); }
    }

    @Override
    public boolean onStartJob(final JobParameters params) {
        if (W.ids(this, WeatherWidget.class).length == 0) { cancel(this); return false; }
        WeatherWidget.fetch(this, null, new Runnable() {
            public void run() { jobFinished(params, false); }
        });
        return true;
    }

    @Override
    public boolean onStopJob(JobParameters params) { return true; }
}
