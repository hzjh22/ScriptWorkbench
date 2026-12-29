package com.lmoon.scriptworkbench.mobile;

import android.app.Activity;
import android.app.AlertDialog;
import android.content.Intent;
import android.graphics.Color;
import android.net.Uri;
import android.os.Bundle;
import android.webkit.*;
import java.io.*;
import java.nio.charset.StandardCharsets;
import java.util.Collections;
import org.json.JSONObject;
import org.json.JSONException;

/** An offline, fixed-origin client. The interpreter has no Android JavaScript bridge. */
public final class MainActivity extends Activity {
    private static final String HOST = "appassets.androidplatform.net";
    private static final int PICK = 20;
    private static final int SAVE = 21;
    private static final String ORIGIN = "https://" + HOST;
    private WebMessagePort exportPort, jobPort;
    private boolean readingFeed;
    private byte[] pendingWrite;
    private ValueCallback<Uri[]> picker;
    private WebView web;

    @Override public void onCreate(Bundle state) {
        super.onCreate(state);
        web = new WebView(this);
        web.setBackgroundColor(Color.rgb(18,35,55));
        setContentView(web);
        getWindow().getDecorView().setOnApplyWindowInsetsListener((v, insets) -> {
            v.setPadding(insets.getSystemWindowInsetLeft(), insets.getSystemWindowInsetTop(),
                insets.getSystemWindowInsetRight(), insets.getSystemWindowInsetBottom());
            return insets.consumeSystemWindowInsets();
        });
        getWindow().getDecorView().requestApplyInsets();
        WebSettings settings = web.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(false);
        settings.setBlockNetworkLoads(true);
        web.setWebViewClient(new WebViewClient() {
            @Override public void onPageFinished(WebView view, String url) {
                if (!(ORIGIN + "/index.html").equals(url)) return;
                if (exportPort != null) exportPort.close();
                WebMessagePort[] ports = view.createWebMessageChannel();
                exportPort = ports[0];
                exportPort.setWebMessageCallback(new WebMessagePort.WebMessageCallback() {
                    @Override public void onMessage(WebMessagePort port, WebMessage message) {
                        if (port != exportPort) return;
                        String request = message.getData();
                        if (request != null && request.startsWith("feed:")) requestFeed(port, request.substring(5));
                        else requestSave(request);
                    }
                });
                if (jobPort != null) jobPort.close();
                WebMessagePort[] jobs = view.createWebMessageChannel();
                jobPort = jobs[0];
                jobPort.setWebMessageCallback(new WebMessagePort.WebMessageCallback() {
                    @Override public void onMessage(WebMessagePort port, WebMessage message) {
                        String data = message.getData();
                        if (port == jobPort && data != null && data.startsWith("job:")) jobAction(port, data.substring(4));
                    }
                });
                view.postWebMessage(new WebMessage("workbench-export", new WebMessagePort[]{ports[1], jobs[1]}), Uri.parse(ORIGIN));
            }
            @Override public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) { return true; }
            @Override public WebResourceResponse shouldInterceptRequest(WebView v, WebResourceRequest request) {
                Uri uri = request.getUrl();
                String path = uri.getPath();
                if ("https".equals(uri.getScheme()) && HOST.equals(uri.getAuthority()) && path != null &&
                        path.matches("/(python/)?[A-Za-z0-9._-]+") && !path.contains("..")) {
                    String mime = path.endsWith(".html") ? "text/html" : path.endsWith(".js") ? "application/javascript" :
                        path.endsWith(".css") ? "text/css" : path.endsWith(".wasm") ? "application/wasm" :
                        path.endsWith(".json") ? "application/json" : "application/octet-stream";
                    try {
                        InputStream data = getAssets().open(path.substring(1));
                        return new WebResourceResponse(mime, path.endsWith(".wasm") || path.endsWith(".zip") ? null : "UTF-8",
                            200, "OK", path.equals("/runner.js") ? Collections.singletonMap("Content-Security-Policy",
                                "default-src 'none'; script-src 'self' 'wasm-unsafe-eval'; connect-src 'self'; worker-src 'none'") :
                                Collections.singletonMap("Cache-Control", "no-store"), data);
                    } catch (IOException ignored) { }
                }
                return new WebResourceResponse("text/plain", "UTF-8", 404, "Not Found", null, new ByteArrayInputStream(new byte[0]));
            }
        });
        web.setWebChromeClient(new WebChromeClient() {
            @Override public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> cb, FileChooserParams params) {
                if (picker != null) picker.onReceiveValue(null);
                picker = cb;
                Intent intent = new Intent(Intent.ACTION_OPEN_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType("*/*");
                try { startActivityForResult(intent, PICK); }
                catch (android.content.ActivityNotFoundException ex) { picker = null; cb.onReceiveValue(null); }
                return true;
            }
        });
        web.loadUrl(ORIGIN + "/index.html");
    }

    private void jobAction(WebMessagePort port, String action) {
        if (port != jobPort || isFinishing()) return;
        if (action.equals("status")) {
            port.postMessage(new WebMessage("job:" + OfflineJob.status(this))); return;
        }
        try {
            boolean cancel = action.equals("cancel");
            JSONObject task = cancel ? null : new JSONObject(action);
            int minutes = cancel ? 0 : task.getInt("minutes");
            String description = cancel ? "将停止或取消当前后台任务。" :
                task.getString("name") + "\n\n" + (minutes == 0 ? "尽快运行" : "最早在 " + minutes + " 分钟后运行") +
                "\n\n" + "只运行此刻的副本一次。无参数、离线、最多 60 秒，仅记录状态。修改原脚本不改变副本。系统可能延迟或中断。";
            new AlertDialog.Builder(this).setTitle(cancel ? "取消后台任务？" : "确认后台运行？")
                .setMessage(description)
                .setNegativeButton("返回", (d,i) -> jobAction(port, "status"))
                .setOnCancelListener(d -> jobAction(port, "status"))
                .setPositiveButton(cancel ? "取消任务" : "确认安排", (d,i) -> {
                    if (port != jobPort) return;
                    if (cancel) OfflineJob.cancel(this);
                    else if (!OfflineJob.schedule(this, task)) { port.postMessage(new WebMessage("job:error")); return; }
                    jobAction(port, "status");
                }).show();
        } catch (JSONException | RuntimeException e) { port.postMessage(new WebMessage("job:error")); }
    }

    private void requestFeed(WebMessagePort port, String key) {
        if (readingFeed || !PublicFeed.allowed(key) || isFinishing()) {
            port.postMessage(new WebMessage("feed:error")); return;
        }
        readingFeed = true;
        new AlertDialog.Builder(this).setTitle("本次联网读取并运行？")
            .setMessage(PublicFeed.endpoint(key) + "\n\n仅请求上述公开数据。服务方会看到你的网络地址，不会收到脚本、参数或输出。")
            .setNegativeButton("取消", (d, i) -> finishFeed(port, "cancel"))
            .setOnCancelListener(d -> finishFeed(port, "cancel"))
            .setPositiveButton("允许这一次", (d, i) -> new Thread(() -> {
                try {
                    String body = PublicFeed.read(key);
                    runOnUiThread(() -> finishFeed(port, "ok:" + body));
                } catch (IOException | RuntimeException ex) {
                    runOnUiThread(() -> finishFeed(port, "error"));
                }
            }, "public-feed").start()).show();
    }

    private void finishFeed(WebMessagePort port, String result) {
        readingFeed = false;
        if (port == exportPort) port.postMessage(new WebMessage("feed:" + result));
    }

    // Only the top-level local page receives the port, never the Python worker.
    // The user chooses a destination each time; scripts cannot specify a URI.
    private void requestSave(String request) {
        if (pendingWrite != null) return;
        try {
            JSONObject data = new JSONObject(request);
            String name = data.getString("name");
            boolean backup = name.endsWith(".json");
            if ((!backup && !name.endsWith(".py")) || name.length() > 120 ||
                    name.contains("/") || name.contains("\\")) {
                finishSave("error"); return;
            }
            pendingWrite = data.getString("text").getBytes(StandardCharsets.UTF_8);
            if (pendingWrite.length > (backup ? 16 * 1024 * 1024 : 524288)) {
                finishSave("error"); return;
            }
            Intent intent = new Intent(Intent.ACTION_CREATE_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE)
                .setType(backup ? "application/json" : "text/x-python").putExtra(Intent.EXTRA_TITLE, name);
            startActivityForResult(intent, SAVE);
        } catch (JSONException | RuntimeException ex) { finishSave("error"); }
    }

    private void finishSave(String result) {
        pendingWrite = null;
        if (exportPort != null) exportPort.postMessage(new WebMessage(result));
    }

    private void writeDocument(Uri uri) {
        final byte[] bytes = pendingWrite;
        new Thread(() -> {
            try (OutputStream out = getContentResolver().openOutputStream(uri, "wt")) {
                if (out == null) throw new IOException();
                out.write(bytes);
            } catch (IOException | RuntimeException ex) {
                runOnUiThread(() -> finishSave("error")); return;
            }
            runOnUiThread(() -> finishSave("saved"));
        }, "document-export").start();
    }

    @Override protected void onActivityResult(int code, int result, Intent data) {
        super.onActivityResult(code, result, data);
        if (code == SAVE && pendingWrite != null) {
            Uri target = result == RESULT_OK && data != null ? data.getData() : null;
            if (target == null) finishSave("cancel");
            else if (!"content".equals(target.getScheme())) finishSave("error");
            else writeDocument(target);
            return;
        }
        if (code != PICK || picker == null) return;
        Uri uri = result == RESULT_OK && data != null ? data.getData() : null;
        picker.onReceiveValue(uri != null && "content".equals(uri.getScheme()) ? new Uri[]{uri} : null);
        picker = null;
    }
    @Override public void onBackPressed() {
        web.evaluateJavascript("window.goBack && window.goBack()", handled -> {
            if (!"true".equals(handled)) moveTaskToBack(true);
        });
    }
    @Override protected void onDestroy() {
        if (jobPort != null) { jobPort.close(); jobPort = null; }
        if (exportPort != null) { exportPort.close(); exportPort = null; }
        if (picker != null) picker.onReceiveValue(null);
        web.destroy();
        super.onDestroy();
    }
}
