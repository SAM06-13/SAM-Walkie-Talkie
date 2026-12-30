import React, { useState } from 'react';
import { LockScreenMirrorScreen } from './screens/LockScreenMirrorScreen';
import { RadioConsoleScreen } from './screens/RadioConsoleScreen';
import { useSamRadioStore } from './state/useSamRadioStore';

export interface RootAppProps {
  launchMode?: 'console' | 'lockscreen';
  signalingUrl?: string;
}

export const App: React.FC<RootAppProps> = ({
  launchMode = 'console',
  signalingUrl,
}) => {
  const { state, pressPtt, releasePtt, switchCoverageAndChannel, updateProfile } =
    useSamRadioStore(signalingUrl);
  const [lockOverlayVisible, setLockOverlayVisible] = useState(
    launchMode === 'lockscreen'
  );

  if (lockOverlayVisible) {
    return (
      <LockScreenMirrorScreen
        state={state}
        onPressPtt={pressPtt}
        onReleasePtt={releasePtt}
        onExitLockOverlay={() => setLockOverlayVisible(false)}
      />
    );
  }

  return (
    <RadioConsoleScreen
      state={state}
      onPressPtt={pressPtt}
      onReleasePtt={releasePtt}
      onSelectChannel={(cov, ch, pin) => void switchCoverageAndChannel(cov, ch, pin)}
      onSaveProfile={(callsign, avatar, serverUrl) =>
        void updateProfile(callsign, avatar, serverUrl)
      }
      onOpenLockPreview={() => setLockOverlayVisible(true)}
    />
  );
};

export default App;
