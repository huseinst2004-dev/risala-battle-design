# Builds BattleDesign.apk without Gradle: aapt2 -> javac -> d8 -> zipalign -> apksigner. Run `npm run build` first (creates web/world.js).
$ErrorActionPreference = "Stop"
$here = $PSScriptRoot
$sdk = "$env:LOCALAPPDATA\Android\Sdk"
$bt = "$sdk\build-tools\36.0.0"
$jar = "$sdk\platforms\android-37.0\android.jar"
$env:JAVA_HOME = "C:\Program Files\Android\Android Studio\jbr"
$env:PATH = "$env:JAVA_HOME\bin;$env:PATH"
$out = "$here\build"
$web = Join-Path (Split-Path $here) "web"

Remove-Item $out -Recurse -Force -ErrorAction SilentlyContinue
New-Item -ItemType Directory -Force "$out\classes", "$out\dex", "$out\gen", "$out\assets" | Out-Null
foreach ($f in "index.html","world.html","world.js","cine.js","campaign.js") { Copy-Item "$web\$f" "$out\assets\$f" }
Copy-Item "$web\tex" "$out\assets\tex" -Recurse
Copy-Item "$web\video" "$out\assets\video" -Recurse

& "$bt\aapt2.exe" compile --dir "$here\res" -o "$out\res.zip"
if ($LASTEXITCODE) { throw "aapt2 compile failed" }
& "$bt\aapt2.exe" link -I $jar --manifest "$here\AndroidManifest.xml" --min-sdk-version 24 --target-sdk-version 34 `
    -A "$out\assets" --java "$out\gen" -o "$out\unsigned.apk" "$out\res.zip"
if ($LASTEXITCODE) { throw "aapt2 link failed" }

$sources = Get-ChildItem "$here\src", "$out\gen" -Recurse -Filter *.java | ForEach-Object FullName
& javac -encoding UTF-8 -source 11 -target 11 -nowarn -Xlint:-options -classpath $jar -d "$out\classes" $sources
if ($LASTEXITCODE) { throw "javac failed" }

$classes = Get-ChildItem "$out\classes" -Recurse -Filter *.class | ForEach-Object FullName
& "$bt\d8.bat" --release --lib $jar --min-api 24 --output "$out\dex" $classes
if ($LASTEXITCODE) { throw "d8 failed" }

Push-Location "$out\dex"
& jar uf0M "$out\unsigned.apk" classes.dex
Pop-Location
if ($LASTEXITCODE) { throw "adding dex failed" }

& "$bt\zipalign.exe" -f -p 4 "$out\unsigned.apk" "$out\aligned.apk"
if ($LASTEXITCODE) { throw "zipalign failed" }

$ks = "$here\battledesign.keystore"
if (-not (Test-Path $ks)) {
    & keytool -genkeypair -keystore $ks -storepass battledesign -keypass battledesign -alias battledesign `
        -keyalg RSA -keysize 2048 -validity 10000 -dname "CN=BattleDesign" | Out-Null
}
& "$bt\apksigner.bat" sign --ks $ks --ks-pass pass:battledesign --key-pass pass:battledesign --out "$here\BattleDesign.apk" "$out\aligned.apk"
if ($LASTEXITCODE) { throw "apksigner failed" }
& "$bt\apksigner.bat" verify "$here\BattleDesign.apk"
Get-Item "$here\BattleDesign.apk" | Select-Object Name, Length
