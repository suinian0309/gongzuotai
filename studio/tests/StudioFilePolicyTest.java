package com.kejicode.studio;

import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.util.Set;

/** Standalone Java smoke; no Android device, personal contents, or external provider required. */
public final class StudioFilePolicyTest {
    interface Check {void run() throws IOException;}
    static int checks=0;
    static void yes(boolean value){
        if(!value)throw new AssertionError("unexpected policy value");checks++;
    }
    static void rejects(Check check){
        try{check.run();throw new AssertionError("expected rejection");}catch(IOException expected){checks++;}
    }
    static InputStream bytes(byte[] b){return new ByteArrayInputStream(b);}
    static InputStream unknownSize(int n){
        // Generates synthetic bytes lazily to exercise the streaming limit without an allocation.
        return new InputStream(){
            int remaining=n;
            public int read(){return remaining--<=0?-1:32;}
            public int read(byte[] b,int offset,int len){
                if(remaining==0)return -1;int next=Math.min(remaining,len);
                java.util.Arrays.fill(b,offset,offset+next,(byte)32);remaining-=next;return next;
            }
        };
    }
    public static void main(String[] args) throws IOException {
        Set<String> project=StudioFilePolicy.accepted(new String[]{".json,application/json"});
        yes(project.size()==1&&project.contains("application/json"));
        yes(StudioFilePolicy.selectedMime(project,"application/json","sample.studio.json").equals("application/json"));
        yes(StudioFilePolicy.selectedMime(project,"application/octet-stream","sample.studio.json").equals("application/json"));
        yes(StudioFilePolicy.selectedMime(project,"text/plain","sample.STUDIO.JSON").equals("application/json"));
        rejects(()->StudioFilePolicy.selectedMime(project,"text/html","sample.json"));
        rejects(()->StudioFilePolicy.selectedMime(project,"text/plain","sample.txt"));
        yes(StudioFilePolicy.accepted(new String[]{"image/*"}).containsAll(java.util.Arrays.asList("image/png","image/jpeg","image/webp")));
        yes(StudioFilePolicy.accepted(new String[]{"*/*",".exe","application/zip","text/html"}).isEmpty());
        StudioFilePolicy.validateCount(1,false);StudioFilePolicy.validateCount(4,true);checks+=2;
        rejects(()->StudioFilePolicy.validateCount(2,false));rejects(()->StudioFilePolicy.validateCount(0,true));rejects(()->StudioFilePolicy.validateCount(5,true));
        Set<String> gallery=StudioFilePolicy.accepted(new String[]{".json,.csv,application/json,text/csv,text/plain"});
        yes(StudioFilePolicy.selectedMime(gallery,"text/plain","gallery.csv").equals("text/csv"));
        yes(StudioFilePolicy.selectedMime(gallery,"text/plain","gallery.txt").equals("text/plain"));
        StudioFilePolicy.inspect(bytes("{}".getBytes("UTF-8")),"application/json",-1);checks++;
        StudioFilePolicy.inspect(bytes(new byte[]{(byte)137,80,78,71,13,10,26,10}),"image/png",8);checks++;
        StudioFilePolicy.inspect(bytes(new byte[]{(byte)255,(byte)216,(byte)255}),"image/jpeg",3);checks++;
        StudioFilePolicy.inspect(bytes("RIFF0000WEBP".getBytes("UTF-8")),"image/webp",12);checks++;
        rejects(()->StudioFilePolicy.inspect(bytes(new byte[]{1,2,3}),"image/png",-1));
        rejects(()->StudioFilePolicy.inspect(bytes(new byte[0]),"application/json",-1));
        rejects(()->StudioFilePolicy.inspect(null,"application/json",-1));
        rejects(()->StudioFilePolicy.inspect(bytes(new byte[]{32}),"application/json",StudioFilePolicy.DOCUMENT_MAX+1L));
        rejects(()->StudioFilePolicy.inspect(unknownSize(StudioFilePolicy.DOCUMENT_MAX+1),"application/json",1));
        rejects(()->StudioFilePolicy.inspect(unknownSize(StudioFilePolicy.IMAGE_MAX+1),"image/jpeg",-1));
        rejects(()->StudioFilePolicy.inspect(new InputStream(){public int read() throws IOException {throw new IOException("provider unavailable");}},"application/json",-1));
        Thread.currentThread().interrupt();
        try{rejects(()->StudioFilePolicy.inspect(bytes(new byte[]{32}),"application/json",-1));}
        finally{Thread.interrupted();}
        System.out.println("PASS: "+checks+" isolated Android file selection policy checks");
    }
}
