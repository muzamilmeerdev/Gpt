# Run with PowerShell 7 on Windows. Never copy the private signing directory to the website.
param(
    [string]$Sdk = "$env:LOCALAPPDATA\Android\Sdk",
    [string]$Jdk = "C:\Program Files\Android\Android Studio\jbr"
)
$ErrorActionPreference = 'Stop'
$PSNativeCommandUseErrorActionPreference = $true
$root = Split-Path -Parent $PSScriptRoot
$tools = Join-Path $Sdk 'build-tools\36.0.0'
$platform = Join-Path $Sdk 'platforms\android-35\android.jar'
$out = Join-Path $root ('build\screen-' + [guid]::NewGuid().ToString('N'))
$private = Join-Path $root 'data\android-signing'
$apk = Join-Path $root 'public\zilmivo-screen-3.1.apk'
$libs = Join-Path $root 'build\screen-libs'
$null = New-Item -ItemType Directory -Force $libs
function Get-ScreenLibrary([string]$Name, [string]$Digest) {
    $jarPath = Join-Path $libs (Split-Path $Name -Leaf)
    if (!(Test-Path -LiteralPath $jarPath)) {
        Invoke-WebRequest -Uri ("https://repo.maven.apache.org/maven2/" + $Name) -OutFile $jarPath
    }
    if ((Get-FileHash -Algorithm SHA256 -LiteralPath $jarPath).Hash -ne $Digest) { throw "Library checksum mismatch" }
    return $jarPath
}
$ws = Get-ScreenLibrary 'org/java-websocket/Java-WebSocket/1.6.0/Java-WebSocket-1.6.0.jar' 'EAE29213E4F16515639C28957200F011B3967FFFCADA1962CF0255D24919C22F'
$qr = Get-ScreenLibrary 'io/nayuki/qrcodegen/1.8.0/qrcodegen-1.8.0.jar' '1D1AEF3CAEA19387E7DD8034835054BAB83DB57A02B69CFC6DBC849746F0BE21'
$log = Get-ScreenLibrary 'org/slf4j/slf4j-api/2.0.17/slf4j-api-2.0.17.jar' '7B751D952061954D5ABFED7181C1F645D336091B679891591D63329C622EB832'
$aar = Get-ScreenLibrary 'io/github/webrtc-sdk/android/150.7871.10/android-150.7871.10.aar' 'A7FCE0BD117E52E7DCF5F89A8A706FF4B7C03FB54F496FB404A03F87B215E343'
[IO.Compression.ZipFile]::ExtractToDirectory($aar, "$out\webrtc")
$rtc = "$out\webrtc\classes.jar"
$key = Join-Path $private 'screen.p12'
$pass = Join-Path $private 'screen.dpapi'
$null = New-Item -ItemType Directory -Force -Path "$out\classes","$out\dex","$out\res\drawable-nodpi","$out\gen",$private
Copy-Item -LiteralPath "$root\public\icon-192.png" -Destination "$out\res\drawable-nodpi\orb.png"
Copy-Item -LiteralPath "$PSScriptRoot\res\drawable" -Destination "$out\res\drawable" -Recurse
& "$tools\aapt2.exe" compile --dir "$out\res" -o "$out\res.zip"
& "$tools\aapt2.exe" link -I $platform --manifest "$PSScriptRoot\AndroidManifest.xml" --java "$out\gen" -o "$out\base.apk" "$out\res.zip"
$src = (Get-ChildItem "$PSScriptRoot\src\*.java").FullName
& "$Jdk\bin\javac.exe" -encoding UTF-8 -source 8 -target 8 -Xlint:-options -bootclasspath "$tools\core-lambda-stubs.jar;$platform" -classpath "$ws;$log;$rtc;$qr" -d "$out\classes" "$out\gen\app\zilmivo\screen\R.java" @src
& "$Jdk\bin\jar.exe" --create --file "$out\app.jar" --no-manifest -C "$out\classes" .
& "$Jdk\bin\java.exe" -cp "$tools\lib\d8.jar" com.android.tools.r8.D8 --min-api 29 --release --lib $platform --output "$out\dex" "$out\app.jar" $ws $log $rtc $qr
$zip = [IO.Compression.ZipFile]::Open("$out\base.apk", [IO.Compression.ZipArchiveMode]::Update)
try {
    $null = [IO.Compression.ZipFileExtensions]::CreateEntryFromFile($zip,"$out\dex\classes.dex","classes.dex")
    foreach ($native in Get-ChildItem "$out\webrtc\jni\*\*.so" -File) {
        $null = [IO.Compression.ZipFileExtensions]::CreateEntryFromFile($zip,$native.FullName,"lib/" + $native.Directory.Name + "/" + $native.Name)
    }
    foreach ($license in Get-ChildItem "$PSScriptRoot\licenses\*.txt") {
        $null = [IO.Compression.ZipFileExtensions]::CreateEntryFromFile($zip,$license.FullName,"assets/licenses/" + $license.Name)
    }
} finally { $zip.Dispose() }
& "$tools\zipalign.exe" -p 4 "$out\base.apk" "$out\aligned.apk"
try {
    if (!(Test-Path -LiteralPath $pass) -and !(Test-Path -LiteralPath $key)) {
        $password = [Convert]::ToBase64String([Security.Cryptography.RandomNumberGenerator]::GetBytes(32))
        ConvertTo-SecureString $password -AsPlainText -Force | ConvertFrom-SecureString | Set-Content -LiteralPath $pass -NoNewline
    }
    $env:ZILMIVO_SIGN = [Net.NetworkCredential]::new('',(Get-Content -Raw -LiteralPath $pass | ConvertTo-SecureString)).Password
    if (!(Test-Path -LiteralPath $key)) {
        if (Test-Path -LiteralPath $apk) { throw 'Restore the original signing key to continue.' }
        & "$Jdk\bin\keytool.exe" -genkeypair -alias screen -keyalg RSA -keysize 3072 -validity 11000 -dname "CN=Zilmivo Screen" -keystore $key -storetype PKCS12 -storepass:env ZILMIVO_SIGN
    }
    & "$Jdk\bin\java.exe" -jar "$tools\lib\apksigner.jar" sign --ks $key --ks-key-alias screen --ks-pass env:ZILMIVO_SIGN --out "$out\signed.apk" "$out\aligned.apk"
} finally { $env:ZILMIVO_SIGN = $null }
& "$Jdk\bin\java.exe" -jar "$tools\lib\apksigner.jar" verify --verbose --print-certs "$out\signed.apk"
& "$tools\zipalign.exe" -c 4 "$out\signed.apk"
Copy-Item -LiteralPath "$out\signed.apk" -Destination $apk -Force
Get-FileHash -Algorithm SHA256 -LiteralPath $apk | Format-List
