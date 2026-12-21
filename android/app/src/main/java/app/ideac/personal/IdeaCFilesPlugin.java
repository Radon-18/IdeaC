package app.ideac.personal;

import android.app.Activity;
import android.content.Intent;
import android.content.ClipData;
import android.util.Base64;
import androidx.core.content.FileProvider;
import androidx.activity.result.ActivityResult;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.OutputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.nio.charset.StandardCharsets;

/** Writes only to the document the user explicitly picks. No storage permission. */
@CapacitorPlugin(name = "IdeaCFiles")
public class IdeaCFilesPlugin extends Plugin {
    private byte[] ideaBytes(PluginCall call) {
        String name = call.getString("name", ""), mime = call.getString("mime", ""), encoded = call.getString("base64", "");
        if (name.length()>170 || name.startsWith(".") || name.matches(".*[<>:\"/\\\\|?*\\p{Cntrl}].*") || !name.matches(".+\\.(zip|html|docx)") ||
            !(name.endsWith(".zip") ? mime.equals("application/zip") : name.endsWith(".docx") ? mime.equals("application/vnd.openxmlformats-officedocument.wordprocessingml.document") : mime.equals("text/html")) ||
            encoded.isEmpty() || encoded.length() > 28000000) throw new IllegalArgumentException("Invalid export");
        return Base64.decode(encoded, Base64.DEFAULT);
    }

    @PluginMethod
    public void saveIdea(PluginCall call) {
        try {
            ideaBytes(call);
            Intent intent = new Intent(Intent.ACTION_CREATE_DOCUMENT);
            intent.addCategory(Intent.CATEGORY_OPENABLE);
            intent.setType(call.getString("mime"));
            intent.putExtra(Intent.EXTRA_TITLE, call.getString("name"));
            startActivityForResult(call, intent, "ideaCreated");
        } catch (Exception error) { call.reject("无法准备文件，请减少选择后重试"); }
    }

    @ActivityCallback
    private void ideaCreated(PluginCall call, ActivityResult result) {
        if (call == null) return;
        if (result.getResultCode() != Activity.RESULT_OK || result.getData() == null || result.getData().getData() == null) {
            JSObject response = new JSObject(); response.put("saved", false); call.resolve(response); return;
        }
        try (OutputStream stream = getContext().getContentResolver().openOutputStream(result.getData().getData(), "wt")) {
            if (stream == null) throw new java.io.IOException("No output stream");
            stream.write(ideaBytes(call));
            JSObject response = new JSObject(); response.put("saved", true); call.resolve(response);
        } catch (Exception error) { call.reject("无法保存文件，请重新选择位置"); }
    }

    @PluginMethod
    public void shareIdea(PluginCall call) {
        try {
            byte[] data = ideaBytes(call);
            File directory = new File(getContext().getCacheDir(), "idea-exports");
            if (!directory.isDirectory() && !directory.mkdirs()) throw new java.io.IOException("Export directory");
            File[] previous = directory.listFiles();
            if (previous != null) for (File old : previous) {
                if (old.isFile() && old.lastModified() < System.currentTimeMillis() - 86400000L) old.delete();
                if (old.isDirectory() && old.getName().startsWith("export-") && old.lastModified() < System.currentTimeMillis() - 86400000L) {
                    File[] contents = old.listFiles(); if (contents != null) for (File child : contents) if (child.isFile()) child.delete();
                    old.delete();
                }
            }
            String exportName = call.getString("name", "");
            File shareDirectory = new File(directory,"export-"+java.util.UUID.randomUUID());
            if (!shareDirectory.mkdir()) throw new java.io.IOException("Share directory");
            File file = new File(shareDirectory,exportName);
            try (FileOutputStream stream = new FileOutputStream(file)) { stream.write(data); }
            android.net.Uri uri = FileProvider.getUriForFile(getContext(), getContext().getPackageName() + ".fileprovider", file);
            Intent send = new Intent(Intent.ACTION_SEND);
            send.setType(call.getString("mime")); send.putExtra(Intent.EXTRA_STREAM, uri);
            send.setClipData(ClipData.newRawUri("IdeaC 想法分享", uri));
            send.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
            getActivity().startActivity(Intent.createChooser(send, "分享想法"));
            JSObject response = new JSObject(); response.put("opened", true); call.resolve(response);
        } catch (Exception error) { call.reject("无法打开系统分享，请先保存文件后分享"); }
    }

    @PluginMethod
    public void saveBackup(PluginCall call) {
        String content = call.getString("content");
        if (content == null || content.length() > 50000000) {
            call.reject("备份为空或过大"); return;
        }
        Intent intent = new Intent(Intent.ACTION_CREATE_DOCUMENT);
        intent.addCategory(Intent.CATEGORY_OPENABLE);
        intent.setType("application/json");
        intent.putExtra(Intent.EXTRA_TITLE, "ideac-" + new java.text.SimpleDateFormat("yyyy-MM-dd", java.util.Locale.US).format(new java.util.Date()) + ".json");
        startActivityForResult(call, intent, "backupCreated");
    }

    @ActivityCallback
    private void backupCreated(PluginCall call, ActivityResult result) {
        if (call == null) return;
        if (result.getResultCode() != Activity.RESULT_OK || result.getData() == null || result.getData().getData() == null) {
            JSObject response = new JSObject(); response.put("saved", false); call.resolve(response); return;
        }
        try (OutputStream stream = getContext().getContentResolver().openOutputStream(result.getData().getData(), "wt")) {
            if (stream == null) throw new java.io.IOException("No output stream");
            stream.write(call.getString("content", "").getBytes(StandardCharsets.UTF_8));
            JSObject response = new JSObject(); response.put("saved", true); call.resolve(response);
        } catch (Exception error) { call.reject("无法写入所选位置，请重新导出备份"); }
    }
}
