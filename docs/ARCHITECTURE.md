# Arquitectura Técnica — Sam Walkie Talkie

## 1. Recomendación Final de Stack: React Native (TypeScript) + Capas Nativas Kotlin/Swift

Se selecciona **React Native (TypeScript)** junto con un **backend Node.js/TypeScript en monorepo (`@sam/protocol`)** frente a Flutter (Dart) por cuatro razones operativas clave:

1. **Contrato de protocolo compartido y tipado extremo a extremo (`packages/protocol`)**: El servidor de señalización/floor-control y el cliente móvil comparten exactamente los mismos tipos de mensajes WSS, reglas de normalización de cobertura/canal y hashing de PIN cerrado (`composeRoomKey`, `hashChannelPasscode`), eliminando desincronizaciones en tiempo de ejecución.
2. **Integración WebRTC madura (`react-native-webrtc`) + módulos nativos delgados**: Los enlaces C++ nativos de WebRTC (libwebrtc con AEC, NS, AGC, NetEQ anti-jitter y códec Opus adaptativo 16–32 kbps) se controlan en TypeScript y se acoplan directamente a `SamPttForegroundService.kt` (Android) y `SamPushToTalkManager.swift` / `SamAudioSessionManager.swift` (iOS).
3. **Control total de pantalla bloqueada**: Las APIs de pantalla bloqueada de Android (`LockScreenPttActivity` con `showWhenLocked`/`turnScreenOn` + `RemoteViews` + `AppWidgetProvider`) y de iOS (`PushToTalk.framework`, `ActivityKit` Live Activities y `AppIntents`) requieren código nativo puro Kotlin y Swift de todos modos. React Native permite delegar exactamente ese perímetro sin reescribir la UI de consola ni la máquina de estados.
4. **Velocidad de CI/CD**: Un único toolchain Node.js/TypeScript valida protocolo, backend y lógica móvil en segundos antes de disparar los runners nativos Gradle/Xcode.

*(Nota comparativa: Flutter + `flutter_webrtc` es igualmente viable si el equipo ya domina Dart; la arquitectura del servidor WSS, STUN/TURN, FCM/APNs y las capas Kotlin/Swift entregadas aquí son 100% reutilizables con un MethodChannel equivalente en Dart).*

---

## 2. Plano de Señalización, Control de Turno Atómico y Aislamiento de Cobertura

### Aislamiento por Cobertura y Canal Cerrado
Cada sesión calcula una clave de sala estricta:
`roomKey = "<COBERTURA>::<CANAL>[#<SHA256_16_HEX>]"`

- `ChannelRegistry.ts` mantiene índices aislados por `roomKey`.
- Ningún paquete de presencia (`presence:sync`), concesión de turno (`ptt:floor_granted`), nivel de voz (`ptt:audio_level`) ni señalización WebRTC (`rtc:offer`, `rtc:answer`, `rtc:ice_candidate`) puede cruzar hacia otro `roomKey`.
- `resolveSameRoomTarget()` verifica que tanto emisor como receptor estén autenticados en el mismo `roomKey` antes de retransmitir SDP o ICE.

### Máquina de Estados Half-Duplex (`FloorControlManager.ts`)
- **Exclusividad atómica**: Solo un `speakerPeerId` puede poseer el turno por `roomKey`.
- **Fencing Token (`floorEpoch`)**: Cada adquisición exitosa incrementa `floorEpoch`. Paquetes tardíos `ptt:release_floor` o `ptt:audio_level` de un epoch antiguo son descartados.
- **Lease Watchdog (`45s` renovable hasta `60s`)**: Si un transmisor pierde cobertura abruptamente en un túnel sin enviar `release_floor`, el temporizador de lease libera automáticamente el canal (`LEASE_TIMEOUT`) evitando bloqueos permanentes.

---

## 3. Plano de Medios WebRTC (Opus 16–32 kbps, 2G/3G/4G/5G y DTLS-SRTP)

1. **Cifrado en tránsito**: Señalización bajo **TLS/WSS** y audio WebRTC cifrado punto a punto / SFU mediante **DTLS-SRTP**.
2. **Munging SDP & Bitrate Adaptativo (`WebRtcAudioEngine.ts`)**:
   - `minptime=10;useinbandfec=1;usedtx=1;maxaveragebitrate=<16000..32000>;cbr=0;stereo=0`
   - **2G / EDGE o pérdida ≥ 8%**: `16 kbps` (`ptime=40 ms`, FEC + DTX activos; consumo aproximado ~2–3 KB/s solo mientras alguien habla).
   - **3G**: `20 kbps`.
   - **4G LTE**: `24 kbps`.
   - **5G / Wi-Fi limpio**: `32 kbps`.
3. **Reconexión e ICE Restart**: `NetworkMonitor.ts` detecta transiciones Wi-Fi ↔ 2G/3G/4G/5G, fuerza `pc.restartIce()` + nuevo SDP Offer con `{ iceRestart: true }` y utiliza TURN sobre **TURNS TCP puerto 443** (`coturn`) cuando el operador móvil bloquea UDP.
4. **Escalado SFU opcional (`infra/livekit/livekit.yaml`)**: Para canales de hasta 12 operadores el enlace P2P+TURN half-duplex consume apenas 1 stream activo; para escuadrones grandes (20–250 usuarios), LiveKit mantiene el uplink del transmisor fijo en 16–32 kbps mientras el SFU replica hacia los receptores.

---

## 4. Comportamiento Real en Pantalla Bloqueada (Android e iOS)

- **Android (`LockScreenPttActivity.kt` + `SamPttForegroundService.kt`)**:
  - Servicio en primer plano `foregroundServiceType="microphone|mediaPlayback"` + `PARTIAL_WAKE_LOCK` + `AudioFocus` (`AUDIOFOCUS_GAIN_TRANSIENT_MAY_DUCK`, `MODE_IN_COMMUNICATION`, altavoz activado).
  - Al llegar un push FCM de alta prioridad (`SAM_PTT_WAKE`), despierta el dispositivo, reproduce audio entrante en voz alta y lanza `LockScreenPttActivity` (`showWhenLocked="true"`, `turnScreenOn="true"`) mostrando foto del emisor, indicativo, barras de voz en vivo y un botón **Mantener para Responder** utilizable sin desbloquear.
- **iOS (`SamPushToTalkManager.swift` + `SamLiveActivityBridge.swift` + `SamLockScreenLiveActivity.swift`)**:
  - Usa **Apple `PushToTalk` (`PTChannelManager`, iOS 16+)** con push tipo `pushtotalk` (despierta el sistema, activa `AVAudioSession.playAndRecord` con `.defaultToSpeaker` y muestra el banner nativo PTT en pantalla bloqueada con nombre y foto del emisor).
  - Incluye **fallback `PushKit` + `CallKit`** para compilaciones empresariales o previas a la aprobación del entitlement `com.apple.developer.push-to-talk`.
  - Renderiza además una **Live Activity / Dynamic Island (`ActivityKit`)** con foto en caché vía App Group (`group.com.samwalkietalkie.shared`), tracker de barras en vivo y botón directo de respuesta (`SamLockScreenReplyIntent` vía `AudioPlaybackIntent` de iOS 17+). *(Nota de plataforma Apple: por política de seguridad de iOS, los widgets/Live Activities admiten toque para iniciar/detener respuesta mientras que la pulsación continua física en pantalla bloqueada se gestiona mediante el banner de sistema `PushToTalk` o el Botón de Acción / AirPods).*
