package com.agm.cockpit;

import android.app.Activity;
import android.content.Intent;
import android.content.SharedPreferences;
import android.net.Uri;
import android.util.Log;

import androidx.activity.result.ActivityResult;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileNotFoundException;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.UUID;
import java.util.concurrent.TimeUnit;

@CapacitorPlugin(name = "AgmDataExport")
public class AgmDataExportPlugin extends Plugin {
    private static final String TAG = "AgmDataExportPlugin";
    private static final String CALLBACK = "onCreateDocumentResult";
    private static final String PREFS = "agm_data_export_operations";
    private static final String OP_PREFIX = "operation_";
    private static final long OPERATION_TTL_MS = TimeUnit.HOURS.toMillis(24);

    @com.getcapacitor.PluginMethod
    public void prepareJson(PluginCall call) {
        trace("PREPARE_START", "OK", -1);
        try {
            cleanupExpiredOperations();
        } catch (Exception error) {
            trace("CACHE_DIRECTORY", "FAILED_" + error.getClass().getSimpleName(), -1);
            call.reject("Spațiul privat de export nu este disponibil.", "AGM_EXPORT_CACHE_DIRECTORY_FAILED");
            return;
        }
        String content = call.getString("content", "");
        String expectedDigest = call.getString("expectedSha256", "").trim().toLowerCase();
        if (content.trim().isEmpty()) {
            trace("PREPARE_VALIDATE", "EMPTY", 0);
            call.reject("Exportul AGM este gol.", "AGM_EXPORT_EMPTY");
            return;
        }
        if (expectedDigest.isEmpty()) {
            trace("PREPARE_VALIDATE", "HASH_MISSING", content.length());
            call.reject("Exportul AGM nu are hash de integritate.", "AGM_EXPORT_HASH_MISSING");
            return;
        }
        byte[] bytes = content.getBytes(StandardCharsets.UTF_8);
        String digest = sha256(bytes);
        if (!expectedDigest.equals(digest)) {
            trace("PREPARE_VALIDATE", "HASH_MISMATCH", bytes.length);
            call.reject("Exportul AGM nu corespunde hash-ului de integritate.", "AGM_EXPORT_HASH_MISMATCH");
            return;
        }

        String operationId = UUID.randomUUID().toString().replace("-", "");
        File operationFile = null;
        try {
            operationFile = operationFile(operationId);
            try (FileOutputStream output = new FileOutputStream(operationFile)) {
            trace("CACHE_WRITE_START", "OK", bytes.length);
            output.write(bytes);
            output.flush();
            output.getFD().sync();
            }
            if (!operationFile.setReadable(true, true) || !operationFile.setWritable(true, true)) {
                throw new IllegalStateException("AGM_EXPORT_CACHE_FILE_PERMISSIONS_FAILED");
            }
            trace("CACHE_PERMISSIONS", "OWNER_ONLY", bytes.length);
            persistOperation(operationId, System.currentTimeMillis());
            byte[] persisted = readAll(operationFile);
            if (persisted.length != bytes.length || !sha256(persisted).equals(digest)) {
                trace("CACHE_VERIFY", "FAILED", persisted.length);
                forgetOperation(operationId);
                operationFile.delete();
                call.reject("Exportul AGM temporar nu a trecut verificarea.", "AGM_EXPORT_PREPARE_VERIFY_FAILED");
                return;
            }
            trace("CACHE_VERIFY", "OK", persisted.length);
        } catch (Exception error) {
            trace("CACHE_WRITE", "FAILED_" + error.getClass().getSimpleName(), bytes.length);
            forgetOperation(operationId);
            if (operationFile != null) operationFile.delete();
            String code = error instanceof FileNotFoundException
                    ? "AGM_EXPORT_CACHE_FILE_CREATE_FAILED"
                    : "AGM_EXPORT_CACHE_WRITE_FAILED";
            call.reject("Exportul AGM nu a putut fi pregatit.", code, error);
            return;
        }

        JSObject prepared = new JSObject();
        prepared.put("status", "PREPARED");
        prepared.put("operationId", operationId);
        prepared.put("sha256", digest);
        prepared.put("bytes", bytes.length);
        trace("PREPARE_RESULT", "OK", bytes.length);
        call.resolve(prepared);
    }

