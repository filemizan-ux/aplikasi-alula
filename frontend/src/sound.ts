/* Semua suara dibuat langsung oleh browser: tanpa file dan tanpa AI. */
let context: AudioContext | undefined;
let musicVolume: GainNode | undefined;
let loop: number | undefined;
let nextTime = 0;
let step = 0;
let ducked = false;

const LOUD = 0.07;
const KEY = "alula.music";

export const musicWanted = () => localStorage.getItem(KEY) !== "off";

/** Browser ponsel hanya mengizinkan suara setelah ada ketukan. */
export function unlockSound() {
  context ??= new AudioContext();
  if (context.state === "suspended" && !document.hidden) context.resume();
}

function note(frequency: number, at: number, length: number, peak: number, type: OscillatorType, out: AudioNode) {
  const tone = context!.createOscillator();
  const volume = context!.createGain();
  tone.type = type;
  tone.frequency.value = frequency;
  volume.gain.setValueAtTime(0.001, at);
  volume.gain.exponentialRampToValueAtTime(peak, at + 0.02);
  volume.gain.exponentialRampToValueAtTime(0.001, at + length);
  tone.connect(volume).connect(out);
  tone.start(at);
  tone.stop(at + length + 0.02);
}

export function playCorrect() {
  if (!context) return;
  const now = context.currentTime;
  [660, 880, 1320].forEach((f, i) => note(f, now + i * 0.11, 0.3, 0.25, "triangle", context!.destination));
}

/** "Te-tot": dua nada rendah yang menurun. */
export function playWrong() {
  if (!context) return;
  const now = context.currentTime;
  note(233, now, 0.18, 0.18, "square", context.destination);
  note(165, now + 0.2, 0.4, 0.18, "square", context.destination);
}

/* Lagu latar buatan sendiri: nada MIDI per ketukan setengah, 0 = diam. */
const MELODY = [
  72, 0, 76, 79, 81, 0, 79, 0, 76, 0, 79, 76, 74, 0, 0, 0,
  74, 0, 76, 79, 76, 0, 74, 0, 72, 0, 74, 76, 72, 0, 0, 0,
  79, 0, 81, 84, 81, 0, 79, 0, 76, 0, 79, 81, 79, 0, 0, 0,
  76, 79, 76, 74, 72, 0, 74, 0, 76, 0, 74, 0, 72, 0, 0, 0,
];
const BASS = [48, 55, 45, 52, 41, 48, 43, 50];
const BEAT = 0.22;
const pitch = (midi: number) => 440 * 2 ** ((midi - 69) / 12);

function schedule() {
  if (!context || !musicVolume) return;
  if (nextTime < context.currentTime) nextTime = context.currentTime + 0.05;
  while (nextTime < context.currentTime + 0.6) {
    const melody = MELODY[step % MELODY.length];
    if (melody) note(pitch(melody), nextTime, BEAT * 1.6, 0.7, "triangle", musicVolume);
    // Satu nada bas tiap empat ketukan, bergantian.
    if (step % 4 === 0) note(pitch(BASS[Math.floor(step / 8) % BASS.length] + (step % 8 ? 7 : 0)), nextTime, BEAT * 2.5, 0.8, "sine", musicVolume);
    nextTime += BEAT;
    step++;
  }
}

export function startMusic() {
  if (!musicWanted()) return;
  unlockSound();
  if (loop !== undefined) return;
  musicVolume = context!.createGain();
  musicVolume.gain.value = ducked ? 0 : LOUD;
  musicVolume.connect(context!.destination);
  nextTime = 0;
  step = 0;
  schedule();
  loop = window.setInterval(schedule, 200);
}

export function setMusic(on: boolean) {
  localStorage.setItem(KEY, on ? "on" : "off");
  if (on) return startMusic();
  clearInterval(loop);
  loop = undefined;
  musicVolume?.disconnect();
}

export function duckMusic(quiet: boolean) {
  ducked = quiet;
  if (musicVolume && context) musicVolume.gain.setTargetAtTime(quiet ? 0 : LOUD, context.currentTime, 0.1);
}

/* Berhenti saat aplikasi ditutup atau pindah ke aplikasi lain. */
document.addEventListener("visibilitychange", () => {
  if (document.hidden) context?.suspend();
  else context?.resume();
});
