package com.kejicode.studio;

import android.app.Activity;
import android.os.Bundle;
import android.webkit.*;
import android.net.Uri;
import java.io.*;
import java.util.concurrent.*;
import javax.net.ssl.HttpsURLConnection;
import java.net.URL;
import org.json.JSONObject;

public final class StudioActivity extends Activity {
    private WebView web;
    private String base;
    private final ExecutorService worker = Executors.newSingleThreadExecutor();
    private static final String ORIGIN="https://appassets.androidplatform.net/";
    @Override public void onCreate(Bundle state) {
        super.onCreate(state);
        try (InputStream in=getAssets().open("endpoint.json")) {
            base=(String)new org.json.JSONTokener(new String(read(in,512),"UTF-8")).nextValue();
            if (!base.matches("https://[A-Za-z0-9.-]+/v1")) throw new IOException("Invalid endpoint");
        } catch(Exception e) {throw new IllegalStateException(e);}
        web=new WebView(this);
        android.widget.FrameLayout root=new android.widget.FrameLayout(this);
        root.setBackgroundColor(android.graphics.Color.WHITE);
        root.addView(web);
        setContentView(root);
        if(android.os.Build.VERSION.SDK_INT>=30){
            getWindow().setDecorFitsSystemWindows(false);
            getWindow().getInsetsController().setSystemBarsAppearance(
                android.view.WindowInsetsController.APPEARANCE_LIGHT_STATUS_BARS |
                android.view.WindowInsetsController.APPEARANCE_LIGHT_NAVIGATION_BARS,
                android.view.WindowInsetsController.APPEARANCE_LIGHT_STATUS_BARS |
                android.view.WindowInsetsController.APPEARANCE_LIGHT_NAVIGATION_BARS);
        }
        root.setOnApplyWindowInsetsListener((v,w)->{
            if(android.os.Build.VERSION.SDK_INT>=30){
                android.graphics.Insets safe=w.getInsets(android.view.WindowInsets.Type.systemBars()
                    | android.view.WindowInsets.Type.displayCutout() | android.view.WindowInsets.Type.ime());
                v.setPadding(safe.left,safe.top,safe.right,safe.bottom);
                return android.view.WindowInsets.CONSUMED;
            }
            v.setPadding(w.getSystemWindowInsetLeft(),w.getSystemWindowInsetTop(),w.getSystemWindowInsetRight(),w.getSystemWindowInsetBottom());
            return w;
        });
        WebSettings settings=web.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(false);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        web.setWebViewClient(new WebViewClient(){
            @Override public boolean shouldOverrideUrlLoading(WebView view,WebResourceRequest request){return true;}
            @Override public WebResourceResponse shouldInterceptRequest(WebView view,WebResourceRequest request){
                Uri u=request.getUrl();
                if(!u.toString().startsWith(ORIGIN))return null;
                String path=u.getPath().substring(1);
                if(path.equals("index.html")||path.matches("assets/[A-Za-z0-9_-]+[.](js|css)")){
                    try{
                        return new WebResourceResponse(path.endsWith(".js")?"application/javascript":path.endsWith(".css")?"text/css":"text/html","UTF-8",getAssets().open(path));
                    }catch(IOException e){return new WebResourceResponse("text/plain","UTF-8",null);}
                }
                return new WebResourceResponse("text/plain","UTF-8",null);
            }
        });
        web.setWebChromeClient(new WebChromeClient(){
            @Override public boolean onShowFileChooser(WebView view,ValueCallback<Uri[]> callback,FileChooserParams params){
                if (fileChooserCallback!=null) fileChooserCallback.onReceiveValue(null);
                fileChooserCallback=callback;
                android.content.Intent picker=new android.content.Intent(android.content.Intent.ACTION_OPEN_DOCUMENT);
                picker.addCategory(android.content.Intent.CATEGORY_OPENABLE);
                java.util.LinkedHashSet<String> mime=new java.util.LinkedHashSet<>();
                for(String accepts:params.getAcceptTypes()){
                    for(String raw:accepts.split(",")){
                        String accept=raw.trim().toLowerCase(java.util.Locale.ROOT);
                        if (accept.equals("image/*")) mime.addAll(java.util.Arrays.asList("image/png","image/jpeg","image/webp"));
                        else if (accept.equals("image/png") || accept.equals(".png")) mime.add("image/png");
                        else if (accept.equals("image/jpeg") || accept.equals(".jpg") || accept.equals(".jpeg")) mime.add("image/jpeg");
                        else if (accept.equals("image/webp") || accept.equals(".webp")) mime.add("image/webp");
                        else if (accept.equals("application/json") || accept.equals(".json")) mime.add("application/json");
                        else if (accept.equals("text/plain")) mime.add("text/plain");
                        else if (accept.equals("text/csv") || accept.equals(".csv")) mime.add("text/csv");
                    }
                }
                if (mime.isEmpty()){fileChooserCallback=null;callback.onReceiveValue(null);message("不支持此文件类型");return true;}
                picker.setType(mime.size()==1?mime.iterator().next():"*/*");
                picker.putExtra(android.content.Intent.EXTRA_MIME_TYPES,mime.toArray(new String[0]));
                picker.putExtra(android.content.Intent.EXTRA_ALLOW_MULTIPLE,params.getMode()==FileChooserParams.MODE_OPEN_MULTIPLE);
                try { startActivityForResult(picker,45); }
                catch(android.content.ActivityNotFoundException e){fileChooserCallback=null;callback.onReceiveValue(null);message("请安装系统文件管理器");}
                return true;
            }
        });
        web.addJavascriptInterface(new Bridge(),"StudioAndroid");
        web.loadUrl(ORIGIN+"index.html");
    }
    private static byte[] read(InputStream in,int limit) throws IOException {
        ByteArrayOutputStream out=new ByteArrayOutputStream();
        byte[] buf=new byte[16384];
        for(int n;(n=in.read(buf))!=-1;){
            if(out.size()+n>limit)throw new IOException("Response too large");
            out.write(buf,0,n);
        }
        return out.toByteArray();
    }
    private void reply(String error,String value){
        runOnUiThread(()->{
            if(!isDestroyed() && (ORIGIN+"index.html").equals(web.getUrl()))
                web.evaluateJavascript("window.studioReply("+JSONObject.quote(error)+",JSON.parse("+JSONObject.quote(value)+"))",null);
        });
    }
    private ValueCallback<Uri[]> fileChooserCallback;
    private String pending;
    private void message(String text){
        android.widget.Toast.makeText(this,text,android.widget.Toast.LENGTH_LONG).show();
    }
    @Override protected void onActivityResult(int code,int result,android.content.Intent data){
        super.onActivityResult(code,result,data);
        if(code==45){
            ValueCallback<Uri[]> callback=fileChooserCallback;
            fileChooserCallback=null;
            if(callback==null)return;
            if(result!=RESULT_OK || data==null){callback.onReceiveValue(null);return;}
            java.util.ArrayList<Uri> values=new java.util.ArrayList<>();
            android.content.ClipData selected=data.getClipData();
            if(selected!=null) {
                if(selected.getItemCount()>4){callback.onReceiveValue(null);message("最多选择 4 张参考图");return;}
                for(int i=0;i<selected.getItemCount();i++)values.add(selected.getItemAt(i).getUri());
            } else if(data.getData()!=null) values.add(data.getData());
            for(Uri uri:values) {
                if(uri==null || !"content".equals(uri.getScheme())) {callback.onReceiveValue(null);return;}
            }
            callback.onReceiveValue(values.isEmpty()?null:values.toArray(new Uri[0]));
            return;
        }
        if(code!=44)return;
        String encoded=pending;
        pending=null;
        if(result!=RESULT_OK || data==null || data.getData()==null || encoded==null)return;
        worker.execute(()->{
            try(OutputStream out=getContentResolver().openOutputStream(data.getData())){
                out.write(android.util.Base64.decode(encoded,android.util.Base64.DEFAULT));
            }catch(Exception e){runOnUiThread(()->message("保存失败，请检查存储权限与空间"));return;}
            runOnUiThread(()->message("已保存"));
        });
    }
    private static final int IMG_MAX=4*1024*1024, IMG_TOTAL_MAX=8*1024*1024;
    private static final java.util.Set<String> EDIT_FIELDS=new java.util.HashSet<>(java.util.Arrays.asList(
        "model","prompt","size","n","quality","response_format","background","output_format","output_compression","moderation","input_fidelity","complexity","user"));
    private static void writeText(ByteArrayOutputStream out,String s) throws IOException {
        out.write(s.getBytes("UTF-8"));
    }
    private static String extension(String type,byte[] data) throws IOException {
        if ("image/png".equals(type) && data.length>=8 &&
            (data[0]&255)==137 && data[1]==80 && data[2]==78 && data[3]==71 &&
            data[4]==13 && data[5]==10 && data[6]==26 && data[7]==10) return "png";
        if ("image/jpeg".equals(type) && data.length>=3 &&
            (data[0]&255)==255 && (data[1]&255)==216 && (data[2]&255)==255) return "jpg";
        if ("image/webp".equals(type) && data.length>=12 &&
            data[0]=='R' && data[1]=='I' && data[2]=='F' && data[3]=='F' &&
            data[8]=='W' && data[9]=='E' && data[10]=='B' && data[11]=='P') return "webp";
        throw new IOException("invalid reference image");
    }
    private static byte[] editBody(JSONObject q,String boundary) throws Exception {
        JSONObject fields=q.getJSONObject("body");
        if (!(fields.opt("model") instanceof String) || fields.getString("model").trim().isEmpty() ||
            !(fields.opt("prompt") instanceof String) || fields.getString("prompt").trim().isEmpty()) throw new IOException("missing required fields");
        org.json.JSONArray images=q.getJSONArray("images");
        if (images.length()<1 || images.length()>4) throw new IOException("reference count");
        ByteArrayOutputStream out=new ByteArrayOutputStream();
        java.util.Iterator<String> names=fields.keys();
        while (names.hasNext()) {
            String name=names.next();
            Object value=fields.get(name);
            if (!EDIT_FIELDS.contains(name) || !(value instanceof String || value instanceof Number || value instanceof Boolean))
                throw new IOException("invalid edit field");
            String text=String.valueOf(value);
            if (text.length()>32768 || ("n".equals(name) && !"1".equals(text))) throw new IOException("invalid value");
            writeText(out,"--"+boundary+"\r\nContent-Disposition: form-data; name=\""+name+"\"\r\n\r\n"+text+"\r\n");
        }
        int total=0;
        for (int i=0;i<images.length();i++) {
            JSONObject image=images.getJSONObject(i);
            String encoded=image.getString("base64"),type=image.getString("type");
            if (encoded.length()>((IMG_MAX+2)/3)*4 || encoded.length()%4!=0 ||
                !encoded.matches("[A-Za-z0-9+/]+={0,2}")) throw new IOException("invalid reference encoding");
            byte[] data=android.util.Base64.decode(encoded,android.util.Base64.DEFAULT);
            if (data.length==0 || data.length>IMG_MAX ||
                !android.util.Base64.encodeToString(data,android.util.Base64.NO_WRAP).equals(encoded))
                throw new IOException("invalid reference");
            total+=data.length;
            if (total>IMG_TOTAL_MAX) throw new IOException("reference total");
            String ext=extension(type,data),field=images.length()==1?"image":"image[]";
            writeText(out,"--"+boundary+"\r\nContent-Disposition: form-data; name=\""+field+"\"; filename=\"reference-"+(i+1)+"."+ext+"\"\r\nContent-Type: "+type+"\r\n\r\n");
            out.write(data);
            writeText(out,"\r\n");
        }
        writeText(out,"--"+boundary+"--\r\n");
        return out.toByteArray();
    }
    public final class Bridge {
        @JavascriptInterface public void saveEditor(String uri,String filename){
            runOnUiThread(()->{
                if(pending!=null || uri==null || filename==null || uri.length()>48*1024*1024)return;
                if(filename.length()>160 || filename.contains("/") || filename.contains("\\") || filename.matches(".*[\\p{Cntrl}].*")){message("文件名无效");return;}
                int comma=uri.indexOf(',');
                if(comma<0 || !uri.startsWith("data:") || !uri.substring(0,comma).endsWith(";base64")){message("文件格式无效");return;}
                String mime=uri.substring(5,comma).split(";")[0];
                if(!java.util.Arrays.asList("image/png","image/jpeg","image/webp","application/json","text/html","text/plain","text/markdown","text/csv","application/zip").contains(mime)){message("不支持此导出格式");return;}
                pending=uri.substring(comma+1);
                android.content.Intent picker=new android.content.Intent(android.content.Intent.ACTION_CREATE_DOCUMENT);
                picker.addCategory(android.content.Intent.CATEGORY_OPENABLE);
                picker.setType(mime);
                picker.putExtra(android.content.Intent.EXTRA_TITLE,filename);
                try{startActivityForResult(picker,44);}
                catch(android.content.ActivityNotFoundException e){pending=null;message("请安装系统文件管理器");}
            });
        }
        @JavascriptInterface public void save(String uri){
            runOnUiThread(()->{
                if(pending!=null || uri==null || uri.length()>48*1024*1024)return;
                String mime,ext;
                if(uri.startsWith("data:image/png;base64,")){mime="image/png";ext=".png";}
                else if(uri.startsWith("data:image/jpeg;base64,")){mime="image/jpeg";ext=".jpg";}
                else if(uri.startsWith("data:image/webp;base64,")){mime="image/webp";ext=".webp";}
                else if(uri.startsWith("data:video/mp4;base64,")){mime="video/mp4";ext=".mp4";}
                else if(uri.startsWith("data:text/plain;base64,")){mime="text/plain";ext=".txt";}
                else {message("暂不支持此格式");return;}
                pending=uri.substring(uri.indexOf(',')+1);
                android.content.Intent picker=new android.content.Intent(android.content.Intent.ACTION_CREATE_DOCUMENT);
                picker.addCategory(android.content.Intent.CATEGORY_OPENABLE);
                picker.setType(mime);
                picker.putExtra(android.content.Intent.EXTRA_TITLE,"Kejicode-"+System.currentTimeMillis()+ext);
                try{startActivityForResult(picker,44);}
                catch(android.content.ActivityNotFoundException e){pending=null;message("请安装系统文件管理器");}
            });
        }
        @JavascriptInterface public void send(String input) {
            worker.execute(()->{
                HttpsURLConnection conn=null;
                try{
                    if(input.length()>12*1024*1024)throw new IOException();
                    JSONObject q=new JSONObject(input);
                    String path,op=q.getString("op");
                    boolean post=false;
                    switch(op){
                        case "models": path="/models";break;
                        case "chat": path="/chat/completions";post=true;break;
                        case "image": path="/images/generations";post=true;break;
                        case "edit": path="/images/edits";post=true;break;
                        case "video": path="/videos";post=true;break;
                        case "status": case "content":
                            String id=q.getString("id");
                            if(!id.matches("[a-zA-Z0-9_-]{1,256}"))throw new IOException();
                            path="/videos/"+id+(op.equals("content")?"/content":"");break;
                        default:throw new IOException();
                    }
                    boolean edit=op.equals("edit");
                    if(!edit && q.has("images")) throw new IOException("reference images only supported for edits");
                    String boundary="Studio-"+java.util.UUID.randomUUID().toString();
                    byte[] requestBody=post?(edit?editBody(q,boundary):q.getJSONObject("body").toString().getBytes("UTF-8")):null;
                    if(q.getString("key").trim().isEmpty()) throw new IOException("missing key");
                    conn=(HttpsURLConnection)new URL(base+path).openConnection();
                    conn.setInstanceFollowRedirects(false);
                    conn.setConnectTimeout(15000);conn.setReadTimeout(240000);
                    conn.setRequestProperty("Authorization","Bearer "+q.getString("key"));
                    conn.setRequestProperty("Content-Type",edit?"multipart/form-data; boundary="+boundary:"application/json");
                    if(post){
                        conn.setRequestMethod("POST");
                        conn.setDoOutput(true);
                        byte[] body=requestBody;
                        conn.setFixedLengthStreamingMode(body.length);
                        try(OutputStream out=conn.getOutputStream()){out.write(body);}
                    }
                    int status=conn.getResponseCode();
                    if(status<200||status>=300){reply("中转站 HTTP "+status,"{}");return;}
                    try(InputStream in=conn.getInputStream()){
                        byte[] data=read(in,12*1024*1024);
                        if(op.equals("content")){
                            if(!conn.getContentType().startsWith("video/mp4")||data.length==0)throw new IOException();
                            String video="data:video/mp4;base64,"+android.util.Base64.encodeToString(data,android.util.Base64.NO_WRAP);
                            reply("",new JSONObject().put("url",video).toString());
                        }else reply("",new JSONObject(new String(data,"UTF-8")).toString());
                    }
                }catch(Exception e){reply("请求失败，请检查网络、响应格式和 12 MB 移动预览上限","{}");}
                finally{if(conn!=null)conn.disconnect();}
            });
        }
    }
    @Override protected void onDestroy(){
        if(fileChooserCallback!=null){fileChooserCallback.onReceiveValue(null);fileChooserCallback=null;}
        worker.shutdownNow();web.destroy();super.onDestroy();
    }
}
