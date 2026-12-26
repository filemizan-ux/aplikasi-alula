import { useState, type ChangeEvent } from "react";
import { extractText } from "./api";
import { ErrorText, useAction } from "./ui";

const MAX_SIZE = 10 * 1024 * 1024;

/** Foto dikecilkan di ponsel: unggah lebih cepat, dan data lokasi (EXIF) ikut terbuang. */
async function shrink(file: File): Promise<Blob> {
  const image = await createImageBitmap(file).catch(() => {
    throw new Error("Gambar tidak bisa dibuka. Pakai JPG, PNG, atau WEBP.");
  });
  const scale = Math.min(1, 1600 / Math.max(image.width, image.height));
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

export function FilePicker({ onText }: { onText: (text: string, name: string) => void }) {
  const [note, setNote] = useState("");
  const { busy, error, run } = useAction();

  const pick = (event: ChangeEvent<HTMLInputElement>) => {
    const input = event.target;
    const file = input.files?.[0];
    if (!file) return;
    setNote("");
    run(async () => {
      const image = file.type.startsWith("image/");
      if (!image && file.size > MAX_SIZE) throw new Error("File maksimal 10 MB");
      const result = await extractText(image ? await shrink(file) : file);
      onText(result.text, file.name.replace(/\.[^.]+$/, ""));
      setNote(result.truncated ? "Isinya terlalu panjang, hanya bagian awal yang diambil." : "Teks sudah dimasukkan. Periksa dulu di bawah.");
    }).finally(() => {
      input.value = ""; // supaya file yang sama bisa dipilih lagi
    });
  };

  return (
    <div className="box">
      <label>
        Ambil dari file atau foto
        <input type="file" accept=".pdf,.docx,.pptx,image/jpeg,image/png,image/webp" onChange={pick} disabled={busy} />
      </label>
      <p className="muted" role="status">
        {busy ? "Sedang membaca…" : note || "PDF, DOCX, PPTX, JPG, PNG, WEBP. Foto jangan memuat wajah atau nama anak."}
      </p>
      <ErrorText message={error} />
    </div>
  );
}
