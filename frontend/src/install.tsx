import { useEffect, useRef, useState } from "react";
import { Tunas } from "./ui";

type InstallEvent = Event & { prompt: () => Promise<unknown> };

const ios = /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.userAgent.includes("Macintosh") && navigator.maxTouchPoints > 1);
const mobile = ios || /android/i.test(navigator.userAgent);
const installed = window.matchMedia("(display-mode: standalone)").matches || (navigator as { standalone?: boolean }).standalone === true;

const KEY = "alula.install-later";
const WAIT = 7 * 24 * 3600 * 1000;

/* Chrome bisa mengirim kejadian ini sebelum React siap, jadi ditangkap sejak awal. */
let saved: InstallEvent | null = null;
let notify = () => {};
window.addEventListener("beforeinstallprompt", (event) => {
  event.preventDefault();
  saved = event as InstallEvent;
  notify();
});

export function InstallPrompt() {
  const dialog = useRef<HTMLDialogElement>(null);
  const [event, setEvent] = useState(saved);
  const wanted = mobile && !installed && Date.now() - Number(localStorage.getItem(KEY) ?? 0) > WAIT;

  useEffect(() => {
    if (!wanted) return;
    const show = () => {
      setEvent(saved);
      if (!dialog.current?.open) dialog.current?.showModal();
    };
    notify = show;
    // Android: beri Chrome waktu sebentar untuk menyiapkan tombol pasang.
    const timer = setTimeout(show, ios || saved ? 0 : 2500);
    const done = () => dialog.current?.close();
    window.addEventListener("appinstalled", done);
    return () => {
      clearTimeout(timer);
      window.removeEventListener("appinstalled", done);
      notify = () => {};
    };
  }, []);

  if (!wanted) return null;

  const later = () => localStorage.setItem(KEY, String(Date.now()));
  const install = async () => {
    await saved?.prompt();
    saved = null;
    dialog.current?.close();
  };

  return (
    <dialog ref={dialog} className="install" onClose={later} aria-labelledby="install-title">
      <Tunas size={72} />
      <h2 id="install-title">Pasang Belajar Alula</h2>
      {event ? (
        <>
          <p>Supaya bisa dibuka langsung dari layar utama.</p>
          <button className="btn" onClick={install}>Pasang aplikasi</button>
        </>
      ) : ios ? (
        <p>Ketuk tombol <b>Bagikan</b> (kotak dengan panah ke atas), lalu pilih <b>Tambah ke Layar Utama</b>.</p>
      ) : (
        <p>Buka menu <b>⋮</b> di browser, lalu pilih <b>Tambahkan ke layar utama</b>.</p>
      )}
      <button className="link" onClick={() => dialog.current?.close()}>Nanti saja</button>
    </dialog>
  );
}
