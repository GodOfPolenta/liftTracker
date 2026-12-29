// SPDX-License-Identifier: AGPL-3.0-or-later
import { useRef, useState } from "react";
import { type GymForm, fromForm, OTHER_KINDS, type OtherKind, toForm } from "../lib/gymform";
import { canEdit, chooseGym, type GymContents, isMine, saveCopy } from "../lib/gyms";
import { nowIso, uuidv7 } from "../lib/ids";
import { LOCAL_BUILD, SERVER } from "../lib/local";
import type { MessageKey } from "../lib/messages";
import { barbellTotals } from "../lib/plates";
import { ask } from "../lib/question";
import { getState, save, saveLeaving } from "../lib/store";
import { AskAbout } from "./Chat";
import { useAround } from "./Groups";
import { ShareCode } from "./GymCode";
import { closesOnEnter, goBack, Heads, Icon, type Leave, LoadField, navigate, NumberField, Page, useLeaving, useStore, useT, useUnits } from "../ui";

/** A gym: to change, or only to look at when it is someone else's. */
export function GymPage(props: { id?: string }) {
  const state = useStore();
  // Decided once: a permission taken back while one writes does not take the page away.
  const [shown] = useState(() => {
    const gym = props.id ? state.gyms.get(props.id) : undefined;
    return gym && !canEdit(gym, state.me?.id);
  });
  return shown ? <GymView id={props.id!} /> : <GymEdit id={props.id} />;
}

/** What is in a gym, to read. */
export function Contents(props: { gym: GymContents }) {
  const t = useT();
  const u = useUnits();
  const { gym } = props;
  const form = toForm(gym);
  const known = ["barbell", "plate", "adjustable_dumbbell"];
  const list = (title: MessageKey, items: string[]) =>
    items.length > 0 && (
      <>
        <h2>{t(title)}</h2>
        <ul className="plain">{items.map((text, i) => <li key={i}>{text}</li>)}</ul>
      </>
    );
  return (
    <>
      {gym.equipment.length === 0 && <p>{t("gym.empty")}</p>}
      {list("gym.bars", form.bars.map((b) => (b.kg === null || b.name === u.load(b.kg) ? b.name : `${b.name} · ${u.load(b.kg)}`)))}
      {list("gym.plates", form.plates.filter((p) => p.kg !== null).map((p) => `${p.count} × ${u.load(p.kg!)}`))}
      {list("gym.dumbbells", form.dumbbells.filter((d) => d.from !== null && d.to !== null).map((d) => `${u.load(d.from!)} – ${u.load(d.to!)}`))}
      {list("gym.other", gym.equipment.filter((e) => !known.includes(e.kind)).map((e) => e.name))}
    </>
  );
}

function GymView(props: { id: string }) {
  const state = useStore();
  const t = useT();
  const gym = state.gyms.get(props.id)!;
  const used = state.profile.default_gym_id === gym.id;
  const edit = async () => {
    if (!(await ask({ text: t("gym.copyAsk"), action: t("gym.copy") }))) return;
    const now = getState().gyms.get(props.id);
    if (now) navigate(`/more/gym/${saveCopy(now, t("gym.copyName", { name: now.name }))}`, { replace: true });
  };
  return (
    <Page narrow title={gym.name} back="/more/training" actions={<button onClick={() => void edit()}>{t("gym.edit")}</button>}>
      <p className="muted">{t("gym.othersHelp")}</p>
      {used ? (
        <p className="in-use"><Icon name="check" size={20} />{t("gym.inUse")}</p>
      ) : (
        <button className="primary big" onClick={() => chooseGym(gym.id)}>{t("gym.default")}</button>
      )}
      <AskAbout gym={gym.id} label={t("chat.openGym")} words={t("chat.aboutGym")} />
      <Contents gym={gym} />
    </Page>
  );
}

function GymEdit(props: { id?: string }) {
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
  const mine = !stored || isMine(stored, state.me?.id);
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
  const remove = async () => {
    if (!(await ask({ text: t(form.shared ? "gym.deleteShared" : "gym.deleteConfirm"), action: t("gym.delete"), danger: true }))) return;
    const now = getState().gyms.get(id);
    if (!now) return;
    leave.current = () => {};
    save("gym", { ...now, updated_at: nowIso(), deleted_at: nowIso() });
    if (getState().profile.default_gym_id === id) chooseGym(null);
    goBack("/more/training");
  };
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
      <input {...closesOnEnter} aria-label={t("gym.name")} placeholder={t("gym.name")} value={form.name} onChange={(e) => patch({ name: e.target.value })} />
      {SERVER && stored && mine && form.shared && <p className="muted">{t("gym.ownerYou")}</p>}
      {!mine ? (
        <p className="muted">{t("gym.othersOpen")}</p>
      ) : groups.length > 1 ? (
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
          <input type="checkbox" checked={form.shared} onChange={(e) => patch({ shared: e.target.checked, groups: undefined })} />
          {t("gym.shared")}
        </label>
      )}
      {mine && form.shared && (
        <>
          <label className="check">
            <input type="checkbox" checked={form.othersCanEdit} onChange={(e) => patch({ othersCanEdit: e.target.checked })} />
            {t("gym.othersEdit")}
          </label>
          {!form.othersCanEdit && <p className="muted">{t("gym.sharedHelp")}</p>}
        </>
      )}
      {SERVER && stored && mine && <ShareCode id={id} before={() => dirty && store()} />}
      <label className="check">
        <input type="checkbox" checked={isDefault} onChange={(e) => { setDefault(e.target.checked); setSaved(false); setDirty(true); }} />
        {t("gym.default")}
      </label>
      {stored && <AskAbout gym={id} label={t("chat.openGym")} words={t("chat.aboutGym")} />}

      <h2>{t("gym.bars")}</h2>
      {form.bars.length > 0 && <Heads first="name" of={[t("common.name"), u.mass]} />}
      {form.bars.map((b, i) => (
        <div key={b.id} className="set-line">
          <input {...closesOnEnter} className="grow" aria-label={t("gym.bar")} placeholder={t("gym.bar")} value={b.name} onChange={(e) => patch({ bars: form.bars.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)) })} />
          <LoadField value={b.kg} label={t("gym.barKg", unit)} placeholder={u.mass} onChange={(v) => patch({ bars: form.bars.map((x, j) => (j === i ? { ...x, kg: v } : x)) })} />
          <button className="ghost" aria-label={t("gym.remove")} onClick={() => patch({ bars: form.bars.filter((_, j) => j !== i) })}><Icon name="close" size={20} /></button>
        </div>
      ))}
      <button className="link" onClick={() => patch({ bars: [...form.bars, { id: uuidv7(), name: "", kg: imperial ? u.storedLoad(45) : 20 }] })}><Icon name="plus" size={20} />{t("gym.add")}</button>

      <h2>{t("gym.plates")}</h2>
      {form.plates.length > 0 && <Heads between="×" of={[t("gym.plateKg", unit), t("gym.count")]} />}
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
      {form.dumbbells.length > 0 && <Heads of={[t("gym.from", unit), t("gym.to", unit), t("gym.step", unit)]} />}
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
      {SERVER && stored && mine && form.shared && <ShareCode owner id={id} before={() => dirty && store()} />}
      {stored && mine && <button className="link danger" onClick={() => void remove()}>{t("gym.delete")}</button>}
    </Page>
  );
}
