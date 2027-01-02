param([Parameter(Mandatory)][string]$Tools,[Parameter(Mandatory)][string]$Platform)
$ErrorActionPreference='Stop'
$env:PATH="$env:JAVA_HOME/bin;$env:PATH"
$jar=Join-Path (Resolve-Path $Platform) 'android.jar'
$toolsPath=Resolve-Path $Tools
$work=New-Item -ItemType Directory -Force .artifacts/apk
function Invoke-BuildTool([string]$executable) {
  & $executable @args
  if ($LASTEXITCODE) {throw "$executable failed with $LASTEXITCODE"}
}
New-Item -ItemType Directory -Force "$work/classes" | Out-Null
Copy-Item studio/endpoint.json,LICENSE,THIRD_PARTY_NOTICES.md .artifacts/web -Force
Invoke-BuildTool javac --release 8 -encoding UTF-8 -classpath $jar -d "$work/classes" studio/StudioActivity.java studio/StudioFilePolicy.java
Invoke-BuildTool jar cf "$work/studio.jar" -C "$work/classes" .
Invoke-BuildTool "$toolsPath/d8.bat" --min-api 28 --lib $jar --output "$work" "$work/studio.jar"
Invoke-BuildTool "$toolsPath/aapt.exe" package -f -M studio/AndroidManifest.xml -A .artifacts/web -I $jar -F "$work/base.apk"
Push-Location $work
try {
  Invoke-BuildTool "$toolsPath/aapt.exe" add base.apk classes.dex
  Invoke-BuildTool "$toolsPath/zipalign.exe" -f 4 base.apk aligned.apk
  if(!(Test-Path debug.keystore)){
    Invoke-BuildTool keytool -genkeypair -keystore debug.keystore -alias androiddebugkey -storepass android -keypass android -keyalg RSA -keysize 2048 -validity 3650 -dname 'CN=Android Debug'
  }
  Invoke-BuildTool "$toolsPath/apksigner.bat" sign --ks debug.keystore --ks-pass pass:android --out ../Kejicode-Studio-debug.apk aligned.apk
  Invoke-BuildTool "$toolsPath/apksigner.bat" verify --verbose ../Kejicode-Studio-debug.apk
} finally {Pop-Location}
