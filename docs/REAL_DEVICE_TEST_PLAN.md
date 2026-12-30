# Plan de Pruebas en Dispositivos Reales — Sam Walkie Talkie

## Matriz de Dispositivos Mínima
- **Android A (Emisor/Receptor)**: Android 13/14/15 físico con chip SIM (datos móviles 3G/4G/2G) y pantalla bloqueada con PIN/huella.
- **Android B (Receptor)**: Android 10–12 físico en red Wi-Fi distinta (detrás de NAT simétrico).
- **iPhone C (Emisor/Receptor)**: iPhone con iOS 16.4+ / 17+ / 18+ físico con datos móviles activos y bloqueo automático activado.

---

## Casos de Prueba Críticos

### 1. Aislamiento Estricto de Cobertura y Canal Cerrado
- **Acción**: Dispositivo A en `CLARO-TAC` / `ALPHA-01`; Dispositivo B en `MOV-OPS` / `ALPHA-01`; Dispositivo C en `CLARO-TAC` / `CMD-02` con PIN `9911`.
- **Resultado esperado**:
  - A solo ve 1 unidad conectada; no escucha ni ve transmisiones de B ni C.
  - Al cambiar B a `CLARO-TAC` / `ALPHA-01`, la lista de unidades activas se sincroniza en < 1 s y ambos pueden hablar.

### 2. Control de Turno Atómico (Colisión Half-Duplex)
- **Acción**: A y B pulsan simultáneamente el botón PTT dentro de una ventana de 50 ms.
- **Resultado esperado**:
  - El servidor otorga `floorEpoch` a uno solo; el otro escucha el tono `FLOOR_BUSY` + vibración de error y pasa inmediatamente a modo recepción (`RX`).
  - Al soltar el transmisor, ambos escuchan `ROGER_BEEP` y el canal vuelve a `STBY` en < 150 ms.

### 3. Pantalla Bloqueada y Despertar Push (FCM / APNs)
- **Acción**: Bloquear pantalla del receptor (Android A / iPhone C) durante 5 minutos (modo Doze / reposo profundo). Emisor B pulsa PTT y habla 4 segundos.
- **Resultado esperado**:
  - **Android**: Llega FCM de alta prioridad (`SAM_PTT_WAKE`), despierta CPU (`PARTIAL_WAKE_LOCK`), activa `AudioFocus` y altavoz externo reproduciendo la voz en < 900 ms, y muestra `LockScreenPttActivity` con **foto del emisor, indicativo, tracker de barras animado en vivo** y botón **Mantener para Responder** funcional sin desbloquear el PIN.
  - **iOS**: Llega APNs `pushtotalk` / VoIP, activa `AVAudioSession (.playAndRecord + .defaultToSpeaker)`, suena el audio por el altavoz estando bloqueado, y aparece el banner del sistema + Live Activity con avatar del emisor, waveform en vivo y botón directo de respuesta.

### 4. Redes Móviles Lentas (2G / 3G) y Transición Wi-Fi ↔ Datos Móviles (ICE Restart)
- **Acción**:
  1. En Android/iOS Developer Options (o Network Link Conditioner en Xcode), limitar el enlace a **2G / EDGE (50–100 kbps, 3% packet loss, 350 ms RTT)**.
  2. Iniciar una transmisión de 15 segundos y durante la sesión apagar el Wi-Fi para forzar salto a 4G/3G.
- **Resultado esperado**:
  - El HUD cambia automáticamente el indicador a `2G_EDGE` / `3G` y reduce el códec Opus a `16 kbps`–`20 kbps` con FEC y DTX.
  - Al cambiar de Wi-Fi a datos móviles, `NetworkMonitor` dispara `ICE restart` usando TURN/TURNS (puerto 443 TCP si UDP falla), recuperando el canal de voz en < 2 s sin cerrar la sesión PTT.

### 5. Calidad de Audio, Bluetooth y Estabilidad de Batería
- **Acción**: Colocar emisor y receptor en la misma habitación a 1.5 m o usar manos libres Bluetooth.
- **Resultado esperado**:
  - Sin acople/eco (AEC activo), ruido de fondo atenuado (NS/AGC) y tono Chirp inicial / Roger Beep nítidos.
  - Con la app en segundo plano durante 2 horas en espera, el consumo de batería permanece bajo gracias a `DTX` (cero envío de paquetes RTP mientras nadie habla).
