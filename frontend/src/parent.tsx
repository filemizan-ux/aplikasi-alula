import { useState } from "react";
import { AGE_GROUPS, api, type AgeGroup, type Child, type HistoryItem, type Material, type MaterialItem, type Question } from "./api";
import { FilePicker } from "./upload";
import { Illustration } from "./picture";
import { History, HistoryDetail } from "./history";
import { AudiencePicker, audienceName } from "./audience";
import { ChildForm } from "./start";
import { Back, Chips, ErrorText, Loading, submit, useAction, useLoad } from "./ui";

type View = { name: "list" } | { name: "add" } | { name: "register" } | { name: "edit"; child: Child } | { name: "review"; id: string } | { name: "history" } | { name: "attempt"; item: HistoryItem };

export function ParentArea({ leave, noChildren }: { leave: () => void; noChildren: boolean }) {
  const [view, setView] = useState<View>(noChildren ? { name: "register" } : { name: "list" });
  const list = () => setView({ name: "list" });
  if (view.name === "add") return <AddMaterial back={list} created={(id) => setView({ name: "review", id })} />;
  if (view.name === "register") return <ChildForm back={list} done={list} />;
  if (view.name === "edit") return <ChildForm child={view.child} back={list} done={list} />;
  if (view.name === "review") return <Review key={view.id} id={view.id} back={list} />;
  if (view.name === "history") return <History back={list} open={(item) => setView({ name: "attempt", item })} />;
  if (view.name === "attempt") return <HistoryDetail item={view.item} back={() => setView({ name: "history" })} />;
  return <ParentHome go={setView} leave={leave} />;
}

function ParentHome({ go, leave }: { go: (view: View) => void; leave: () => void }) {
  const materials = useLoad(() => api<MaterialItem[]>("/materials"), "materials");
  const children = useLoad(() => api<Child[]>("/children"), "children");
  const action = useAction();
  const [only, setOnly] = useState("");
  const shown = materials.data?.filter((m) => !only || m.child_ids === null || m.child_ids.includes(only));

  const remove = (child: Child) => {
    if (!confirm(`Hapus profil ${child.nickname}? Semua nilai dan bintangnya ikut terhapus.`)) return;
    action.run(async () => {
      await api(`/children/${child.id}`, "DELETE");
      children.reload();
    });
  };

  return (
    <div className="app">
      <Back onClick={leave}>Keluar menu orang tua</Back>
      <h1>Menu orang tua</h1>
      <button className="btn" onClick={() => go({ name: "add" })}>Tambah materi</button>
      <button className="btn plain" onClick={() => go({ name: "history" })}>📋 Riwayat quiz</button>

      <h2>Materi</h2>
      {(children.data?.length ?? 0) > 1 && (
        <Chips label="Tampilkan untuk" value={only} onChange={setOnly} options={[{ value: "", label: "Semua" }, ...children.data!.map((c) => ({ value: c.id, label: `${c.avatar} ${c.nickname}` }))]} />
      )}
      {!shown ? (
        <Loading error={materials.error} retry={materials.reload} />
      ) : shown.length === 0 ? (
        <p>Belum ada materi.</p>
      ) : (
        shown.map((m) => (
          <button key={m.id} className={`card ${m.status === "draft" ? "sun" : "mint"}`} onClick={() => go({ name: "review", id: m.id })}>
            <span>
              <h3>{m.title}</h3>
              <small>
                {m.status === "draft" ? "Draf, belum terlihat anak" : "Sudah terbit"}, umur {m.age_group}, {m.question_count} soal
              </small>
              <small>
                Untuk {audienceName(m.child_ids, children.data ?? [])}
              </small>
            </span>
          </button>
        ))
      )}

      <h2>Anak</h2>
      {children.data?.map((c) => (
        <div key={c.id} className="row box">
          <span>{c.avatar} {c.nickname} ({c.age_group}) ⭐ {c.stars}</span>
          <span className="actions">
            <button className="link" onClick={() => go({ name: "edit", child: c })}>Ubah</button>
            <button className="link" onClick={() => remove(c)} disabled={action.busy}>Hapus</button>
          </span>
        </div>
      ))}
      <ErrorText message={action.error || children.error} />
      <button className="btn go" onClick={() => go({ name: "register" })}>➕ Daftarkan anak</button>
    </div>
  );
}

const MAX_TEXT = 30000;

