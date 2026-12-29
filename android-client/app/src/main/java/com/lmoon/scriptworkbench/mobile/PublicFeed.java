package com.lmoon.scriptworkbench.mobile;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.net.URL;
import java.nio.ByteBuffer;
import java.nio.charset.StandardCharsets;
import javax.net.ssl.HttpsURLConnection;

/** No script-controlled URLs, query parameters, headers, or request body. */
final class PublicFeed {
    static boolean allowed(String key) {
        return "rates".equals(key) || "countries".equals(key);
    }

    static String endpoint(String key) {
        if ("rates".equals(key)) return "https://api.frankfurter.dev/v1/latest?base=USD";
        if ("countries".equals(key)) return "https://date.nager.at/api/v3/AvailableCountries";
        throw new IllegalArgumentException("Unknown feed");
    }

    static String read(String key) throws IOException {
        HttpsURLConnection connection = (HttpsURLConnection) new URL(endpoint(key)).openConnection();
        try {
            connection.setInstanceFollowRedirects(false);
            connection.setUseCaches(false);
            connection.setConnectTimeout(8000);
            connection.setReadTimeout(8000);
            connection.setRequestProperty("Accept", "application/json");
            connection.setRequestProperty("User-Agent", "ScriptWorkbench/0.7");
            if (connection.getResponseCode() != 200) throw new IOException("HTTP status");
            try (InputStream input = connection.getInputStream()) { return bounded(input); }
        } finally { connection.disconnect(); }
    }

    static String bounded(InputStream input) throws IOException {
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        byte[] chunk = new byte[4096];
        long start = System.nanoTime();
        int length;
        while ((length = input.read(chunk)) != -1) {
            if (out.size() + length > 262144 || System.nanoTime() - start > 12000000000L)
                throw new IOException("Read limit");
            out.write(chunk, 0, length);
        }
        return StandardCharsets.UTF_8.newDecoder().decode(ByteBuffer.wrap(out.toByteArray())).toString();
    }
}
