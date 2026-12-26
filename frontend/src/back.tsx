/* Tombol/geser "kembali" Android diperlakukan seperti tombol Kembali di layar.

   Riwayat browser berisi dua entri: dasar dan penjaga. Saat pengguna menekan
   kembali, browser pindah ke entri dasar; kita jalankan tombol Kembali layar
   yang sedang tampil, lalu maju lagi ke penjaga. Penjaga dibuat saat ketukan
   pertama, karena Chrome mengabaikan entri yang dibuat tanpa ketukan. */
import { useEffect, useRef, useState } from "react";

const handlers: { current: () => void }[] = [];
let atHome: (show: boolean) => void = () => {};

const guarded = () => history.state?.guard === true;

document.addEventListener(
  "click",
  () => {
    if (!guarded()) history.pushState({ guard: true }, "");
  },
  true,
);

window.addEventListener("popstate", () => {
  if (guarded()) {
    atHome(false);
    return;
  }
  const top = handlers.at(-1);
  if (top) {
    top.current();
    history.forward();
  } else {
    // Halaman utama: biarkan di entri dasar, jadi "kembali" sekali lagi keluar.
    atHome(true);
  }
});

/** Daftarkan aksi "kembali" untuk layar yang sedang tampil. */
export function useBackHandler(action: (() => void) | undefined) {
  const latest = useRef(action);
  latest.current = action;
  const active = action !== undefined;
  useEffect(() => {
    if (!active) return;
    const handler = { current: () => latest.current?.() };
    handlers.push(handler);
    return () => {
      handlers.splice(handlers.indexOf(handler), 1);
    };
  }, [active]);
}

export function ExitConfirm() {
  const [show, setShow] = useState(false);
  useEffect(() => {
    atHome = setShow;
    return () => {
      atHome = () => {};
    };
  }, []);

  if (!show) return null;

  // Sengaja bukan <dialog>: Android memakai "kembali" untuk menutup dialog,
  // sedangkan di sini "kembali" kedua harus keluar dari aplikasi.
  return (
    <div className="exit" role="alertdialog" aria-labelledby="exit-title">
      <div>
        <h2 id="exit-title">Mau keluar?</h2>
        <p>Tekan atau geser kembali sekali lagi untuk keluar.</p>
        <button className="btn" onClick={() => { setShow(false); history.forward(); }} autoFocus>
          Tetap di sini
        </button>
      </div>
    </div>
  );
}
