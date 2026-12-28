// SPDX-License-Identifier: AGPL-3.0-or-later
import { useRef, useState } from "react";
import { type GymForm, fromForm, OTHER_KINDS, type OtherKind, toForm } from "../lib/gymform";
import { nowIso, uuidv7 } from "../lib/ids";
import { LOCAL_BUILD } from "../lib/local";
import { barbellTotals } from "../lib/plates";
import { save, saveLeaving } from "../lib/store";
import { AskAbout } from "./Chat";
import { useAround } from "./Groups";
import { Icon, type Leave, LoadField, NumberField, Page, useLeaving, useStore, useT, useUnits } from "../ui";

export function GymEdit(props: { id?: string }) {
  const state = useStore();
  const t = useT();
  const u = useUnits();
  const [id] = useState(() => props.id ?? uuidv7());
  const stored = state.gyms.get(id);
  const [form, setForm] = useState<GymForm>(() => ({ ...toForm(stored), ...(stored ? {} : { name: t("gym.mine") }) }));
  const [isDefault, setDefault] = useState(state.profile.default_gym_id === id || state.gyms.size === 0);
  const [saved, setSaved] = useState(false);
  const [dirty, setDirty] = useState(false);
  const groups = useAround()?.groups ?? [];
  const patch = (p: Partial<GymForm>) => {
    setForm({ ...form, ...p });
    setSaved(false);
    setDirty(true);
  };
  const names = Object.fromEntries(OTHER_KINDS.map((k) => [k, t(`kind.${k}`)])) as Record<OtherKind, string>;
  // Nothing typed is lost for want of a name.
  const preview = fromForm(form.name.trim() ? form : { ...form, name: stored?.name ?? t("gym.mine") }, stored, id, nowIso(), names, u.load);
  const mine = !stored || stored.owner_user_id === undefined || stored.owner_user_id === state.me?.id;
  const store = () => {
    save("gym", preview);
    if (isDefault && state.profile.default_gym_id !== id) save("profile", { ...state.profile, default_gym_id: id, updated_at: nowIso() });
    setSaved(true);
    setDirty(false);
  };
  // As in a routine, leaving the page keeps the changes.
  const leave = useRef<Leave>(() => {});
  leave.current = (closing) => {
    if (!dirty) return;
    store();
    if (closing) saveLeaving("gym", preview);
  };
  useLeaving(leave);
  const unit = { unit: u.mass };
  const imperial = u.system === "imperial";
  const totals = barbellTotals(preview);
  return (
    <Page
      narrow
      title={t("more.gym")}
      back="/more/training"
      actions={
        <button className="primary" onClick={store}>
          {saved ? t("gym.saved") : t("gym.save")}
        </button>
      }
    >
      <input aria-label={t("gym.name")} placeholder={t("gym.name")} value={form.name} onChange={(e) => patch({ name: e.target.value })} />
      {mine && groups.length > 1 ? (
        groups.map((g) => (
          <label key={g.id} className="check">
            <input
              type="checkbox"
              checked={form.shared && (form.groups ?? groups.map((x) => x.id)).includes(g.id)}
              onChange={(e) => {
                const now = form.shared ? (form.groups ?? groups.map((x) => x.id)) : [];
                const next = e.target.checked ? [...now, g.id] : now.filter((x) => x !== g.id);
                patch({ shared: next.length > 0, groups: next });
              }}
            />
            {t("gym.sharedWith", { name: g.name || t("groups.main") })}
          </label>
        ))
      ) : LOCAL_BUILD ? null : (
        <label className="check">
          <input type="checkbox" checked={form.shared} disabled={!mine} onChange={(e) => patch({ shared: e.target.checked, groups: undefined })} />
          {t("gym.shared")}
        </label>
      )}
      <label className="check">
        <input type="checkbox" checked={isDefault} onChange={(e) => { setDefault(e.target.checked); setSaved(false); setDirty(true); }} />
        {t("gym.default")}
      </label>
      {stored && <AskAbout gym={id} label={t("chat.openGym")} words={t("chat.aboutGym")} />}

      <h2>{t("gym.bars")}</h2>
      {form.bars.map((b, i) => (
        <div key={b.id} className="set-line">
          <input className="grow" aria-label={t("gym.bar")} placeholder={t("gym.bar")} value={b.name} onChange={(e) => patch({ bars: form.bars.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)) })} />
          <LoadField value={b.kg} label={t("gym.barKg", unit)} placeholder={u.mass} onChange={(v) => patch({ bars: form.bars.map((x, j) => (j === i ? { ...x, kg: v } : x)) })} />
          <button className="ghost" aria-label={t("gym.remove")} onClick={() => patch({ bars: form.bars.filter((_, j) => j !== i) })}><Icon name="close" size={20} /></button>
        </div>
      ))}
      <button className="link" onClick={() => patch({ bars: [...form.bars, { id: uuidv7(), name: "", kg: imperial ? u.storedLoad(45) : 20 }] })}><Icon name="plus" size={20} />{t("gym.add")}</button>

      <h2>{t("gym.plates")}</h2>
      {form.plates.map((p, i) => (
        <div key={p.id} className="set-line">
          <LoadField value={p.kg} label={t("gym.plateKg", unit)} placeholder={t("gym.plateKg", unit)} onChange={(v) => patch({ plates: form.plates.map((x, j) => (j === i ? { ...x, kg: v } : x)) })} />
          <span className="x">×</span>
          <NumberField integer value={p.count} label={t("gym.count")} placeholder={t("gym.count")} onChange={(v) => patch({ plates: form.plates.map((x, j) => (j === i ? { ...x, count: v } : x)) })} />
          <button className="ghost" aria-label={t("gym.remove")} onClick={() => patch({ plates: form.plates.filter((_, j) => j !== i) })}><Icon name="close" size={20} /></button>
        </div>
      ))}
      <button className="link" onClick={() => patch({ plates: [...form.plates, { id: uuidv7(), kg: null, count: 2 }] })}><Icon name="plus" size={20} />{t("gym.add")}</button>
      {totals.length > 1 && <p className="muted">{t("gym.totals", { list: totals.slice(0, 40).map((v) => u.number(u.shownLoad(v))).join(", ") + (totals.length > 40 ? "…" : "") })}</p>}

      <h2>{t("gym.dumbbells")}</h2>
      {form.dumbbells.map((d, i) => (
        <div key={d.id} className="set-line">
          <LoadField value={d.from} label={t("gym.from", unit)} placeholder={t("gym.from", unit)} onChange={(v) => patch({ dumbbells: form.dumbbells.map((x, j) => (j === i ? { ...x, from: v } : x)) })} />
          <LoadField value={d.to} label={t("gym.to", unit)} placeholder={t("gym.to", unit)} onChange={(v) => patch({ dumbbells: form.dumbbells.map((x, j) => (j === i ? { ...x, to: v } : x)) })} />
          <LoadField value={d.step} label={t("gym.step", unit)} placeholder={t("gym.step", unit)} onChange={(v) => patch({ dumbbells: form.dumbbells.map((x, j) => (j === i ? { ...x, step: v } : x)) })} />
          <button className="ghost" aria-label={t("gym.remove")} onClick={() => patch({ dumbbells: form.dumbbells.filter((_, j) => j !== i) })}><Icon name="close" size={20} /></button>
        </div>
      ))}
      <button className="link" onClick={() => patch({ dumbbells: [...form.dumbbells, { id: uuidv7(), ...(imperial ? { from: u.storedLoad(5), to: u.storedLoad(50), step: u.storedLoad(5) } : { from: 2, to: 30, step: 2 }) }] })}><Icon name="plus" size={20} />{t("gym.add")}</button>

      <h2>{t("gym.other")}</h2>
      {OTHER_KINDS.map((k) => (
        <label key={k} className="check">
          <input
            type="checkbox"
            checked={form.others.includes(k)}
            onChange={(e) => patch({ others: e.target.checked ? [...form.others, k] : form.others.filter((x) => x !== k) })}
          />
          {t(`kind.${k}`)}
        </label>
      ))}
    </Page>
  );
}