function AddMaterial({ back, created }: { back: () => void; created: (id: string) => void }) {
  const [title, setTitle] = useState("");
  const [text, setText] = useState("");
  const [age, setAge] = useState<AgeGroup>("8-10");
  const [summary, setSummary] = useState(true);
  const [choice, setChoice] = useState(5);
  const [essay, setEssay] = useState(2);
  const [audience, setAudience] = useState<string[] | null>(null);
  const children = useLoad(() => api<Child[]>("/children"), "children");
  const action = useAction();

  // Umur mengikuti anak yang dipilih; masih bisa diganti.
  const pickAudience = (next: string[] | null) => {
    setAudience(next);
    const first = children.data?.find((c) => c.id === next?.[0]);
    if (first) setAge(first.age_group);
  };
  const essayCount = age === "5-7" ? 0 : essay;

  const save = () =>
    action.run(async () => {
      const { id } = await api<{ id: string }>("/materials", "POST", {
        title, text, age_group: age, summary, choice, essay: essayCount, child_ids: audience,
      });
      created(id);
    });

  return (
    <form className="app" onSubmit={submit(save)}>
      <Back onClick={back} />
      <h1>Tambah materi</h1>
      <label>
        Judul
        <input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={80} required />
      </label>
      <FilePicker
        onText={(found, name) => {
          setText((current) => [current.trim(), found].filter(Boolean).join("\n\n").slice(0, MAX_TEXT));
          setTitle((current) => current || name.slice(0, 80));
        }}
      />
      <label>
        Materi
        <textarea rows={10} value={text} onChange={(e) => setText(e.target.value)} maxLength={MAX_TEXT} placeholder="Tempel atau ketik materi di sini…" required />
        <span className="muted">{text.length} / {MAX_TEXT}. Jangan masukkan data pribadi.</span>
      </label>
      <AudiencePicker childList={children.data ?? []} value={audience} onChange={pickAudience} />
      <Chips label="Untuk umur" value={age} onChange={setAge} options={AGE_GROUPS.map((a) => ({ value: a, label: a.replace("-", "–") }))} />
      <Chips label="Rangkuman" value={summary ? "ya" : "tidak"} onChange={(v) => setSummary(v === "ya")} options={[{ value: "ya", label: "Buat" }, { value: "tidak", label: "Tidak usah" }]} />
      <Chips label="Soal pilihan ganda" value={choice} onChange={setChoice} options={[0, 3, 5, 10].map((n) => ({ value: n, label: String(n) }))} />
      {age === "5-7" ? (
        <p className="muted">Umur 5–7 hanya mendapat pilihan ganda.</p>
      ) : (
        <Chips label="Soal essay" value={essay} onChange={setEssay} options={[0, 2, 3, 5].map((n) => ({ value: n, label: String(n) }))} />
      )}
      <ErrorText message={action.error} />
      <button className="btn push" disabled={action.busy || audience?.length === 0 || (!summary && choice === 0 && essayCount === 0)}>
        {action.busy ? "AI sedang membuat, tunggu sebentar…" : "Buat dengan AI"}
      </button>
    </form>
  );
}

