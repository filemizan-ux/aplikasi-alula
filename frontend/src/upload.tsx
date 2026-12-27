import { useState, type ChangeEvent } from "react";
import { extractText } from "./api";
import { ErrorText, useAction } from "./ui";

const MAX_SIZE = 20 * 1024 * 1024;

/** Foto dikecilkan di ponsel: unggah lebih cepat, dan data lokasi (EXIF) ikut terbuang. */
export async function shrink(file: File, max = 1600): Promise<Blob> {
  const image = await createImageBitmap(file).catch(() => {
    throw new Error("Gambar tidak bisa dibuka. Pakai JPG, PNG, atau WEBP.");
  });
  const scale = Math.min(1, max / Math.max(image.width, image.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(image.width * scale);
  canvas.height = Math.round(image.height * scale);
  const draw = canvas.getContext("2d")!;
  draw.fillStyle = "#fff"; // latar PNG transparan
  draw.fillRect(0, 0, canvas.width, canvas.height);
  draw.drawImage(image, 0, 0, canvas.width, canvas.height);
  return new Promise((resolve, reject) =>
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error("Gambar tidak bisa diproses"))), "image/jpeg", 0.85),
  );
}

/** Tombol pilih file bergaya aplikasi; input aslinya disembunyikan tapi tetap bisa difokus. */
export function FileButton({ label, accept, disabled, onFile }: {
  label: string;
  accept: string;
  disabled?: boolean;
  onFile: (file: File) => Promise<unknown>;
}) {
  const pick = (event: ChangeEvent<HTMLInputElement>) => {
    const input = event.target;
    const file = input.files?.[0];
    if (!file) return;
    onFile(file).finally(() => {
      input.value = ""; // supaya file yang sama bisa dipilih lagi
    });
  };
  return (
    <label className="btn plain file">
      {label}
      <input type="file" accept={accept} onChange={pick} disabled={disabled} />
    </label>
  );
}

export function FilePicker({ onText }: { onText: (text: string, name: string) => void }) {
  const [note, setNote] = useState("");
  const { busy, error, run } = useAction();

  const pick = (file: File) => {
    setNote("");
    return run(async () => {
      const image = file.type.startsWith("image/");
      if (!image && file.size > MAX_SIZE) throw new Error("File maksimal 20 MB");
      const result = await extractText(image ? await shrink(file) : file);
      onText(result.text, file.name.replace(/\.[^.]+$/, ""));
      setNote(result.truncated ? "Isinya terlalu panjang, hanya bagian awal yang diambil." : "Teks sudah dimasukkan. Periksa dulu di bawah.");
    });
  };

  return (
    <div className="box">
      <span>Ambil dari file atau foto</span>
      <FileButton label={busy ? "⏳ Sedang membaca…" : "📎 Pilih file atau foto"} accept=".pdf,.docx,.pptx,image/jpeg,image/png,image/webp" disabled={busy} onFile={pick} />
      <p className="muted" role="status">
        {note || "PDF, DOCX, PPTX, JPG, PNG, WEBP, maksimal 20 MB. Foto jangan memuat wajah atau nama anak."}
      </p>
      <ErrorText message={error} />
    </div>
  );
}
