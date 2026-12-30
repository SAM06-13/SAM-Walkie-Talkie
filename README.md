# Sam Walkie Talkie — Sistema Táctico Push-to-Talk (PTT)

Aplicación móvil multiplataforma (**Android e iOS**) tipo walkie-talkie encriptado de largo alcance sobre internet estándar (Wi-Fi y datos móviles 2G/3G/4G/LTE/5G), con operación continua en segundo plano e interacción directa desde pantalla bloqueada.

## Stack Recomendado
- **Cliente Móvil**: React Native (TypeScript) + `react-native-webrtc` (Opus 16–32 kbps adaptativo, AEC/NS/AGC, DTLS-SRTP, ICE restart) + capas nativas delgadas en **Kotlin** (Android) y **Swift** (iOS).
- **Señalización y Control de Turno**: Node.js + TypeScript sobre **WSS / HTTPS** con mutex atómico por sala `(cobertura, canal, pin)` y fencing token `floorEpoch`.
- **Media Relay / Escalado**: `coturn` (STUN/TURN UDP/TCP + TURNS TLS 443 para redes móviles restrictivas) y soporte opcional para **LiveKit SFU**.

## Estructura de Carpetas
```text
sam-walkie-talkie/
├── packages/protocol/          # Tipos WSS, aislamiento cobertura/canal y hashing
├── apps/backend/               # Servidor WSS, FloorControlManager, TURN HMAC, FCM/APNs wake
├── apps/mobile/
│   ├── assets/                 # Ícono táctico "Sam Walkie Talkie" (PNG 1024x1024 + SVG)
│   ├── src/                    # UI táctica matte, estado half-duplex, WebRTC Opus, sintetizador de tonos
│   ├── android/                # AndroidManifest, ForegroundService, LockScreenPttActivity, Widget, Tile, FCM
│   └── ios/                    # Info.plist, Entitlements, AVAudioSession, PushToTalk/CallKit, Live Activity
├── infra/                      # Docker Compose, coturn.conf, livekit.yaml
├── docs/                       # Arquitectura, guía CI/CD (APK/AAB/IPA) y plan de pruebas reales
└── .github/workflows/ci-cd.yml # Pipeline automatizado de tests y compilación Android/iOS
```

## Verificación y Ejecución Rápida
```bash
npm install
npm run test:all
npm run dev:backend
```

Ver documentación detallada:
- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)
- [docs/CICD_DEPLOYMENT.md](docs/CICD_DEPLOYMENT.md)
- [docs/REAL_DEVICE_TEST_PLAN.md](docs/REAL_DEVICE_TEST_PLAN.md)
