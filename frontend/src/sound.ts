/* Suara dibuat langsung oleh browser: tanpa file dan tanpa AI. */
let context: AudioContext | undefined;

/** Browser ponsel hanya mengizinkan suara setelah ada ketukan. */
export function unlockSound() {
  context ??= new AudioContext();
  if (context.state === "suspended") context.resume();
}

export function playCorrect() {
  if (!context) return;
  const start = context.currentTime;
  [660, 880, 1320].forEach((frequency, i) => {
    const at = start + i * 0.11;
    const tone = context!.createOscillator();
    const volume = context!.createGain();
    tone.type = "triangle";
    tone.frequency.value = frequency;
    volume.gain.setValueAtTime(0.001, at);
    volume.gain.exponentialRampToValueAtTime(0.25, at + 0.02);
    volume.gain.exponentialRampToValueAtTime(0.001, at + 0.3);
    tone.connect(volume).connect(context!.destination);
    tone.start(at);
    tone.stop(at + 0.32);
  });
}
