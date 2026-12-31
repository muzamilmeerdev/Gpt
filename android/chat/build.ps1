# Signed Trusted Web Activity for the chat site. Build with PowerShell 7.
param(
    [string]$Sdk = "$env:LOCALAPPDATA\Android\Sdk",
    [string]$Jdk = "C:\Program Files\Android\Android Studio\jbr"
)
$ErrorActionPreference = 'Stop'
$PSNativeCommandUseErrorActionPreference = $true
$root = Split-Path -Parent (Split-Path -Parent $PSScriptRoot)
$tools = Join-Path $Sdk 'build-tools\36.0.0'
$platform = Join-Path $Sdk 'platforms\android-35\android.jar'
$out = Join-Path $root ('build\chat-' + [guid]::NewGuid().ToString('N'))
$private = Join-Path $root 'data\android-signing'
$releases = Get-Content "$root\public\android-releases.json" -Raw | ConvertFrom-Json
if ($releases.chat.file -ne "muzamil-mir-ai-$($releases.chat.version).apk") { throw 'Unexpected chat download name.' }
$apk = Join-Path $root "public\$($releases.chat.file)"
$links = Join-Path $root 'public\.well-known\assetlinks.json'
$libs = Join-Path $root 'build\chat-libs'
$null = New-Item -ItemType Directory -Force -Path $private,$libs,"$out\classes","$out\dex","$out\res\drawable-nodpi","$out\res\values","$out\gen","$root\public\.well-known"
function Get-ChatDependency([string]$Url,[string]$Digest) {
    $path = Join-Path $libs ($Url.Split('/')[-1])
    if (!(Test-Path -LiteralPath $path)) { Invoke-WebRequest -Uri $Url -OutFile $path }
    if ((Get-FileHash -LiteralPath $path).Hash -ne $Digest) { throw 'Chat dependency checksum mismatch' }
    return $path
}
$base = 'https://dl.google.com/dl/android/maven2/androidx'
$browser = Get-ChatDependency "$base/browser/browser/1.8.0/browser-1.8.0.aar" '2D6167B33BF6A064C37501501543702349E850AC62C732D1EFA4E71063675456'
$core = Get-ChatDependency "$base/core/core/1.13.1/core-1.13.1.aar" '2C27DE199535675005553066597A4B20FA1EEA7C228AB4EF6B32B5FE39CA1F59'
$license = Get-ChatDependency 'https://www.apache.org/licenses/LICENSE-2.0.txt' 'CFC7749B96F63BD31C3C42B5C471BF756814053E847C10F3EB003417BC523D30'
[IO.Compression.ZipFile]::ExtractToDirectory($browser,"$out\browser")
[IO.Compression.ZipFile]::ExtractToDirectory($core,"$out\core")
Copy-Item -LiteralPath "$root\public\icon-192.png" -Destination "$out\res\drawable-nodpi\orb.png"
Copy-Item -LiteralPath "$PSScriptRoot\strings.xml" -Destination "$out\res\values\strings.xml"
$screen = $releases.screen
if ($screen.file -notmatch '^muzamil-mir-screen-[0-9]+\.[0-9]+\.apk$') { throw 'Unexpected Screen download name.' }
@"
<resources>
    <integer name="screen_build">$($screen.versionCode)</integer>
    <string name="screen_file">$($screen.file)</string>
