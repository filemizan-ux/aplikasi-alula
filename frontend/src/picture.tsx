/* Gambar ilustrasi untuk rangkuman dan soal. */
import { useEffect, useState } from "react";
import { imageUrl, uploadImage } from "./api";
import { FileButton, shrink } from "./upload";
import { ErrorText, useAction } from "./ui";

export function Picture({ id }: { id: string }) {
  const [url, setUrl] = useState("");
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let current = true;
    setUrl("");
    setFailed(false);
    imageUrl(id).then((found) => current && setUrl(found), () => current && setFailed(true));
    return () => {
      current = false;
    };
  }, [id]);
  if (failed) return <p className="muted">Gambar tidak bisa dimuat.</p>;
  return url ? <img className="picture" src={url} alt="Gambar ilustrasi" /> : <p className="muted">Memuat gambar…</p>;
}

/** Gambar beserta tombol tambah, ganti, dan buang (hanya saat draf). */
export function Illustration({ materialId, image, editable, onChange, onBusy }: {
  materialId: string;
  image: string | null | undefined;
  editable: boolean;
  onChange: (image: string | null) => void;
  onBusy: (change: 1 | -1) => void;
}) {
  const { busy, error, run } = useAction();

  const upload = (file: File) => {
    onBusy(1);
    return run(async () => {
      const { id } = await uploadImage(materialId, await shrink(file, 1000));
      onChange(id);
    }).finally(() => onBusy(-1));
  };

  return (
    <>
      {image && <Picture id={image} />}
      {editable && (
        <FileButton label={busy ? "⏳ Mengunggah…" : image ? "🖼️ Ganti gambar" : "🖼️ Tambah gambar"} accept="image/jpeg,image/png,image/webp" disabled={busy} onFile={upload} />
      )}
      {editable && image && (
        <button type="button" className="link back" onClick={() => onChange(null)}>
          Buang gambar
        </button>
      )}
      <ErrorText message={error} />
    </>
  );
}
