# NordicWatch Android 5.5 beta

Android 8+ launcher for the protected staging root. The web release number is
independent. AndroidX Browser negotiates a Trusted Web Activity with a browser.
If unavailable the normal HTTPS handler opens. The browser manages the login,
storage and networking. No login secrets, offline web copy or background
notification service are packaged. Test launch, sign-in, external links, Back,
PDF printing, sign-out and relaunch on a physical device.

For a new build, use a fresh working directory outside the repository. Run
`bash /path/to/android-beta/build.sh` with JDK 21, Linux Android SDK 36
(build tools 36.0.0), curl, zip/unzip and Debian common licenses. Set
ANDROID_HOME, BUNDLETOOL (absolute path to bundletool-all 1.18.2) and
NW_KEYS (absolute private directory with beta.p12, alias nwbeta, and a
restricted password file named password). Never commit signing material.
Bump versionCode for updates. Verify the SHA-256 certificate against the
staging worker's assetlinks.json. A Play-signed version requires the Play
app signing certificate there before testing. Do not reuse the beta key
for production.

### Staging download

The signed 5.5 APK is held in the separate android-staging-v1 Durable Object
under its SHA-256 digest. The portal checks the session and current tester
generation before serving the verified bytes as a private attachment. Only
the APK is distributed. Never add the binary or signing keys to public Git.
The temporary import route was removed after transfer. For updates, provision
the new signed APK in staging storage and verify its digest before changing
the version, path and hash. A missing or mismatched object returns 503.
