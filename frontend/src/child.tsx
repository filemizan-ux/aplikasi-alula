import { useEffect, useState } from "react";
import { api, type Child, type Grade, type Material, type MaterialItem, type Result } from "./api";
import { Back, ErrorText, Loading, submit, Tunas, useAction, useLoad } from "./ui";

const COLORS = ["mint", "sky", "lilac", "sun", "berry"];
const color = (i: number) => COLORS[i % COLORS.length];

export function ChildArea({ child, leave }: { child: Child; leave: () => void }) {
  const [open, setOpen] = useState<string | null>(null);
  return open ? (
    <Lesson key={open} id={open} child={child} close={() => setOpen(null)} />
  ) : (
    <Home child={child} open={setOpen} leave={leave} />
  );
}

function Home({ child, open, leave }: { child: Child; open: (id: string) => void; leave: () => void }) {
  const { data, error, reload } = useLoad(() => api<MaterialItem[]>(`/materials?child_id=${child.id}`), child.id);
  const stars = data?.reduce((sum, m) => sum + (m.stars ?? 0), 0) ?? child.stars;
  return (
    <div className="app">
      <Back onClick={leave}>Ganti anak</Back>
      <div className="row">
        <h1>Halo, {child.nickname}!</h1>
        <h2>⭐ {stars}</h2>
      </div>
      <Tunas size={96} />
      {!data ? (
        <Loading error={error} retry={reload} />
      ) : data.length === 0 ? (
        <p className="center">Belum ada pelajaran. Minta orang tua menambahkan materi, ya!</p>
      ) : (
        <>
          <h2>Mau belajar apa hari ini?</h2>
          {data.map((m, i) => (
            <button key={m.id} className={`card ${color(i)}`} onClick={() => open(m.id)}>
              <span className="icon">📘</span>
              <span>
                <h3>{m.title}</h3>
                <small>
                  {m.stars !== null
                    ? `${"⭐".repeat(m.stars)} Sudah dikerjakan`
                    : m.question_count > 0
                      ? `${m.question_count} soal`
                      : "Rangkuman"}
                </small>
              </span>
            </button>
          ))}
        </>
      )}
    </div>
  );
}

const canSpeak = "speechSynthesis" in window;

function Lesson({ id, child, close }: { id: string; child: Child; close: () => void }) {
  const { data, error, reload } = useLoad(() => api<Material>(`/materials/${id}`), id);
  const [attempt, setAttempt] = useState<string | null>(null);
  const action = useAction();

  useEffect(() => () => { if (canSpeak) speechSynthesis.cancel(); }, []);

  if (!data) {
    return (
      <div className="app">
        <Back onClick={close} />
        <Loading error={error} retry={reload} />
      </div>
    );
  }

  const start = () =>
    action.run(async () => {
      if (canSpeak) speechSynthesis.cancel();
      const created = await api<{ id: string }>("/attempts", "POST", { child_id: child.id, material_id: id });
      setAttempt(created.id);
    });

  if (attempt) return <Quiz key={attempt} material={data} attempt={attempt} child={child} close={close} again={start} />;

  const read = () => {
    speechSynthesis.cancel();
    for (const chunk of data.summary) {
      const speech = new SpeechSynthesisUtterance(chunk.text);
      speech.lang = "id-ID";
      speech.rate = 0.9;
      speechSynthesis.speak(speech);
    }
  };

  return (
    <div className="app">
      <Back onClick={close} />
      <h1>{data.title}</h1>
      {data.summary.map((chunk, i) => (
        <div key={i} className={`card ${color(i)}`}>
          <span className="icon">{chunk.icon}</span>
          <p>{chunk.text}</p>
        </div>
      ))}
      <ErrorText message={action.error} />
      <div className="push" />
      {canSpeak && data.summary.length > 0 && <button className="btn plain" onClick={read}>🔊 Bacakan</button>}
      {data.questions.length > 0 && <button className="btn" onClick={start} disabled={action.busy}>Mulai quiz</button>}
    </div>
  );
}

function Quiz({ material, attempt, child, close, again }: {
  material: Material;
  attempt: string;
  child: Child;
  close: () => void;
  again: () => void;
}) {
  const [index, setIndex] = useState(0);
  const [choice, setChoice] = useState<number | null>(null);
  const [essay, setEssay] = useState("");
  const [grade, setGrade] = useState<Grade | null>(null);
  const [result, setResult] = useState<Result | null>(null);
  const action = useAction();
  const question = material.questions[index];
  const last = index === material.questions.length - 1;

  if (result) {
    return (
      <div className="app center sun">
        <div className="push stars">{result.stars > 0 ? "⭐".repeat(result.stars) : "🌱"}</div>
        <Tunas size={170} />
        <h1>{result.stars >= 2 ? `Hebat, ${child.nickname}!` : `Terus semangat, ${child.nickname}!`}</h1>
        <p>{result.correct} dari {result.total} jawaban tepat.</p>
        <button className="btn push" onClick={close}>Kembali ke beranda</button>
        <button className="btn plain" onClick={again}>Ulangi quiz</button>
      </div>
    );
  }

  const check = () =>
    action.run(async () => {
      setGrade(
        await api<Grade>(`/attempts/${attempt}/answers`, "POST", {
          question_id: question.id,
          ...(question.kind === "choice" ? { choice_index: choice } : { essay_text: essay }),
        }),
      );
    });

  const next = () =>
    action.run(async () => {
      if (last) {
        setResult(await api<Result>(`/attempts/${attempt}/finish`, "POST", {}));
        return;
      }
      setIndex(index + 1);
      setChoice(null);
      setEssay("");
      setGrade(null);
    });

  const ready = question.kind === "choice" ? choice !== null : essay.trim() !== "";
  const optionClass = (i: number) => {
    if (grade) return i === grade.correct_index ? "right" : i === choice ? "wrong" : "";
    return i === choice ? "picked" : "";
  };

  return (
    <form className="app" onSubmit={submit(grade ? next : check)}>
      <Back onClick={close}>Keluar</Back>
      <div className="path" aria-label={`Soal ${index + 1} dari ${material.questions.length}`}>
        {material.questions.map((q, i) => (
          <i key={q.id} className={i < index ? "done" : i === index ? "now" : ""} />
        ))}
      </div>
      <h2>{question.prompt}</h2>

      {question.kind === "choice" ? (
        question.options?.map((option, i) => (
          <button type="button" key={i} className={`option ${optionClass(i)}`} aria-pressed={i === choice} disabled={!!grade || action.busy} onClick={() => setChoice(i)}>
            {option}
          </button>
        ))
      ) : (
        <textarea rows={5} value={essay} maxLength={1000} disabled={!!grade || action.busy} onChange={(e) => setEssay(e.target.value)} aria-label="Jawabanmu" placeholder="Tulis jawabanmu di sini…" />
      )}

      {grade && (
        <div className={`card ${grade.score >= 60 ? "mint" : "berry"}`} role="status">
          <Tunas size={52} />
          <div>
            <h3>{grade.score >= 60 ? "Bagus sekali!" : "Belum tepat, tidak apa-apa!"}</h3>
            <small>{grade.feedback ?? grade.explanation}</small>
          </div>
        </div>
      )}
      <ErrorText message={action.error} />
      <button className="btn push" disabled={action.busy || (!grade && !ready)}>
        {action.busy ? "Sebentar…" : !grade ? "Periksa jawaban" : last ? "Lihat hasil" : "Soal berikutnya"}
      </button>
    </form>
  );
}
