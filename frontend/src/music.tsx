import { useEffect, useState } from "react";
import { musicWanted, setMusic, startMusic } from "./sound";

export function MusicButton() {
  const [on, setOn] = useState(musicWanted);

  // Browser melarang musik berbunyi sendiri, jadi dimulai pada ketukan pertama.
  useEffect(() => {
    const start = () => startMusic();
    document.addEventListener("click", start, true);
    document.addEventListener("keydown", start, true);
    return () => {
      document.removeEventListener("click", start, true);
      document.removeEventListener("keydown", start, true);
    };
  }, []);

  const toggle = () => {
    setMusic(!on);
    setOn(!on);
  };

  return (
    <button type="button" className="music" aria-pressed={on} aria-label="Musik latar" onClick={toggle}>
      {on ? "🎵" : "🔇"}
    </button>
  );
}
