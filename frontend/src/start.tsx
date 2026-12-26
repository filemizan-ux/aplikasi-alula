import { useState } from "react";
import { AGE_GROUPS, api, login, type AgeGroup, type Child } from "./api";
import { Back, Chips, ErrorText, submit, Tunas, useAction } from "./ui";

const AVATARS = ["🦊", "🐳", "🐼", "🦁", "🐰", "🦄", "🐸", "🐯"];
const CARD_COLORS = ["berry", "sky", "mint", "lilac", "sun"];

export function FamilyLogin({ done }: { done: () => void }) {
  const [code, setCode] = useState("");
  const { busy, error, run } = useAction();
  return (
    <form className="app entry center" onSubmit={submit(() => run(async () => { await login("family", code); done(); }))}>
      <Tunas size={140} />
      <h1>Belajar Alula</h1>
      <p>Orang tua, masukkan kode keluarga. Cukup sekali di perangkat ini.</p>
      <label>
        Kode keluarga
        <input type="password" value={code} onChange={(e) => setCode(e.target.value)} autoComplete="current-password" required />
      </label>
      <ErrorText message={error} />
      <button className="btn" disabled={busy}>Masuk</button>
    </form>
  );
}

export function ParentLogin({ done, back }: { done: () => void; back: () => void }) {
  const [pin, setPin] = useState("");
  const { busy, error, run } = useAction();
  return (
    <form className="app entry" onSubmit={submit(() => run(async () => { await login("parent", pin); done(); }))}>
      <Back onClick={back} />
      <Tunas />
      <h1 className="center">Menu orang tua</h1>
      <label>
        PIN orang tua
        <input type="password" value={pin} onChange={(e) => setPin(e.target.value)} autoComplete="off" autoFocus required />
      </label>
      <ErrorText message={error} />
      <button className="btn" disabled={busy}>Buka</button>
    </form>
  );
}

export function ChildForm({ child, done, back }: { child?: Child; done: () => void; back: () => void }) {
  const [nickname, setNickname] = useState(child?.nickname ?? "");
  const [avatar, setAvatar] = useState(child?.avatar ?? AVATARS[0]);
  const [age, setAge] = useState<AgeGroup>(child?.age_group ?? "5-7");
  const { busy, error, run } = useAction();

  const save = () =>
    run(async () => {
      const data = { nickname, avatar, age_group: age };
      await (child ? api(`/children/${child.id}`, "PUT", data) : api("/children", "POST", data));
      done();
    });

  return (
    <form className="app" onSubmit={submit(save)}>
      <Back onClick={back} />
      <Tunas />
      <h1 className="center">{child ? "Ubah data anak" : "Daftarkan anak"}</h1>
      <label>
        Nama panggilan
        <input value={nickname} onChange={(e) => setNickname(e.target.value)} maxLength={30} autoComplete="off" required />
      </label>
      <Chips label="Pilih teman" value={avatar} onChange={setAvatar} options={AVATARS.map((a) => ({ value: a, label: a }))} />
      <Chips label="Umur" value={age} onChange={setAge} options={AGE_GROUPS.map((a) => ({ value: a, label: `${a.replace("-", "–")} tahun` }))} />
      <ErrorText message={error} />
      <button className="btn" disabled={busy || !nickname.trim()}>{child ? "Simpan" : "Daftarkan"}</button>
    </form>
  );
}

export function WhoLearns({ profiles, pick, parent }: {
  profiles: Child[];
  pick: (child: Child) => void;
  parent: () => void;
}) {
  return (
    <div className="app">
      <Tunas size={130} />
      <h1 className="center">{profiles.length > 0 ? "Siapa yang belajar?" : "Belum ada anak"}</h1>
      {profiles.length === 0 && <p className="center">Orang tua, masuk dulu untuk mendaftarkan anak.</p>}
      {profiles.map((child, i) => (
        <button key={child.id} className={`card ${CARD_COLORS[i % CARD_COLORS.length]}`} onClick={() => pick(child)}>
          <span className="icon">{child.avatar}</span>
          <h3>{child.nickname}</h3>
        </button>
      ))}
      <button className={`btn push ${profiles.length > 0 ? "plain" : ""}`} onClick={parent}>🔒 Masuk sebagai orang tua</button>
    </div>
  );
}