function Review({ id, back }: { id: string; back: () => void }) {
  const { data, error, reload, setData } = useLoad(() => api<Material>(`/materials/${id}`), id);
  const action = useAction();
  const children = useLoad(() => api<Child[]>("/children"), "children");
  const [uploading, setUploading] = useState(0);

  if (!data) {
    return (
      <div className="app">
        <Back onClick={back} />
        <Loading error={error} retry={reload} />
      </div>
    );
  }

  const draft = data.status === "draft";
  const change = (patch: Partial<Material>) => setData({ ...data, ...patch });
  const editQuestion = (i: number, patch: Partial<Question>) =>
    change({ questions: data.questions.map((q, j) => (j === i ? { ...q, ...patch } : q)) });
  const editChunk = (i: number, text: string) =>
    change({ summary: data.summary.map((c, j) => (j === i ? { ...c, text } : c)) });

  // Unggahan selesai belakangan, jadi perubahan diterapkan ke data terbaru.
  const setChunkImage = (i: number, image: string | null) =>
    setData((d) => d && { ...d, summary: d.summary.map((c, j) => (j === i ? { ...c, image } : c)) });
  const setQuestionImage = (questionId: string, image_id: string | null) =>
    setData((d) => d && { ...d, questions: d.questions.map((q) => (q.id === questionId ? { ...q, image_id } : q)) });
  const countUpload = (change: 1 | -1) => setUploading((n) => n + change);
  const locked = action.busy || uploading > 0;

  const setTimer = (seconds: number) =>
    action.run(async () => {
      await api(`/materials/${id}/timer`, "POST", { seconds });
      change({ timer_seconds: seconds });
    });

  const setAudience = (child_ids: string[] | null) => {
    // Belum ada yang dipilih: tampilkan dulu, simpan setelah ada pilihan.
    if (child_ids?.length === 0) return change({ child_ids });
    action.run(async () => {
      await api(`/materials/${id}/children`, "POST", { child_ids });
      change({ child_ids });
    });
  };

  const save = () => api(`/materials/${id}`, "PUT", { title: data.title, summary: data.summary, questions: data.questions });
  const setStatus = (status: string) => api(`/materials/${id}/status`, "POST", { status });

  const publish = () => action.run(async () => { await save(); await setStatus("published"); back(); });
  const keepDraft = () => action.run(async () => { await save(); back(); });
  const withdraw = () => action.run(async () => { await setStatus("draft"); reload(); });
  const remove = () => {
    if (!confirm(`Hapus "${data.title}" beserta nilai quiznya?`)) return;
    action.run(async () => { await api(`/materials/${id}`, "DELETE"); back(); });
  };

  return (
    <form className="app" onSubmit={submit(publish)}>
      <Back onClick={back} />
      <h1>{draft ? "Periksa dulu" : "Sudah terbit"}</h1>
      <p className="muted">
        {draft
          ? "Dibuat oleh AI, bisa salah. Perbaiki sebelum diterbitkan. Perubahan hilang bila keluar tanpa menyimpan."
          : "Tarik kembali menjadi draf untuk mengubah isinya."}
      </p>
      <AudiencePicker childList={children.data ?? []} value={data.child_ids} onChange={setAudience} />
      {data.questions.length > 0 && (
        <>
          <Chips label="Timer per soal" value={data.timer_seconds} onChange={setTimer} options={[0, 15, 30, 60, 120].map((n) => ({ value: n, label: n === 0 ? "Tanpa" : `${n} dtk` }))} />
          <p className="muted">Essay mendapat waktu 3 kali lipat. Pilihan timer langsung tersimpan.</p>
        </>
      )}
      <fieldset disabled={!draft || action.busy} style={{ gap: 14 }}>
        <label>
          Judul
          <input value={data.title} maxLength={80} onChange={(e) => change({ title: e.target.value })} required />
        </label>

        {data.summary.length > 0 && <h2>Rangkuman</h2>}
        {data.summary.map((chunk, i) => (
          <div key={i} className="stack">
            <label>
              <span>{chunk.icon} Bagian {i + 1}</span>
              <textarea rows={3} value={chunk.text} maxLength={600} onChange={(e) => editChunk(i, e.target.value)} required />
            </label>
            <Illustration materialId={id} image={chunk.image} editable={draft} onChange={(image) => setChunkImage(i, image)} onBusy={countUpload} />
            {draft && (
              <button type="button" className="link back" disabled={uploading > 0} onClick={() => change({ summary: data.summary.filter((_, j) => j !== i) })}>
                Buang bagian ini
              </button>
            )}
          </div>
        ))}

        {data.questions.map((q, i) => (
          <div key={q.id} className="box">
            <label>
              Soal {i + 1} ({q.kind === "choice" ? "pilihan ganda" : "essay"})
              <textarea rows={2} value={q.prompt} maxLength={500} onChange={(e) => editQuestion(i, { prompt: e.target.value })} required />
            </label>
            <Illustration materialId={id} image={q.image_id} editable={draft} onChange={(image) => setQuestionImage(q.id, image)} onBusy={countUpload} />
            {q.options?.map((option, n) => (
              <div key={n} className="row">
                <input type="radio" name={q.id} checked={q.correct_index === n} onChange={() => editQuestion(i, { correct_index: n })} aria-label={`Pilihan ${n + 1} benar`} />
                <input value={option} maxLength={200} aria-label={`Pilihan ${n + 1}`} onChange={(e) => editQuestion(i, { options: q.options!.map((o, m) => (m === n ? e.target.value : o)) })} required />
              </div>
            ))}
            {q.kind === "essay" && (
              <label>
                Poin jawaban yang diharapkan
                <textarea rows={3} value={q.answer_guide ?? ""} maxLength={1000} onChange={(e) => editQuestion(i, { answer_guide: e.target.value })} required />
              </label>
            )}
            {draft && (
              <button type="button" className="link back" onClick={() => change({ questions: data.questions.filter((_, j) => j !== i) })}>
                Buang soal ini
              </button>
            )}
          </div>
        ))}
      </fieldset>
      <ErrorText message={action.error} />
      {draft ? (
        <>
          <button className="btn go" disabled={locked}>Terbitkan untuk anak</button>
          <button type="button" className="btn plain" onClick={keepDraft} disabled={locked}>Simpan draf</button>
        </>
      ) : (
        <button type="button" className="btn plain" onClick={withdraw} disabled={action.busy}>Tarik kembali jadi draf</button>
      )}
      <button type="button" className="link" onClick={remove} disabled={action.busy}>Hapus materi</button>
    </form>
  );
}
