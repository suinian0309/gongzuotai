package com.kejicode.studio;

import java.io.IOException;
import java.io.InputStream;
import java.util.Arrays;
import java.util.LinkedHashSet;
import java.util.Locale;
import java.util.Set;

/** File chooser restrictions, shared by Studio's local document and image inputs.
 * Provider metadata is advisory: inspect the stream within bounded memory. */
final class StudioFilePolicy {
    static final int IMAGE_MAX=20*1024*1024;
    static final int DOCUMENT_MAX=30*1024*1024;
    static final int MULTI_MAX=4;
    private StudioFilePolicy() {}

    static Set<String> accepted(String[] types) {
        Set<String> result=new LinkedHashSet<>();
        if(types==null)return result;
        for(String accepts:types){
            if(accepts==null)continue;
            for(String raw:accepts.split(",")){
                String accept=raw.trim().toLowerCase(Locale.ROOT);
                switch(accept){
                    case "image/*": result.addAll(Arrays.asList("image/png","image/jpeg","image/webp"));break;
                    case "image/png":case ".png": result.add("image/png");break;
                    case "image/jpeg":case ".jpg":case ".jpeg": result.add("image/jpeg");break;
                    case "image/webp":case ".webp": result.add("image/webp");break;
                    case "application/json":case ".json": result.add("application/json");break;
                    case "text/csv":case ".csv": result.add("text/csv");break;
                    case "text/plain": result.add("text/plain");break;
                    default:break;
                }
            }
        }
        return result;
    }

    static void validateCount(int size,boolean multiple) throws IOException {
        if(size<1||size>(multiple?MULTI_MAX:1))throw new IOException("invalid selection count");
    }

    static String selectedMime(Set<String> allowed,String type,String name) throws IOException {
        String actual=type==null?"":type.toLowerCase(Locale.ROOT).split(";",2)[0].trim();
        // SAF providers sometimes label documents as text/plain or application/octet-stream.
        // Only known extensions may resolve those generic MIME types. Do not reinterpret other types.
        String lower=name==null?"":name.toLowerCase(Locale.ROOT);
        boolean generic=actual.isEmpty()||actual.equals("application/octet-stream")||actual.equals("text/plain");
        if(generic&&lower.endsWith(".json")&&allowed.contains("application/json"))return "application/json";
        if(generic&&lower.endsWith(".csv")&&allowed.contains("text/csv"))return "text/csv";
        if(allowed.contains(actual))return actual;
        throw new IOException("unexpected file type");
    }

    static void inspect(InputStream in,String mime,long reportedLength) throws IOException {
        if(in==null)throw new IOException("missing stream");
        int limit=mime.startsWith("image/")?IMAGE_MAX:DOCUMENT_MAX;
        if(reportedLength==0||reportedLength>limit)throw new IOException("size outside allowed range");
        byte[] buf=new byte[16384],head=new byte[12];
        int total=0,headSize=0;
        for(int n;(n=in.read(buf))!=-1;){
            if(Thread.currentThread().isInterrupted())throw new IOException("file read canceled");
            if(n==0)throw new IOException("no file data");
            if(n>limit-total)throw new IOException("file too large");
            int take=Math.min(n,head.length-headSize);
            System.arraycopy(buf,0,head,headSize,take);headSize+=take;total+=n;
        }
        if(total==0)throw new IOException("empty file");
        if(mime.equals("image/png")){
            if(headSize<8||(head[0]&255)!=137||head[1]!=80||head[2]!=78||head[3]!=71||
                head[4]!=13||head[5]!=10||head[6]!=26||head[7]!=10)throw new IOException("invalid image format");
        }else if(mime.equals("image/jpeg")){
            if(headSize<3||(head[0]&255)!=255||(head[1]&255)!=216||(head[2]&255)!=255)throw new IOException("invalid image format");
        }else if(mime.equals("image/webp")){
            if(headSize<12||head[0]!='R'||head[1]!='I'||head[2]!='F'||head[3]!='F'||
                head[8]!='W'||head[9]!='E'||head[10]!='B'||head[11]!='P')throw new IOException("invalid image format");
        }else if(!Arrays.asList("application/json","text/plain","text/csv").contains(mime)){
            throw new IOException("unsupported file type");
        }
        // JSON/CSV schema validation belongs to the specific editor after explicit user import.
    }
}
