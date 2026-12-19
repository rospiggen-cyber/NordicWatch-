#!/usr/bin/env bash
# Run in a fresh directory, keeping the keystore and build products outside Git.
set -euo pipefail
umask 077
SRC=$(cd "$(dirname "$0")" && pwd)
: "${ANDROID_HOME:?SDK path required}" "${BUNDLETOOL:?bundletool-all JAR required}" "${NW_KEYS:?External beta key directory required}"
SDK="$ANDROID_HOME/platforms/android-36/android.jar"
BT="$ANDROID_HOME/build-tools/36.0.0"
export PATH="$BT:$PATH"
mkdir obj base res dist lib
mkdir base/{dex,manifest} res/drawable-nodpi
cp "$SRC"/../icon-512.png res/drawable-nodpi/mark.png
cp -r "$SRC"/res/* res/
for path in browser/browser/1.8.0/browser-1.8.0.aar core/core/1.1.0/core-1.1.0.aar annotation/annotation/1.2.0/annotation-1.2.0.jar collection/collection/1.1.0/collection-1.1.0.jar concurrent/concurrent-futures/1.0.0/concurrent-futures-1.0.0.jar interpolator/interpolator/1.0.0/interpolator-1.0.0.aar; do
  curl -fsSL "https://dl.google.com/dl/android/maven2/androidx/$path" -o "lib/${path##*/}"
done
curl -fsSL https://repo.maven.apache.org/maven2/com/google/guava/listenablefuture/1.0/listenablefuture-1.0.jar -o lib/future.jar
for f in lib/*.aar;do unzip -p "$f" classes.jar >"${f%.aar}.jar";done
sha256sum -c "$SRC/dependencies.sha256"
aapt2 compile --dir res -o resources.zip
aapt2 link --proto-format -I "$SDK" --manifest "$SRC/AndroidManifest.xml" -o base.zip resources.zip
javac --release 8 -classpath "$SDK:lib/*" -d obj "$SRC"/LaunchActivity.java
jar cf activity.jar -C obj .
java -cp "$BT/lib/d8.jar" com.android.tools.r8.R8 --release --min-api 26 --lib "$SDK" --pg-conf "$SRC/rules.pro" --output base/dex activity.jar lib/*.jar
unzip -qo base.zip 'res/*' resources.pb -d base
unzip -p base.zip AndroidManifest.xml > base/manifest/AndroidManifest.xml
mkdir -p base/root/META-INF
cp /usr/share/common-licenses/Apache-2.0 base/root/META-INF/LICENSE-androidx
(cd base; zip -q -r ../module.zip manifest res resources.pb dex/classes.dex root)
name=dist/NordicWatch-5.5-Beta
java -jar "$BUNDLETOOL" build-bundle --modules=module.zip --output="$name.aab" --overwrite
jarsigner -keystore "$NW_KEYS/beta.p12" -storepass:file "$NW_KEYS/password" "$name.aab" nwbeta
java -jar "$BUNDLETOOL" validate --bundle="$name.aab"
java -jar "$BUNDLETOOL" build-apks --mode=universal --bundle="$name.aab" --output=test.apks --overwrite --ks="$NW_KEYS/beta.p12" --ks-pass=file:"$NW_KEYS/password" --ks-key-alias=nwbeta
unzip -p test.apks universal.apk > "$name.apk"
apksigner verify --verbose --print-certs "$name.apk"
jarsigner -verify "$name.aab"
aapt2 dump badging "$name.apk" | head -15
aapt2 dump resources "$name.apk" | grep -A1 asset_statements