    @com.getcapacitor.PluginMethod
    public void savePreparedJson(PluginCall call) {
        trace("SAVE_PREPARED_START", "OK", -1);
        try {
            cleanupExpiredOperations();
        } catch (Exception error) {
            trace("CACHE_DIRECTORY", "FAILED_" + error.getClass().getSimpleName(), -1);
            call.reject("Spațiul privat de export nu este disponibil.", "AGM_EXPORT_CACHE_DIRECTORY_FAILED");
            return;
        }
        String operationId = call.getString("operationId", "").trim();
        String fileName = call.getString("fileName", "agm-local-data.json").trim();
        if (!isSafeOperationId(operationId)) {
            trace("SAVE_PREPARED_VALIDATE", "OPERATION_INVALID", -1);
            call.reject("OperaÈ›iunea de export nu este validÄƒ.", "AGM_EXPORT_OPERATION_INVALID");
            return;
        }
        if (!operationExists(operationId)) {
            trace("SAVE_PREPARED_VALIDATE", "OPERATION_MISSING", -1);
            call.reject("Exportul AGM temporar nu mai este disponibil.", "AGM_EXPORT_OPERATION_MISSING");
            return;
        }
        Intent intent = new Intent(Intent.ACTION_CREATE_DOCUMENT);
        intent.addCategory(Intent.CATEGORY_OPENABLE);
        intent.setType("application/json");
        intent.putExtra(Intent.EXTRA_TITLE, sanitizeFileName(fileName));
        trace("SELECTOR_LAUNCH", "OK", -1);
        startActivityForResult(call, intent, CALLBACK);
    }

    @ActivityCallback
    private void onCreateDocumentResult(PluginCall call, ActivityResult result) {
        trace("SELECTOR_CALLBACK", result.getResultCode() == Activity.RESULT_OK ? "OK" : "CANCELLED", -1);
        String operationId = call.getString("operationId", "").trim();
        if (!isSafeOperationId(operationId) || !operationExists(operationId)) {
            trace("CALLBACK_VALIDATE", "OPERATION_MISSING", -1);
            call.reject("Exportul AGM temporar nu mai este disponibil.", "AGM_EXPORT_OPERATION_MISSING");
            return;
        }
        if (result.getResultCode() != Activity.RESULT_OK || result.getData() == null || result.getData().getData() == null) {
            JSObject cancelled = new JSObject();
            cancelled.put("status", "CANCELLED");
            call.resolve(cancelled);
            return;
        }

        Uri destination = result.getData().getData();
        File source = operationFile(operationId);
        try {
            byte[] bytes = readAll(source);
            trace("CACHE_READ", "OK", bytes.length);
            if (bytes.length == 0) {
                trace("CACHE_READ", "EMPTY", 0);
                call.reject("Exportul AGM temporar este gol.", "AGM_EXPORT_EMPTY");
                return;
            }
            String digest = sha256(bytes);
            trace("URI_WRITE_START", "OK", bytes.length);
            try (OutputStream output = getContext().getContentResolver().openOutputStream(destination, "w")) {
                if (output == null) throw new IllegalStateException("URI-ul de salvare nu poate fi deschis.");
                output.write(bytes);
                output.flush();
            }
            trace("URI_WRITE", "OK", bytes.length);
            byte[] persisted = readAll(destination);
            String persistedDigest = sha256(persisted);
            if (persisted.length != bytes.length || !persistedDigest.equals(digest)) {
                trace("URI_VERIFY", "FAILED", persisted.length);
                call.reject("Exportul AGM nu corespunde dupa recitire.", "AGM_EXPORT_VERIFY_FAILED");
                return;
            }
            trace("URI_VERIFY", "OK", persisted.length);
            forgetOperation(operationId);
            if (!source.delete() && source.exists()) {
                call.reject("Exportul AGM a fost salvat, dar temporarul nu a putut fi curatat.", "AGM_EXPORT_CLEANUP_FAILED");
                return;
            }
            JSObject saved = new JSObject();
            saved.put("status", "SAVED");
            saved.put("sha256", digest);
            saved.put("bytes", bytes.length);
            saved.put("uri", destination.toString());
            trace("EXPORT_COMPLETE", "OK", bytes.length);
            call.resolve(saved);
        } catch (Exception error) {
            trace("URI_WRITE", "FAILED_" + error.getClass().getSimpleName(), -1);
            call.reject("Exportul AGM nu a putut fi salvat sau verificat.", "AGM_EXPORT_WRITE_FAILED", error);
        }
    }

