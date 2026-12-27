export type AgeGroup = "5-7" | "8-10" | "11-13";
export const AGE_GROUPS: AgeGroup[] = ["5-7", "8-10", "11-13"];

export type Child = { id: string; nickname: string; avatar: string; age_group: AgeGroup; stars: number };

export type MaterialItem = {
  id: string;
  title: string;
  status: "draft" | "published";
  age_group: AgeGroup;
  has_summary: boolean;
  question_count: number;
  stars: number | null;
  child_ids: string[] | null;
};

export type Question = {
  id: string;
  kind: "choice" | "essay";
  prompt: string;
  options: string[] | null;
  correct_index?: number | null;
  answer_guide?: string | null;
  explanation?: string | null;
  image_id?: string | null;
};

export type Material = {
  id: string;
  title: string;
  status: "draft" | "published";
  age_group: AgeGroup;
  summary: { icon: string; text: string; image?: string | null }[];
  questions: Question[];
  timer_seconds: number;
  child_ids: string[] | null;
};

export type HistoryItem = {
  id: string;
  nickname: string;
  avatar: string;
  title: string;
  score: number | null;
  stars: number | null;
  started_at: number;
  duration: number | null;
  answered: number;
  total: number;
};

export type HistoryAnswer = {
  prompt: string;
  kind: "choice" | "essay";
  options: string[] | null;
  correct_index: number | null;
  answer_guide: string | null;
  choice_index: number | null;
  essay_text: string | null;
  score: number | null;
  feedback: string | null;
};

export type Grade = { score: number; feedback: string | null; correct_index: number | null; explanation: string | null };
export type Result = { score: number; stars: number; correct: number; total: number };

/* Token anak disimpan di perangkat. Token orang tua hanya di memori,
   sehingga hilang saat halaman ditutup atau dimuat ulang. */
const KEY = "alula.token";
let childToken = localStorage.getItem(KEY);
let parentToken: string | null = null;
let onSignedOut = () => {};

export const hasFamilyToken = () => childToken !== null;
export const isParent = () => parentToken !== null;
export const leaveParent = () => {
  parentToken = null;
};
export const setSignedOutHandler = (handler: () => void) => {
  onSignedOut = handler;
};

export function api<T>(path: string, method = "GET", body?: unknown): Promise<T> {
  if (body === undefined) return request<T>(path, { method });
  return request<T>(path, { method, body: JSON.stringify(body), headers: { "Content-Type": "application/json" } });
}

export const extractText = (file: Blob) =>
  request<{ text: string; truncated: boolean }>("/extract", { method: "POST", body: file, headers: { "Content-Type": "application/octet-stream" } });

export const uploadImage = (materialId: string, file: Blob) =>
  request<{ id: string }>(`/materials/${materialId}/images`, { method: "POST", body: file, headers: { "Content-Type": "application/octet-stream" } });

/* <img> tidak bisa mengirim token, jadi gambar diambil lewat fetch lalu dijadikan URL lokal. */
const images = new Map<string, Promise<string>>();
export function imageUrl(id: string) {
  let url = images.get(id);
  if (!url) {
    url = fetch(`/api/images/${id}`, { headers: { Authorization: `Bearer ${parentToken ?? childToken}` } }).then(async (response) => {
      if (!response.ok) throw new Error("Gambar tidak bisa dimuat");
      return URL.createObjectURL(await response.blob());
    });
    url.catch(() => images.delete(id)); // coba lagi lain kali
    images.set(id, url);
  }
  return url;
}

async function request<T>(path: string, init: RequestInit): Promise<T> {
  const token = parentToken ?? childToken;
  let response: Response;
  try {
    response = await fetch(`/api${path}`, {
      ...init,
      headers: { ...init.headers, ...(token && { Authorization: `Bearer ${token}` }) },
    });
  } catch {
    throw new Error("Tidak bisa terhubung. Periksa internet lalu coba lagi.");
  }
  const data = await response.json().catch(() => null);
  if (!response.ok) {
    if (response.status === 401) {
      // Sesi habis: buang token dan kembali ke awal.
      if (parentToken) parentToken = null;
      else {
        childToken = null;
        localStorage.removeItem(KEY);
      }
      onSignedOut();
    }
    throw new Error(data?.error ?? "Ada gangguan. Coba lagi sebentar.");
  }
  return data as T;
}

export async function login(kind: "family" | "parent", code: string) {
  const { token } = await api<{ token: string }>("/login", "POST", { kind, code });
  if (kind === "parent") parentToken = token;
  else {
    childToken = token;
    localStorage.setItem(KEY, token);
  }
}
