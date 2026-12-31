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
        setContentView(web);
        web.setOnApplyWindowInsetsListener((v,w)->{
            v.setPadding(w.getSystemWindowInsetLeft(),w.getSystemWindowInsetTop(),w.getSystemWindowInsetRight(),w.getSystemWindowInsetBottom());
            return w;
        });
        WebSettings settings=web.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(false);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        web.setWebViewClient(new WebViewClient(){
            @Override public boolean shouldOverrideUrlLoading(WebView view,WebResourceRequest request){return true;}
            @Override public WebResourceResponse shouldInterceptRequest(WebView view,WebResourceRequest request){
                Uri u=request.getUrl();
                if(!u.toString().startsWith(ORIGIN))return null;
                String path=u.getPath().substring(1);
                if(path.equals("index.html")||path.matches("assets/[A-Za-z0-9_-]+[.]js")){
                    try{
                        return new WebResourceResponse(path.endsWith(".js")?"application/javascript":"text/html","UTF-8",getAssets().open(path));
                    }catch(IOException e){return new WebResourceResponse("text/plain","UTF-8",null);}
                }
                return new WebResourceResponse("text/plain","UTF-8",null);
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
    private String pending;
    private void message(String text){
        android.widget.Toast.makeText(this,text,android.widget.Toast.LENGTH_LONG).show();
    }
    @Override protected void onActivityResult(int code,int result,android.content.Intent data){
        super.onActivityResult(code,result,data);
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
    public final class Bridge {
        @JavascriptInterface public void save(String uri){
            runOnUiThread(()->{
                if(pending!=null)return;
                String mime,ext;
                if(uri.startsWith("data:image/png;base64,")){mime="image/png";ext=".png";}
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
                    JSONObject q=new JSONObject(input);
                    String path,op=q.getString("op");
                    boolean post=false;
                    switch(op){
                        case "models": path="/models";break;
                        case "chat": path="/chat/completions";post=true;break;
                        case "image": path="/images/generations";post=true;break;
                        case "video": path="/videos";post=true;break;
                        case "status": case "content":
                            String id=q.getString("id");
                            if(!id.matches("[a-zA-Z0-9_-]{1,256}"))throw new IOException();
                            path="/videos/"+id+(op.equals("content")?"/content":"");break;
                        default:throw new IOException();
                    }
                    conn=(HttpsURLConnection)new URL(base+path).openConnection();
                    conn.setInstanceFollowRedirects(false);
                    conn.setConnectTimeout(15000);conn.setReadTimeout(240000);
                    conn.setRequestProperty("Authorization","Bearer "+q.getString("key"));
                    conn.setRequestProperty("Content-Type","application/json");
                    if(post){
                        conn.setRequestMethod("POST");
                        conn.setDoOutput(true);
                        byte[] body=q.getJSONObject("body").toString().getBytes("UTF-8");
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
        worker.shutdownNow();web.destroy();super.onDestroy();
    }
}
