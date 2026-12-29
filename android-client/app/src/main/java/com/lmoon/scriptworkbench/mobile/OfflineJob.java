package com.lmoon.scriptworkbench.mobile;

import android.app.job.JobInfo;
import android.app.job.JobParameters;
import android.app.job.JobScheduler;
import android.app.job.JobService;
import android.content.ComponentName;
import android.content.Context;
import android.content.SharedPreferences;
import android.net.Uri;
import android.os.Handler;
import android.os.Looper;
import android.os.PersistableBundle;
import android.webkit.*;
import java.io.*;
import java.nio.charset.StandardCharsets;
import java.util.*;
import org.json.*;

/** One non-persisted, at-most-once job. All state transitions run on the main thread. */
public final class OfflineJob extends JobService {
    private static final int ID = 810;
    private static final String ORIGIN = "https://offline-job.invalid";
    private static final String FILE = "scheduled-script.json";
    private static OfflineJob active;
    private final Handler handler = new Handler(Looper.getMainLooper());
    private JobParameters params;
    private WebView view;
    private WebMessagePort channel;
    private final Runnable timeout = () -> end("已超时", true);

    private static SharedPreferences prefs(Context c) {
        return c.getSharedPreferences("offline-job", MODE_PRIVATE);
    }
    private static JobScheduler scheduler(Context c) { return c.getSystemService(JobScheduler.class); }
    private static void record(Context c, String state) {
        c.deleteFile(FILE);
        prefs(c).edit().putString("state", state).remove("token").apply();
    }
    static String status(Context c) {
        SharedPreferences p = prefs(c);
        String state = p.getString("state", "");
        if (active == null && ("运行中".equals(state) || ("等待执行".equals(state) && scheduler(c).getPendingJob(ID) == null))) {
            state = "已中断";
            record(c, state);
        }
        try {
            return new JSONObject().put("state", state).put("name", p.getString("name", ""))
                .put("earliest", p.getLong("earliest", 0)).put("id", p.getString("id", ""))
                .put("busy", p.contains("token")).toString();
        } catch (JSONException ex) { return "{}"; }
    }
    static void cancel(Context c) {
        if (active != null) active.end("已取消", true);
        scheduler(c).cancel(ID);
        record(c, "已取消");
    }
    static boolean schedule(Context c, JSONObject job) {
        SharedPreferences p = prefs(c);
        if (active != null || p.contains("token")) return false;
        int minutes = job.optInt("minutes", 0);
        if (minutes != 1 && minutes != 15 && minutes != 60 && minutes != 0) return false;
        String name = job.optString("name", "");
        String id = job.optString("id", "");
        if (name.isEmpty() || id.isEmpty() || job.optString("source", "").isEmpty()) return false;
        byte[] data = job.toString().getBytes(StandardCharsets.UTF_8);
        if (data.length > 4 * 1024 * 1024) return false;
        String token = UUID.randomUUID().toString();
        long delay = minutes * 60000L;
        PersistableBundle extras = new PersistableBundle();
        extras.putString("token", token);
        try {
            JobInfo info = new JobInfo.Builder(ID, new ComponentName(c, OfflineJob.class))
                .setMinimumLatency(delay).setExtras(extras).build();
            try (FileOutputStream out = c.openFileOutput(FILE, MODE_PRIVATE)) { out.write(data); }
            if (!p.edit().putString("token", token).putString("id", id).putString("name", name)
                    .putString("state", "等待执行").putLong("earliest", System.currentTimeMillis()+delay).commit()
                    || scheduler(c).schedule(info) != JobScheduler.RESULT_SUCCESS) {
                record(c, "预约失败"); return false;
            }
            return true;
        } catch (IOException | RuntimeException e) { record(c, "预约失败"); return false; }
    }
    @Override public boolean onStartJob(JobParameters job) {
        SharedPreferences p = prefs(this);
        String token = p.getString("token", "");
        if (active != null || token.isEmpty() || !token.equals(job.getExtras().getString("token"))
                || !"等待执行".equals(p.getString("state", ""))) return false;
        active = this;
        params = job;
        if (!p.edit().putString("state", "运行中").commit()) { end("无法保存状态", false); return false; }
        handler.postDelayed(timeout, 60000);
        new Thread(() -> {
            try (FileInputStream in = openFileInput(FILE); ByteArrayOutputStream out = new ByteArrayOutputStream()) {
                byte[] bytes = new byte[8192]; int n;
                while ((n=in.read(bytes))!=-1) out.write(bytes, 0, n);
                String snapshot = out.toString("UTF-8");
                handler.post(() -> { if (params == job) launch(snapshot); });
            } catch (IOException ex) { handler.post(() -> { if (params == job) end("读取失败", true); }); }
        }, "offline-job-read").start();
        return true;
    }
    private void launch(String snapshot) {
        try {
            view = new WebView(this);
            WebSettings settings = view.getSettings();
            settings.setJavaScriptEnabled(true);
            settings.setBlockNetworkLoads(true);
            settings.setAllowFileAccess(false);
            settings.setAllowContentAccess(false);
            settings.setDomStorageEnabled(false);
            view.setWebViewClient(new WebViewClient() {
                @Override public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) { return true; }
                @Override public WebResourceResponse shouldInterceptRequest(WebView v, WebResourceRequest r) {
                    Uri uri = r.getUrl(); String path = uri.getPath();
                    if ("https".equals(uri.getScheme()) && "offline-job.invalid".equals(uri.getAuthority()) && path != null
                            && path.matches("/(job[.]html|job[.]js|runner[.]js|modules[.]js|[a-zA-Z0-9._-]+[.]whl|python/[a-zA-Z0-9._-]+)") && !path.contains("..")) {
                        String mime = path.endsWith(".html") ? "text/html" : path.endsWith(".js") ? "application/javascript" :
                            path.endsWith(".wasm") ? "application/wasm" : path.endsWith(".json") ? "application/json" : "application/octet-stream";
                        Map<String,String> headers = new HashMap<>();
                        headers.put("Cache-Control", "no-store");
                        headers.put("Content-Security-Policy", "default-src 'none'; script-src 'self' 'wasm-unsafe-eval'; connect-src 'self'; worker-src " + (path.equals("/job.html") ? "'self'" : "'none'"));
                        try { return new WebResourceResponse(mime, null, 200, "OK", headers, getAssets().open(path.substring(1))); }
                        catch (IOException ignored) { }
                    }
                    return new WebResourceResponse("text/plain", "UTF-8", 404, "Not Found", null, new ByteArrayInputStream(new byte[0]));
                }
                @Override public void onPageFinished(WebView v, String url) {
                    if (v != view || channel != null || !(ORIGIN+"/job.html").equals(url)) return;
                    WebMessagePort[] ports = v.createWebMessageChannel();
                    channel = ports[0];
                    channel.setWebMessageCallback(new WebMessagePort.WebMessageCallback() {
                        @Override public void onMessage(WebMessagePort port, WebMessage result) {
                            if (port == channel) end("done".equals(result.getData()) ? "已完成" : "运行失败", true);
                        }
                    });
                    v.postWebMessage(new WebMessage(snapshot, new WebMessagePort[]{ports[1]}), Uri.parse(ORIGIN));
                }
            });
            view.loadUrl(ORIGIN+"/job.html");
        } catch (RuntimeException ex) { end("环境不可用", true); }
    }
    private void end(String state, boolean finish) {
        if (params == null) return;
        JobParameters job = params;
        params = null; active = null;
        handler.removeCallbacks(timeout);
        if (channel != null) { channel.close(); channel = null; }
        if (view != null) { view.destroy(); view = null; }
        record(this, state);
        if (finish) jobFinished(job, false);
    }
    @Override public boolean onStopJob(JobParameters job) {
        if (params != null && Objects.equals(params.getExtras().getString("token"), job.getExtras().getString("token"))) end("系统已中断", false);
        return false;
    }
    @Override public void onDestroy() { end("已中断", false); super.onDestroy(); }
}
