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
    private final ExecutorService fileWorker = Executors.newSingleThreadExecutor();
    private int nextChooserCode=45;
    private static final String ORIGIN="https://appassets.androidplatform.net/";
    @Override public void onCreate(Bundle state) {
        super.onCreate(state);
        if(state!=null)nextChooserCode=state.getInt("nextChooserCode",45);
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
                int mode=params.getMode();
                boolean multiple=mode==FileChooserParams.MODE_OPEN_MULTIPLE;
                if(isDestroyed()||view!=web||!(ORIGIN+"index.html").equals(view.getUrl())||
                    filePick!=null||pending!=null||
                    (mode!=FileChooserParams.MODE_OPEN&&!multiple)||params.isCaptureEnabled()){
                    callback.onReceiveValue(null);return true;
                }
                java.util.Set<String> mime=StudioFilePolicy.accepted(params.getAcceptTypes());
                if(mime.isEmpty()){callback.onReceiveValue(null);message("不支持此文件类型");return true;}
                // Separate request codes across recreation prevent a stale result from a canceled picker.
                int code=nextChooserCode++;
                if(nextChooserCode>60000)nextChooserCode=45;
                FilePick choice=new FilePick(code,callback,mime,multiple);
                filePick=choice;
                android.content.Intent picker=new android.content.Intent(android.content.Intent.ACTION_OPEN_DOCUMENT);
                picker.addCategory(android.content.Intent.CATEGORY_OPENABLE);
                picker.setType(mime.size()==1?mime.iterator().next():"*/*");
                picker.putExtra(android.content.Intent.EXTRA_MIME_TYPES,mime.toArray(new String[0]));
                picker.putExtra(android.content.Intent.EXTRA_ALLOW_MULTIPLE,multiple);
                picker.addFlags(android.content.Intent.FLAG_GRANT_READ_URI_PERMISSION);
                try {startActivityForResult(picker,code);}
                catch(RuntimeException e){finishPick(choice,null,"无法打开系统文件选择器");}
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
    private static final class FilePick {
        final int code;
        final ValueCallback<Uri[]> callback;
        final java.util.Set<String> mime;
        final boolean multiple;
        final android.os.CancellationSignal cancel=new android.os.CancellationSignal();
        boolean handling;
        FilePick(int code,ValueCallback<Uri[]> callback,java.util.Set<String> mime,boolean multiple){
            this.code=code;this.callback=callback;this.mime=mime;this.multiple=multiple;
        }
    }
    private FilePick filePick;
    private void finishPick(FilePick choice,Uri[] selected,String notice){
        if(filePick!=choice)return;
        filePick=null;
        if(!isDestroyed()){
            choice.callback.onReceiveValue((ORIGIN+"index.html").equals(web.getUrl())?selected:null);
            if(notice!=null)message(notice);
        }
    }
    @Override protected void onSaveInstanceState(Bundle state){
        state.putInt("nextChooserCode",nextChooserCode);
        super.onSaveInstanceState(state);
    }
    private void inspectPick(FilePick choice,Uri uri) throws IOException {
        if(choice.cancel.isCanceled()||uri==null||!"content".equals(uri.getScheme())||uri.getAuthority()==null||
            checkUriPermission(uri,android.os.Process.myPid(),android.os.Process.myUid(),android.content.Intent.FLAG_GRANT_READ_URI_PERMISSION)!=
                android.content.pm.PackageManager.PERMISSION_GRANTED)throw new IOException("invalid read permission");
        android.content.ContentResolver resolver=getContentResolver();
        String name=null;
        long size=-1;
        // Size and display name supplied by SAF are hints, never capabilities or filesystem paths.
        try(android.database.Cursor c=resolver.query(uri,new String[]{android.provider.OpenableColumns.DISPLAY_NAME,android.provider.OpenableColumns.SIZE},null,null,null,choice.cancel)){
            if(c!=null&&c.moveToFirst()){
                int n=c.getColumnIndex(android.provider.OpenableColumns.DISPLAY_NAME);
                int b=c.getColumnIndex(android.provider.OpenableColumns.SIZE);
                if(n>=0&&!c.isNull(n))name=c.getString(n);
                if(b>=0&&!c.isNull(b))size=c.getLong(b);
            }
        }catch(IllegalArgumentException ignored){/* optional metadata unsupported */}
        String type=StudioFilePolicy.selectedMime(choice.mime,resolver.getType(uri),name);
        try(android.content.res.AssetFileDescriptor fd=resolver.openAssetFileDescriptor(uri,"r",choice.cancel)){
            if(fd==null)throw new IOException("file unavailable");
            long declared=fd.getLength();
            long known=Math.max(size,declared);
            try(InputStream in=fd.createInputStream()){StudioFilePolicy.inspect(in,type,known);}
        }
    }
    private String pending;
    private void message(String text){
        android.widget.Toast.makeText(this,text,android.widget.Toast.LENGTH_LONG).show();
    }
    @Override protected void onActivityResult(int code,int result,android.content.Intent data){
        super.onActivityResult(code,result,data);
        if(filePick!=null&&code==filePick.code){
            FilePick choice=filePick;
            if(choice.handling)return; // A result is processed at most once.
            choice.handling=true;
            if(result!=RESULT_OK||data==null){finishPick(choice,null,null);return;}
            java.util.LinkedHashSet<Uri> unique=new java.util.LinkedHashSet<>();
            android.content.ClipData selected=data.getClipData();
            try{
                if(selected!=null){
                    StudioFilePolicy.validateCount(selected.getItemCount(),choice.multiple);
                    for(int i=0;i<selected.getItemCount();i++)if(!unique.add(selected.getItemAt(i).getUri()))throw new IOException("duplicate file");
                }else if(data.getData()!=null)unique.add(data.getData());
                StudioFilePolicy.validateCount(unique.size(),choice.multiple);
            }catch(IOException e){finishPick(choice,null,choice.multiple?"最多选择 4 个不同文件":"此处只能选择一个文件");return;}
            // No persistent grants or app wide storage permission. Inspect on a dedicated thread
            // so a large local document does not block the UI or a running model request.
            fileWorker.execute(()->{
                try{
                    for(Uri uri:unique)inspectPick(choice,uri);
                    runOnUiThread(()->finishPick(choice,unique.toArray(new Uri[0]),null));
                }catch(IOException|RuntimeException e){
                    runOnUiThread(()->finishPick(choice,null,"文件不可读取、类型不符或超过上限，请重新选择"));
                }
            });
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
                if(pending!=null || filePick!=null || !(ORIGIN+"index.html").equals(web.getUrl()) || uri==null || filename==null || uri.length()>48*1024*1024)return;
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
                catch(RuntimeException e){pending=null;message("无法打开系统文件选择器");}
            });
        }
        @JavascriptInterface public void save(String uri){
            runOnUiThread(()->{
                if(pending!=null || filePick!=null || !(ORIGIN+"index.html").equals(web.getUrl()) || uri==null || uri.length()>48*1024*1024)return;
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
        if(filePick!=null){
            FilePick choice=filePick;filePick=null;choice.cancel.cancel();choice.callback.onReceiveValue(null);
        }
        pending=null;
        fileWorker.shutdownNow();worker.shutdownNow();web.destroy();super.onDestroy();
    }
}