    private void trace(String stage, String code, long bytes) {
        Log.i(TAG, "[AGM_EXPORT_TRACE] stage=" + stage + " code=" + code + " bytes=" + bytes);
    }

    private File operationDirectory() {
        File cacheRoot = getContext().getCacheDir();
        if (cacheRoot == null) throw new IllegalStateException("AGM_EXPORT_CACHE_ROOT_UNAVAILABLE");
        File directory = new File(cacheRoot, "agm-export");
        if (directory.exists()) {
            if (!directory.isDirectory()) throw new IllegalStateException("AGM_EXPORT_CACHE_NOT_DIRECTORY");
        } else if (!directory.mkdirs() && !directory.isDirectory()) {
            throw new IllegalStateException("AGM_EXPORT_CACHE_DIRECTORY_CREATE_FAILED");
        }
        if (!directory.canWrite()) throw new IllegalStateException("AGM_EXPORT_CACHE_NOT_WRITABLE");
        trace("CACHE_DIRECTORY", "READY", -1);
        return directory;
    }

    private File operationFile(String operationId) {
        return new File(operationDirectory(), operationId + ".json");
    }

    private SharedPreferences operationPrefs() {
        return getContext().getSharedPreferences(PREFS, 0);
    }

    private void persistOperation(String operationId, long createdAt) {
        operationPrefs().edit().putLong(OP_PREFIX + operationId, createdAt).apply();
    }

    private void forgetOperation(String operationId) {
        operationPrefs().edit().remove(OP_PREFIX + operationId).apply();
    }

    private boolean operationExists(String operationId) {
        return operationPrefs().contains(OP_PREFIX + operationId) && operationFile(operationId).isFile();
    }

    private void cleanupExpiredOperations() {
        long cutoff = System.currentTimeMillis() - OPERATION_TTL_MS;
        SharedPreferences prefs = operationPrefs();
        for (String key : prefs.getAll().keySet()) {
            if (!key.startsWith(OP_PREFIX)) continue;
            long createdAt = prefs.getLong(key, 0L);
            if (createdAt <= cutoff) {
                String operationId = key.substring(OP_PREFIX.length());
                operationFile(operationId).delete();
                prefs.edit().remove(key).apply();
            }
        }
    }

    private boolean isSafeOperationId(String value) {
        return value.matches("[a-f0-9]{32}");
    }

    private String sanitizeFileName(String value) {
        String safe = value.replaceAll("[^A-Za-z0-9._-]", "_");
        return safe.isEmpty() ? "agm-local-data.json" : safe;
    }

    private String sha256(byte[] bytes) {
        try {
            byte[] digest = MessageDigest.getInstance("SHA-256").digest(bytes);
            StringBuilder result = new StringBuilder(digest.length * 2);
            for (byte item : digest) result.append(String.format("%02x", item));
            return result.toString();
        } catch (Exception error) {
            throw new IllegalStateException("SHA-256 indisponibil.", error);
        }
    }

    private byte[] readAll(File source) throws Exception {
        try (InputStream input = new FileInputStream(source)) {
            return readAll(input);
        }
    }

    private byte[] readAll(Uri source) throws Exception {
        try (InputStream input = getContext().getContentResolver().openInputStream(source)) {
            if (input == null) throw new IllegalStateException("URI-ul salvat nu poate fi recitit.");
            return readAll(input);
        }
    }

    private byte[] readAll(InputStream input) throws Exception {
        try (ByteArrayOutputStream output = new ByteArrayOutputStream()) {
            byte[] buffer = new byte[8192];
            int count;
            while ((count = input.read(buffer)) != -1) output.write(buffer, 0, count);
            return output.toByteArray();
        }
    }
}
