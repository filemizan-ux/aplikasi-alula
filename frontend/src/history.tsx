import { api, type HistoryAnswer, type HistoryItem } from "./api";
import { Back, Loading, useLoad } from "./ui";

const when = (seconds: number) =>
  new Date(seconds * 1000).toLocaleString("id-ID", { dateStyle: "medium", timeStyle: "short" });

const length = (seconds: number) =>
  seconds < 60 ? `${seconds} detik` : `${Math.floor(seconds / 60)} menit ${seconds % 60} detik`;

export function History({ back, open }: { back: () => void; open: (item: HistoryItem) => void }) {
  const { data, error, reload } = useLoad(() => api<HistoryItem[]>("/history"), "history");
  return (
    <div className="app">
      <Back onClick={back} />
      <h1>Riwayat quiz</h1>
      {!data ? (
        <Loading error={error} retry={reload} />
      ) : data.length === 0 ? (
        <p>Belum ada quiz yang dikerjakan.</p>
      ) : (
        data.map((item) => (
          <button key={item.id} className={`card ${item.score === null ? "sun" : "sky"}`} onClick={() => open(item)}>
            <span className="icon">{item.avatar}</span>
            <span>
              <h3>{item.nickname}: {item.title}</h3>
              <small>
                {item.score === null
                  ? item.answered < item.total
                    ? `Belum selesai (${item.answered} dari ${item.total} soal)`
                    : "Semua dijawab, hasil belum dibuka"
                  : `Nilai ${item.score} ${"⭐".repeat(item.stars ?? 0)}`}
              </small>
              <small>{when(item.started_at)}</small>
            </span>
          </button>
        ))
      )}
    </div>
  );
}

export function HistoryDetail({ item, back }: { item: HistoryItem; back: () => void }) {
  const { data, error, reload } = useLoad(() => api<HistoryAnswer[]>(`/history/${item.id}`), item.id);
  return (
    <div className="app">
      <Back onClick={back} />
      <h1>{item.title}</h1>
      <p>
        {item.avatar} {item.nickname}, {when(item.started_at)}
        {item.duration !== null && `. Lama mengerjakan ${length(item.duration)}`}
      </p>
      {!data ? (
        <Loading error={error} retry={reload} />
      ) : (
        data.map((a, i) => {
          const correct = a.kind === "choice" ? a.options?.[a.correct_index ?? -1] : a.answer_guide;
          const given = a.kind === "choice" ? a.options?.[a.choice_index ?? -1] : a.essay_text;
          return (
            <div key={i} className={`box ${a.score === null ? "" : a.score >= 60 ? "mint" : "berry"}`}>
              <h3>{i + 1}. {a.prompt}</h3>
              {a.score === null ? (
                <p>Belum dijawab.</p>
              ) : (
                <>
                  <p className="pre">Jawaban anak: {given ?? "(kosong, waktu habis)"}</p>
                  <p className="muted">{a.kind === "choice" ? "Jawaban benar" : "Yang diharapkan"}: {correct}</p>
                  <p className="muted">Nilai {a.score}{a.feedback && `. ${a.feedback}`}</p>
                </>
              )}
            </div>
          );
        })
      )}
    </div>
  );
}