</resources>
"@ | Set-Content -LiteralPath "$out\res\values\screen.xml" -Encoding utf8NoBOM
& "$tools\aapt2.exe" compile --dir "$out\res" -o "$out\res.zip"
& "$tools\aapt2.exe" link -I $platform --manifest "$PSScriptRoot\AndroidManifest.xml" --java "$out\gen" -o "$out\base.apk" "$out\res.zip"
& "$Jdk\bin\javac.exe" -encoding UTF-8 -source 8 -target 8 -Xlint:-options -bootclasspath "$tools\core-lambda-stubs.jar;$platform" -classpath "$out\browser\classes.jar;$out\core\classes.jar" -d "$out\classes" "$out\gen\app\zilmivo\chat\R.java" "$PSScriptRoot\ChatActivity.java"
& "$Jdk\bin\jar.exe" --create --file "$out\app.jar" --no-manifest -C "$out\classes" .
& "$Jdk\bin\java.exe" -cp "$tools\lib\d8.jar" com.android.tools.r8.D8 --min-api 29 --release --lib $platform --output "$out\dex" "$out\app.jar" "$out\browser\classes.jar" "$out\core\classes.jar"
$zip = [IO.Compression.ZipFile]::Open("$out\base.apk",[IO.Compression.ZipArchiveMode]::Update)
try {
    $null = [IO.Compression.ZipFileExtensions]::CreateEntryFromFile($zip,"$out\dex\classes.dex","classes.dex")
    $null = [IO.Compression.ZipFileExtensions]::CreateEntryFromFile($zip,$license,"assets/licenses/AndroidX-Apache-2.0.txt")
} finally { $zip.Dispose() }
& "$tools\zipalign.exe" -p 4 "$out\base.apk" "$out\aligned.apk"
$key = Join-Path $private 'chat.p12'
$pass = Join-Path $private 'chat.dpapi'
try {
    if (!(Test-Path $key)) {
        if ((Test-Path $links) -or (Test-Path $apk) -or (Test-Path $pass)) { throw 'Restore the original chat signing identity.' }
        $password = [Convert]::ToBase64String([Security.Cryptography.RandomNumberGenerator]::GetBytes(32))
        ConvertTo-SecureString $password -AsPlainText -Force | ConvertFrom-SecureString | Set-Content -LiteralPath $pass -NoNewline
    }
    $env:ZILMIVO_CHAT_SIGN = [Net.NetworkCredential]::new('',(Get-Content -Raw -LiteralPath $pass | ConvertTo-SecureString)).Password
    if (!(Test-Path $key)) {
        & "$Jdk\bin\keytool.exe" -genkeypair -alias chat -keyalg RSA -keysize 3072 -validity 11000 -dname 'CN=Zilmivo AI' -keystore $key -storetype PKCS12 -storepass:env ZILMIVO_CHAT_SIGN
    }
    & "$Jdk\bin\java.exe" -jar "$tools\lib\apksigner.jar" sign --ks $key --ks-key-alias chat --ks-pass env:ZILMIVO_CHAT_SIGN --out "$out\signed.apk" "$out\aligned.apk"
} finally { $env:ZILMIVO_CHAT_SIGN = $null }
$cert = & "$Jdk\bin\java.exe" -jar "$tools\lib\apksigner.jar" verify --print-certs "$out\signed.apk"
$match = [regex]::Match(($cert -join ' '),'certificate SHA-256 digest: ([a-f0-9]{64})')
if (!$match.Success) { throw 'No matching signer' }
$fingerprint = [BitConverter]::ToString([Convert]::FromHexString($match.Groups[1].Value)).Replace('-',':')
if (Test-Path $links) {
    $existing = Get-Content $links -Raw | ConvertFrom-Json
    if ($existing.target.sha256_cert_fingerprints -notcontains $fingerprint) { throw 'Chat signer has changed' }
} else {
    $target = [ordered]@{namespace='android_app';package_name='app.zilmivo.chat';sha256_cert_fingerprints=@($fingerprint)}
    ConvertTo-Json -InputObject @([ordered]@{relation=@('delegate_permission/common.handle_all_urls');target=$target}) -Depth 6 | Set-Content $links -Encoding utf8NoBOM
}
& "$tools\zipalign.exe" -c 4 "$out\signed.apk"
Copy-Item -LiteralPath "$out\signed.apk" -Destination $apk -Force
Get-FileHash $apk | Format-List
