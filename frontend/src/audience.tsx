import type { Child } from "./api";

/** `null` = semua anak, termasuk yang didaftarkan kemudian. */
export function AudiencePicker({ childList, value, onChange }: {
  childList: Child[];
  value: string[] | null;
  onChange: (value: string[] | null) => void;
}) {
  if (childList.length === 0) return null;
  const toggle = (id: string) => {
    const chosen = value ?? [];
    onChange(chosen.includes(id) ? chosen.filter((c) => c !== id) : [...chosen, id]);
  };
  return (
    <fieldset>
      <legend>Untuk siapa</legend>
      <div className="chips">
        <button type="button" className="chip" aria-pressed={value === null} onClick={() => onChange(null)}>
          Semua anak
        </button>
        {childList.map((c) => (
          <button type="button" key={c.id} className="chip" aria-pressed={value?.includes(c.id) ?? false} onClick={() => toggle(c.id)}>
            {c.avatar} {c.nickname}
          </button>
        ))}
      </div>
      {value?.length === 0 && <span className="muted">Pilih minimal satu anak.</span>}
    </fieldset>
  );
}

export function audienceName(childIds: string[] | null, childList: Child[]) {
  if (childIds === null) return "semua anak";
  const names = childList.filter((c) => childIds.includes(c.id)).map((c) => c.nickname);
  return names.length > 0 ? names.join(", ") : "belum ada anak";
}
