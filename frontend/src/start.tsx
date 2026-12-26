import { useState } from "react";
import { AGE_GROUPS, api, isParent, leaveParent, login, type AgeGroup, type Child } from "./api";
import { Back, Chips, ErrorText, submit, Tunas, useAction } from "./ui";

const AVATARS = ["🦊", "🐳", "🐼", "🦁", "🐰", "🦄", "🐸", "🐯"];
const CARD_COLORS = ["berry", "sky", "mint", "lilac", "sun"];

export function FamilyLogin({ done }: { done: () => void }) {
  const [code, setCode] = useState("");
  const { busy, error, run } = useAction();
  return (
    <form className="app center" onSubmit={submit(() => run(async () => { await login("family", code); done(); }))}>
      <div className="push"><Tunas size={140} /></div>
      <h1>Belajar Alula</h1>
      <p>Orang tua, masukkan kode keluarga. Cukup sekali di perangkat ini.</p>
      <label>
        Kode keluarga
        <input type="password" value={code} onChange={(e) => setCode(e.target.value)} autoComplete="current-password" required />
      </label>
      <ErrorText message={error} />
      <button className="btn push" disabled={busy}>Masuk</button>
    </form>
  );
}

export function ParentLogin({ done, back }: { done: () => void; back: () => void }) {
  const [pin, setPin] = useState("");
  const { busy, error, run } = useAction();
  return (
    <form className="app" onSubmit={submit(() => run(async () => { await login("parent", pin); done(); }))}>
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

export function RegisterChild({ done, back }: { done: (child: Child) => void; back?: () => void }) {
  const [nickname, setNickname] = useState("");
  const [avatar, setAvatar] = useState(AVATARS[0]);
  const [age, setAge] = useState<AgeGroup>("5-7");
  const [pin, setPin] = useState("");
  // Bila sudah di menu orang tua, PIN tidak diminta lagi.
  const [alreadyParent] = useState(isParent);
  const { busy, error, run } = useAction();

  const save = () =>
    run(async () => {
      if (!isParent()) await login("parent", pin);
      try {
        const { id } = await api<{ id: string }>("/children", "POST", { nickname, avatar, age_group: age });
        done({ id, nickname: nickname.trim(), avatar, age_group: age, stars: 0 });
      } finally {
        if (!alreadyParent) leaveParent();
      }
    });

  return (
    <form className="app" onSubmit={submit(save)}>
      {back && <Back onClick={back} />}
      <Tunas />
      <h1 className="center">Daftarkan anak</h1>
      <label>
        Nama panggilan
        <input value={nickname} onChange={(e) => setNickname(e.target.value)} maxLength={30} autoComplete="off" required />
      </label>
      <Chips label="Pilih teman" value={avatar} onChange={setAvatar} options={AVATARS.map((a) => ({ value: a, label: a }))} />
      <Chips label="Umur" value={age} onChange={setAge} options={AGE_GROUPS.map((a) => ({ value: a, label: `${a.replace("-", "–")} tahun` }))} />
      {!alreadyParent && (
        <label>
          PIN orang tua
          <input type="password" value={pin} onChange={(e) => setPin(e.target.value)} autoComplete="off" required />
        </label>
      )}
      <ErrorText message={error} />
      <button className="btn push" disabled={busy || !nickname.trim()}>Daftarkan</button>
    </form>
  );
}

export function WhoLearns({ profiles, pick, register, parent }: {
  profiles: Child[];
  pick: (child: Child) => void;
  register: () => void;
  parent: () => void;
}) {
  return (
    <div className="app">
      <Tunas size={130} />
      <h1 className="center">Siapa yang belajar?</h1>
      {profiles.map((child, i) => (
        <button key={child.id} className={`card ${CARD_COLORS[i % CARD_COLORS.length]}`} onClick={() => pick(child)}>
          <span className="icon">{child.avatar}</span>
          <h3>{child.nickname}</h3>
        </button>
      ))}
      <button className="btn go" onClick={register}>➕ Daftarkan anak</button>
      <button className="btn plain push" onClick={parent}>🔒 Masuk sebagai orang tua</button>
    </div>
  );
}
