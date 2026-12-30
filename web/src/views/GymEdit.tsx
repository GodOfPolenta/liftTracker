// SPDX-License-Identifier: AGPL-3.0-or-later
import { Fragment, useRef, useState } from "react";
import { countPlates, type GymForm, fromForm, incomplete, inUnit, nextRange, OTHER_KINDS, type OtherKind, type Part, plateSizes, togglePlate, toForm, usualBar } from "../lib/gymform";
import { canEdit, chooseGym, type GymContents, isMine, itemText, saveCopy } from "../lib/gyms";
import { nowIso, uuidv7 } from "../lib/ids";
import { LOCAL_BUILD, SERVER } from "../lib/local";
import type { MessageKey } from "../lib/messages";
import { barbellTotals } from "../lib/plates";
import { ask } from "../lib/question";
import { getState, save, saveLeaving } from "../lib/store";
import { type System, type Units, unitsOf } from "../lib/units";
import { AskAbout } from "./Chat";
import { useAround } from "../lib/around";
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
      {list("gym.bars", form.bars.map((b) => (b.kg === null || b.name === u.marked(b.kg) ? b.name : `${b.name} · ${u.marked(b.kg)}`)))}
      {list("gym.plates", form.plates.filter((p) => p.kg !== null).map((p) => (p.unlimited ? `${u.marked(p.kg!)} · ${t("gym.endless")}` : `${p.count} × ${u.marked(p.kg!)}`)))}
      {list("gym.dumbbells", form.dumbbells.filter((d) => d.from !== null && d.to !== null).map((d) => `${u.marked(d.from!)} – ${u.marked(d.to!)}${d.step ? ` (+${u.marked(d.step)})` : ""}`))}
      {list("gym.other", gym.equipment.filter((e) => !known.includes(e.kind)).map((e) => itemText(e, u.marked, t("gym.endless"))))}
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
  const [typed, setForm] = useState<GymForm>(() => ({ ...toForm(stored, u.system), ...(stored ? {} : { name: t("gym.mine") }) }));
  const [isDefault, setDefault] = useState(state.profile.default_gym_id === id || state.gyms.size === 0);
  const [saved, setSaved] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [size, setSize] = useState<number | null>(null);
  // A size typed and not added is meant all the same.
  const form = size && size >= 0.1 && typed.counted === false && !typed.plates.some((p) => p.kg === size) ? togglePlate(typed, size) : typed;
  const [checked, setChecked] = useState(false);
  const groups = useAround().around?.groups ?? [];
  const patch = (p: Partial<GymForm>) => {
    setForm({ ...form, ...p });
    setSaved(false);
    setDirty(true);
  };
  const names = Object.fromEntries(OTHER_KINDS.map((k) => [k, t(`kind.${k}`)])) as Record<OtherKind, string>;
  // Nothing typed is lost for want of a name.
  const preview = fromForm(form.name.trim() ? form : { ...form, name: stored?.name ?? t("gym.mine") }, stored, id, nowIso(), names, u.marked);
  const mine = !stored || isMine(stored, state.me?.id);
  const store = () => {
    save("gym", preview);
    if (isDefault && state.profile.default_gym_id !== id) save("profile", { ...state.profile, default_gym_id: id, updated_at: nowIso() });
    setForm(form);
    setSize(null);
    setChecked(true);
    setSaved(incomplete(form).length === 0);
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
  const of = Object.fromEntries(Object.entries(form.units).map(([part, system]) => [part, unitsOf({ unit_system: system }, u.locale)])) as Record<Part, Units>;
  // The sizes tapped in one unit are not those of the other: each comes back with its unit.
  const tapped = useRef<Partial<Record<System, GymForm["plates"]>>>({});
  const choose = (part: Part, unit: System) => {
    if (form.units[part] === unit) return;
    if (part !== "plates" || form.counted !== false) return patch(inUnit(form, part, unit));
    tapped.current[form.units.plates] = form.plates;
    setSize(null);
    patch({ ...inUnit({ ...form, plates: [] }, part, unit), plates: tapped.current[unit] ?? [] });
  };
  const unitSwitch = (part: Part, name: string) => (
    <span className="chips unit-switch" role="group" aria-label={t("gym.unitOf", { part: name })}>
      {(["metric", "imperial"] as const).map((x) => (
        <button key={x} aria-pressed={form.units[part] === x} onClick={() => choose(part, x)}>{x === "metric" ? "kg" : "lb"}</button>
      ))}
    </span>
  );
  const totals = barbellTotals(preview);
  const wrong = (part: Part) => checked && incomplete(form).includes(part) && <p className="error" role="alert">{t("gym.incomplete")}</p>;
  // Where plates never run out the list goes on in the same way.
  const most = 8;
  const total = (kg: number) => u.number(of.plates.shownLoad(kg));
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

      <div className="part-head"><h2>{t("gym.bars")}</h2>{unitSwitch("bars", t("gym.bars"))}</div>
      {form.bars.length > 0 && <Heads first="name" of={[t("common.name"), of.bars.mass]} />}
      {form.bars.map((b, i) => (
        <div key={b.id} className="set-line">
          <input {...closesOnEnter} className="grow" aria-label={t("gym.bar")} placeholder={t("gym.bar")} value={b.name} onChange={(e) => patch({ bars: form.bars.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)) })} />
          <LoadField units={of.bars} value={b.kg} label={t("gym.barKg", { unit: of.bars.mass })} placeholder={of.bars.mass} onChange={(v) => patch({ bars: form.bars.map((x, j) => (j === i ? { ...x, kg: v } : x)) })} />
          <button className="ghost" aria-label={t("gym.remove")} onClick={() => patch({ bars: form.bars.filter((_, j) => j !== i) })}><Icon name="close" size={20} /></button>
        </div>
      ))}
      {wrong("bars")}
      <button className="link" aria-label={`${t("gym.add")}: ${t("gym.bars")}`} onClick={() => patch({ bars: [...form.bars, { id: uuidv7(), name: "", kg: usualBar(form.units.bars) }] })}><Icon name="plus" size={20} />{t("gym.add")}</button>

      <div className="part-head"><h2>{t("gym.plates")}</h2>{unitSwitch("plates", t("gym.plates"))}</div>
      <div className="chips even" role="group" aria-label={t("gym.howMany")}>
        <button aria-pressed={form.counted === false} onClick={() => patch(countPlates(form, false))}>{t("gym.enough")}</button>
        <button aria-pressed={form.counted === true} onClick={() => patch(countPlates(form, true))}>{t("gym.counted")}</button>
      </div>
      {form.counted === false && (
        <>
          <p className="muted">{t("gym.enoughHelp")}</p>
          <div className="chips sizes" role="group" aria-label={t("gym.plateKg", { unit: of.plates.mass })}>
            {plateSizes(typed).map((kg) => {
              const plate = typed.plates.find((p) => p.kg === kg);
              return (
                <button key={kg} aria-pressed={plate !== undefined} aria-label={of.plates.load(kg)} onClick={() => patch(togglePlate(form, kg))}>
                  {u.number(of.plates.shownLoad(kg))}{plate && !plate.unlimited && ` × ${plate.count}`}
                </button>
              );
            })}
          </div>
          <div className="set-line">
            <LoadField units={of.plates} value={size} label={`${t("gym.otherSize")} (${of.plates.mass})`} placeholder={`${t("gym.otherSize")} (${of.plates.mass})`} onChange={(v) => { setSize(v); setSaved(false); setDirty(true); }} />
            <button aria-label={`${t("gym.add")}: ${t("gym.otherSize")}`} disabled={!size || size < 0.1} onClick={() => { patch({}); setSize(null); }}>{t("gym.add")}</button>
          </div>
        </>
      )}
      {form.counted && (
        <>
          <p className="muted">{t("gym.countedHelp")}</p>
          {form.plates.length > 0 && <Heads between="×" of={[t("gym.plateKg", { unit: of.plates.mass }), t("gym.count")]} />}
          {form.plates.map((p, i) => (
            <div key={p.id} className="set-line">
              <LoadField units={of.plates} value={p.kg} label={t("gym.plateKg", { unit: of.plates.mass })} placeholder={t("gym.plateKg", { unit: of.plates.mass })} onChange={(v) => patch({ plates: form.plates.map((x, j) => (j === i ? { ...x, kg: v } : x)) })} />
              <span className="x">×</span>
              <NumberField integer value={p.count} label={t("gym.count")} placeholder={t("gym.count")} onChange={(v) => patch({ plates: form.plates.map((x, j) => (j === i ? { ...x, count: v } : x)) })} />
              <button className="ghost" aria-label={t("gym.remove")} onClick={() => patch({ plates: form.plates.filter((_, j) => j !== i) })}><Icon name="close" size={20} /></button>
            </div>
          ))}
          {wrong("plates")}
      <button className="link" aria-label={`${t("gym.add")}: ${t("gym.plates")}`} onClick={() => patch({ plates: [...form.plates, { id: uuidv7(), kg: null, count: 2, unlimited: false }] })}><Icon name="plus" size={20} />{t("gym.add")}</button>
        </>
      )}
      {totals.length > 1 && of.bars.system === of.plates.system && <p className="muted">{t("gym.totals", { list: `${totals.slice(0, most).map(total).join(", ")}${totals.length > most ? "…" : ""}${form.counted && totals.length > most ? ` ${t("gym.upTo", { most: total(totals.at(-1)!) })}` : ""} ${of.plates.mass}` })}</p>}

      <div className="part-head"><h2>{t("gym.dumbbells")}</h2>{unitSwitch("dumbbells", t("gym.dumbbells"))}</div>
      {form.dumbbells.length > 0 && <Heads of={(["gym.from", "gym.to", "gym.step"] as const).map((k) => t(k, { unit: of.dumbbells.mass }))} />}
      {form.dumbbells.map((d, i) => (
        <div key={d.id} className="set-line">
          {(["from", "to", "step"] as const).map((k) => (
            <LoadField key={k} units={of.dumbbells} value={d[k]} label={t(`gym.${k}`, { unit: of.dumbbells.mass })} placeholder={t(`gym.${k}`, { unit: of.dumbbells.mass })} onChange={(v) => patch({ dumbbells: form.dumbbells.map((x, j) => (j === i ? { ...x, [k]: v } : x)) })} />
          ))}
          <button className="ghost" aria-label={t("gym.remove")} onClick={() => patch({ dumbbells: form.dumbbells.filter((_, j) => j !== i) })}><Icon name="close" size={20} /></button>
        </div>
      ))}
      {form.dumbbells.length > 0 && <p className="muted">{t("gym.dumbbellsHelp")}</p>}
      {wrong("dumbbells")}
      <button className="link" aria-label={`${t("gym.add")}: ${t("gym.dumbbells")}`} onClick={() => patch({ dumbbells: [...form.dumbbells, nextRange(form)] })}><Icon name="plus" size={20} />{t("gym.add")}</button>

      <h2>{t("gym.other")}</h2>
      {OTHER_KINDS.map((k) => (
        <Fragment key={k}>
          <label className="check">
            <input
              type="checkbox"
              checked={form.others.includes(k)}
              onChange={(e) => patch({ others: e.target.checked ? [...form.others, k] : form.others.filter((x) => x !== k) })}
            />
            {t(`kind.${k}`)}
          </label>
          {(k === "cable_stack" || k === "machine") && form.others.includes(k) && !form.steps[k].several && (
            <div className="set-line gym-step">
              <span className="grow" aria-hidden="true">{t("gym.stepName")}</span>
              <LoadField units={of[k]} value={form.steps[k].kg} label={`${t(`kind.${k}`)}: ${t("gym.step", { unit: of[k].mass })}`} placeholder={t("gym.stepUnknown")} onChange={(kg) => patch({ steps: { ...form.steps, [k]: { kg, several: false } } })} />
              {unitSwitch(k, t(`kind.${k}`))}
            </div>
          )}
        </Fragment>
      ))}
      {SERVER && stored && mine && form.shared && <ShareCode owner id={id} before={() => dirty && store()} />}
      {stored && mine && <button className="link danger" onClick={() => void remove()}>{t("gym.delete")}</button>}
    </Page>
  );
}
