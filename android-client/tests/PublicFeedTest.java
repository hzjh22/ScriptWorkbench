package com.lmoon.scriptworkbench.mobile;
import java.io.*;
public class PublicFeedTest {
    public static void main(String[] args) throws Exception {
        if (PublicFeed.allowed("https://example.com") || PublicFeed.allowed("rates?x=1")) throw new AssertionError();
        for (byte[] bytes : new byte[][]{new byte[262145], new byte[]{(byte)0xff}}) {
            try { PublicFeed.bounded(new ByteArrayInputStream(bytes)); throw new AssertionError(); }
            catch (IOException expected) { }
        }
        if (PublicFeed.bounded(new ByteArrayInputStream(new byte[262144])).length()!=262144) throw new AssertionError();
        System.out.println("PASS: fixed API keys, 256 KiB boundary, invalid UTF-8");
        if (args.length>0 && args[0].equals("--live")) {
            for (String key : new String[]{"rates", "countries"}) {
                String json=PublicFeed.read(key);
                if (!json.contains(key.equals("rates")?"\"rates\"":"\"countryCode\"")) throw new AssertionError();
                System.out.println("PASS: HTTPS "+key+" ("+json.length()+" chars)");
            }
        }
    }
}
