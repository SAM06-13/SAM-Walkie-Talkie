# Guía de Compilación y Despliegue CI/CD — Sam Walkie Talkie

## 1. Despliegue del Backend de Señalización y STUN/TURN

### Requisitos de Producción
- Dominio con certificado TLS válido (ej. `ptt.tudominio.com` y `turn.tudominio.com`).
- Puertos abiertos en firewall:
  - `8443/tcp` (o `443/tcp` detrás de Nginx/Cloudflare hacia `8443`) para WSS/HTTPS.
  - `3478/udp`, `3478/tcp`, `443/tcp` (TURNS) y rango `49152-65535/udp` para `coturn`.

### Arranque con Docker Compose
```bash
cd infra
cp ../apps/backend/.env.example ../apps/backend/.env
# Editar TURN_SHARED_SECRET (debe coincidir exactamente entre .env y coturn/turnserver.conf)
docker compose up -d --build
```

Verificación rápida:
```bash
curl -s http://localhost:8443/health
```

---

## 2. Compilación Android (APK y AAB)

### Preparación Local
1. Copiar `google-services.json` de Firebase Console en `apps/mobile/android/app/google-services.json`.
2. Generar keystore de firma (si es la primera vez):
```bash
keytool -genkeypair -v -storetype PKCS12 \
  -keystore apps/mobile/android/app/sam-release.keystore \
  -alias sam_release -keyalg RSA -keysize 2048 -validity 10000
```
3. Compilar dependencias JS y artefactos nativos:
```bash
npm install
npm run build:protocol
cd apps/mobile/android
./gradlew assembleRelease   # Genera APK en app/build/outputs/apk/release/app-release.apk
./gradlew bundleRelease     # Genera AAB en app/build/outputs/bundle/release/app-release.aab
```

### Permisos Sensibles en Google Play Console
- `USE_FULL_SCREEN_INTENT`: Declarar en Play Console la categoría de **Comunicación instantánea / Walkie-Talkie / Llamada entrante** para mostrar `LockScreenPttActivity` sobre pantalla bloqueada en Android 14+.
- `FOREGROUND_SERVICE_MICROPHONE` y `FOREGROUND_SERVICE_MEDIA_PLAYBACK`: Incluir video corto de prueba mostrando el servicio activo con notificación persistente durante transmisión/recepción PTT.

---

## 3. Compilación iOS (IPA)

### Requisitos de Apple Developer Portal
1. Registrar App ID principal: `com.samwalkietalkie.app` con capacidades:
   - **Push Notifications**
   - **App Groups**: `group.com.samwalkietalkie.shared`
   - **Push to Talk** (`com.apple.developer.push-to-talk`, solicitar aprobación en Apple Developer Account -> Capabilities).
2. Registrar App ID de la extensión: `com.samwalkietalkie.app.SamLockScreenWidget` con **App Groups** (`group.com.samwalkietalkie.shared`).
3. Generar llave `.p8` de APNs (Apple Push Notification Auth Key) y configurar `APNS_KEY_ID`, `APNS_TEAM_ID` y `APNS_P8_KEY_PATH` en el backend.

### Compilación en macOS / Xcode
```bash
npm install
npm run build:protocol
cd apps/mobile/ios
pod install --repo-update
xcodebuild -workspace SamWalkieTalkie.xcworkspace \
  -scheme SamWalkieTalkie \
  -configuration Release \
  -sdk iphoneos \
  -archivePath build/SamWalkieTalkie.xcarchive \
  archive
xcodebuild -exportArchive \
  -archivePath build/SamWalkieTalkie.xcarchive \
  -exportPath build/ipa \
  -exportOptionsPlist ExportOptions.plist
```

---

## 4. Pipeline Automatizado GitHub Actions

El archivo [`.github/workflows/ci-cd.yml`](../.github/workflows/ci-cd.yml) ejecuta:
1. `verify-ts-and-tests`: `npm ci && npm run test:all`.
2. `build-android`: Genera y publica artefactos `.apk` y `.aab` firmados usando secrets `ANDROID_KEYSTORE_BASE64`, `ANDROID_GOOGLE_SERVICES_JSON_B64`, `SAM_KEYSTORE_PASSWORD`, `SAM_KEY_ALIAS`, `SAM_KEY_PASSWORD`.
3. `build-ios` (en `macos-15`): Instala Pods, importa certificado `.p12` + provisioning profiles y exporta el `.ipa` listo para TestFlight / App Store Connect.
