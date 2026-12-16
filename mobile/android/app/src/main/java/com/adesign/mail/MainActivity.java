package com.adesign.mail;

import android.app.DownloadManager;
import android.content.ContentValues;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Environment;
import android.provider.MediaStore;
import android.util.Base64;
import android.webkit.CookieManager;
import android.webkit.JavascriptInterface;
import android.webkit.URLUtil;
import android.webkit.WebView;
import android.widget.Toast;
import androidx.activity.EdgeToEdge;
import com.getcapacitor.BridgeActivity;
import java.io.File;
import java.io.FileOutputStream;
import java.io.OutputStream;

/**
 * ADesign Mail: mail.adesign.do inside a native window. Capacitor loads the
 * site and its plugins; this class adds what a WebView does not do by itself:
 * saving downloads (attachments, exports) to the phone's Downloads folder.
 */
public class MainActivity extends BridgeActivity {

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        EdgeToEdge.enable(this);

        WebView webView = getBridge().getWebView();
        webView.getSettings().setSupportZoom(false);
        webView.addJavascriptInterface(new BlobSaver(), "ADesignMailDownloads");

        webView.setDownloadListener((url, userAgent, contentDisposition, mimeType, contentLength) -> {
            String fileName = URLUtil.guessFileName(url, contentDisposition, mimeType);
            if (url.startsWith("blob:")) {
                // A file the page built itself (an export, a backup): read it in the page and hand it over as Base64.
                String script = "(async()=>{try{const r=await fetch(" + jsString(url) + ");const b=await r.blob();"
                        + "const d=await new Promise((ok,no)=>{const f=new FileReader();f.onload=()=>ok(f.result);f.onerror=no;f.readAsDataURL(b);});"
                        + "ADesignMailDownloads.save(" + jsString(fileName) + ",b.type||" + jsString(mimeType) + ",String(d).split(',')[1]);"
                        + "}catch(e){ADesignMailDownloads.failed();}})()";
                webView.post(() -> webView.evaluateJavascript(script, null));
                return;
            }
            if (url.startsWith("data:")) {
                int comma = url.indexOf(',');
                if (comma > 0 && url.substring(0, comma).contains(";base64")) {
                    new BlobSaver().save(fileName, mimeType, url.substring(comma + 1));
                }
                return;
            }
            DownloadManager.Request request = new DownloadManager.Request(Uri.parse(url));
            String cookies = CookieManager.getInstance().getCookie(url);
            if (cookies != null) request.addRequestHeader("Cookie", cookies);
            request.addRequestHeader("User-Agent", userAgent);
            request.setMimeType(mimeType);
            request.setTitle(fileName);
            request.setNotificationVisibility(DownloadManager.Request.VISIBILITY_VISIBLE_NOTIFY_COMPLETED);
            request.setDestinationInExternalPublicDir(Environment.DIRECTORY_DOWNLOADS, fileName);
            DownloadManager manager = (DownloadManager) getSystemService(DOWNLOAD_SERVICE);
            if (manager != null) {
                manager.enqueue(request);
                Toast.makeText(this, getString(R.string.download_started, fileName), Toast.LENGTH_SHORT).show();
            }
        });
    }

    private static String jsString(String value) {
        return "'" + value.replace("\\", "\\\\").replace("'", "\\'").replace("\n", "\\n") + "'";
    }

    /** Writes a Base64 file from the page into Downloads. */
    private class BlobSaver {
        @JavascriptInterface
        public void save(String fileName, String mimeType, String base64) {
            try {
                byte[] bytes = Base64.decode(base64, Base64.DEFAULT);
                String type = mimeType == null || mimeType.isEmpty() ? "application/octet-stream" : mimeType;
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                    ContentValues values = new ContentValues();
                    values.put(MediaStore.MediaColumns.DISPLAY_NAME, fileName);
                    values.put(MediaStore.MediaColumns.MIME_TYPE, type);
                    values.put(MediaStore.MediaColumns.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS);
                    Uri uri = getContentResolver().insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values);
                    if (uri == null) throw new IllegalStateException("No Downloads folder");
                    try (OutputStream out = getContentResolver().openOutputStream(uri)) {
                        if (out == null) throw new IllegalStateException("Cannot write");
                        out.write(bytes);
                    }
                } else {
                    File folder = Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOWNLOADS);
                    folder.mkdirs();
                    try (OutputStream out = new FileOutputStream(new File(folder, fileName))) {
                        out.write(bytes);
                    }
                }
                runOnUiThread(() -> Toast.makeText(MainActivity.this, getString(R.string.download_saved, fileName), Toast.LENGTH_SHORT).show());
            } catch (Exception error) {
                failed();
            }
        }

        @JavascriptInterface
        public void failed() {
            runOnUiThread(() -> Toast.makeText(MainActivity.this, R.string.download_failed, Toast.LENGTH_LONG).show());
        }
    }
}
