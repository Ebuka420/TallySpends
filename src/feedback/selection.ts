import { AppState, Platform } from 'react-native';
import { requireOptionalNativeModule } from 'expo';
import * as Haptics from 'expo-haptics';
import type { AudioPlayer } from 'expo-audio';

let player: AudioPlayer | null = null, preparing: Promise<void> | null = null;
let lastTick = -Infinity, listening = false, generation = 0;
export function prepareSelectionFeedback() {
  if (preparing || player) return preparing ?? Promise.resolve();
  if (Platform.OS !== 'web' && !requireOptionalNativeModule('ExpoAudio')) return Promise.resolve();
  if (!listening) {
    listening = true;
    AppState.addEventListener('change', state => {
      if (state !== 'active') {
        generation++;
        try { player?.remove(); } catch { /* Already released by the OS. */ }
        player = null; preparing = null;
      }
    });
  }
  const version = generation;
  preparing = (async () => {
    // Optional loading keeps older development builds usable until rebuilt.
    const audio: typeof import('expo-audio') = require('expo-audio');
    await audio.setAudioModeAsync({ playsInSilentMode: false, interruptionMode: 'mixWithOthers', shouldPlayInBackground: false });
    if (generation !== version || AppState.currentState !== 'active') return;
    player = audio.createAudioPlayer(require('../../assets/audio/selection-tick.wav'));
    player.volume = .18;
  })().catch(() => {}).finally(() => { if (version === generation) preparing = null; });
  return preparing;
}

/** One gentle tick per actual selection change; never replay a queue of scroll events. */
export function selectionFeedback() {
  const now = Date.now();
  if (AppState.currentState !== 'active' || now - lastTick < 55) return;
  lastTick = now;
  void Haptics.selectionAsync().catch(() => {});
  const version = generation;
  void prepareSelectionFeedback().then(async () => {
    const current = player;
    if (!current?.isLoaded || version !== generation || AppState.currentState !== 'active' || lastTick !== now) return;
    await current.seekTo(0);
    if (current === player && version === generation && AppState.currentState === 'active' && lastTick === now) current.play();
  }).catch(() => {});
}
