import { useBackHandler } from "./back";
import { useCallback, useEffect, useState, type FormEvent, type ReactNode } from "react";

/** Maskot orisinal aplikasi: Tunas. */
export function Tunas({ size = 110 }: { size?: number }) {
  return (
    <svg className="mascot" width={size} height={size} viewBox="0 0 100 100" aria-hidden="true">
      <path d="M50 26C48 10 34 6 24 9c2 13 14 19 26 17zm0 0c2-12 14-18 26-15-3 12-13 17-26 15z" fill="#62cf9b" stroke="#2e2a5a" strokeWidth="3" strokeLinejoin="round" />
      <ellipse cx="50" cy="60" rx="35" ry="33" fill="#ffe07a" stroke="#2e2a5a" strokeWidth="3" />
      <circle cx="38" cy="56" r="4.5" fill="#2e2a5a" />
      <circle cx="62" cy="56" r="4.5" fill="#2e2a5a" />
      <circle cx="29" cy="68" r="6" fill="#ffc2d4" />
      <circle cx="71" cy="68" r="6" fill="#ffc2d4" />
      <path d="M41 69q9 10 18 0" fill="none" stroke="#2e2a5a" strokeWidth="3.5" strokeLinecap="round" />
    </svg>
  );
}

export function ErrorText({ message }: { message: string }) {
  return message ? <p className="error" role="alert">{message}</p> : null;
}

/** Muat data sekali, dengan pesan "sedang bangun" bila server lama menjawab. */
export function useLoad<T>(load: () => Promise<T>, key: string) {
  const [data, setData] = useState<T>();
  const [error, setError] = useState("");
  const reload = useCallback(() => {
    setError("");
    load().then(setData, (e: Error) => setError(e.message));
  }, [key]);
  useEffect(reload, [reload]);
  return { data, error, reload, setData };
}

export function Loading({ error, retry }: { error: string; retry: () => void }) {
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setSlow(true), 3000);
    return () => clearTimeout(timer);
  }, []);
  return (
    <div className="center">
      <Tunas />
      {error ? (
        <>
          <ErrorText message={error} />
          <button className="btn plain" onClick={retry}>Coba lagi</button>
        </>
      ) : (
        <p>{slow ? "Tunas sedang bangun tidur, tunggu sebentar…" : "Memuat…"}</p>
      )}
    </div>
  );
}

/** Jalankan aksi: tombol dikunci selama proses, pesan gagal ditampilkan. */
export function useAction() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const run = async (action: () => Promise<unknown>) => {
    setBusy(true);
    setError("");
    try {
      await action();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return { busy, error, run };
}

export const submit = (handler: () => void) => (event: FormEvent) => {
  event.preventDefault();
  handler();
};

export function Back({ onClick, children = "Kembali" }: { onClick: () => void; children?: ReactNode }) {
  useBackHandler(onClick);
  return <button type="button" className="link back" onClick={onClick}>‹ {children}</button>;
}

export function Chips<T extends string | number>({ label, options, value, onChange }: {
  label: string;
  options: { value: T; label: string }[];
  value: T;
  onChange: (value: T) => void;
}) {
  return (
    <fieldset>
      <legend>{label}</legend>
      <div className="chips">
        {options.map((o) => (
          <button type="button" key={o.value} className="chip" aria-pressed={o.value === value} onClick={() => onChange(o.value)}>
            {o.label}
          </button>
        ))}
      </div>
    </fieldset>
  );
}
