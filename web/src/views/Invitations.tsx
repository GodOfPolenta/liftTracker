// SPDX-License-Identifier: AGPL-3.0-or-later
// Inviting with one link or QR code: a profile and, if chosen, a gym and a group (docs/api.md, "Invitations"; ADR 0044).
import { type FormEvent, useCallback, useEffect, useState } from "react";
import { ApiFailure, request } from "../lib/api";
import { wholeDay } from "../lib/format";
import { gymInUse, isMine } from "../lib/gyms";
import { host } from "../lib/host";
import { isMany, type Made } from "../lib/invitation";
import type { MessageKey } from "../lib/messages";
import { joinAddress, onlyHere } from "../lib/pairing";
import { ask } from "../lib/question";
import { getState } from "../lib/store";
import { goBack, Icon, navigate, NumberField, Page, type T, useLocale, useStore, useT } from "../ui";
import { type Code, QrCode, ShownCode } from "./Devices";
import { LinkButton } from "./ShareRoutine";

const PEOPLE = "/more/people";
const WHY: Record<string, MessageKey> = { not_found: "invitation.gone", not_changeable: "invitation.gone" };

function call<R>(method: string, path: string, body?: unknown): Promise<R> {
  return request<R>(getState().token, method, `/api/v1${path}`, body).then((r) => r.body);
}

/** Runs one request at a time, and keeps what went wrong. */
function useCall() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<MessageKey | null>(null);
  const run = useCallback(async (what: () => Promise<unknown>) => {
    setBusy(true);
    setError(null);
    try {
      await what();
    } catch (e) {
      setError(!(e instanceof ApiFailure) ? "setup.failed" : e.status === null ? "setup.offline" : (WHY[e.code] ?? "setup.failed"));
    } finally {
      setBusy(false);
    }
  }, []);
  return { busy, error, run };
}

function gives(t: T, made: Made): string {
  return [t("invitation.profile"), made.gym?.name, made.group && (made.group.name || t("groups.main"))].filter(Boolean).join(" · ");
}

/** On the page of the people: the way to invite, and the invitations that still work or let somebody in. */
export function Invitations() {
  const t = useT();
  const locale = useLocale();
  const [all, setAll] = useState<Made[]>([]);
  const { error, run } = useCall();
  useEffect(() => void run(async () => setAll((await call<{ invitations: Made[] }>("GET", "/invitations")).invitations)), [run]);
  return (
    <>
      <button className="primary big" onClick={() => navigate(`${PEOPLE}/invite`)}>
        {t("invitation.make")}
      </button>
      {error && <p className="error" role="alert">{t(error)}</p>}
      {all.length > 0 && (
        <>
          <h2>{t("invitation.list")}</h2>
          <div className="rows">
            {all.map((made) => (
              <button key={made.id} className="row" onClick={() => navigate(`${PEOPLE}/invite/${made.id}`)}>
                <span className="grow">
                  <b>{!isMany(made) && made.people[0] ? t("invitation.oneFor", { name: made.people[0].name }) : t(isMany(made) ? "invitation.many" : "invitation.one")}</b>
                  <small>{gives(t, made)}</small>
                  <small>
                    {made.open ? t("invitation.until", { day: wholeDay(made.expires_at, locale) }) : t("invitation.closed")}
                    {isMany(made) && ` · ${t(made.used === 1 ? "invitation.usedOne" : "invitation.used", { n: made.used })}`}
                  </small>
                </span>
                <Icon name="next" size={20} />
              </button>
            ))}
          </div>
        </>
      )}
    </>
  );
}

export function MakeInvitation() {
  const t = useT();
  const state = useStore();
  const gyms = [...state.gyms.values()].filter((g) => !g.deleted_at && isMine(g, state.me?.id));
  const inUse = gymInUse(state);
  const [groups, setGroups] = useState<{ id: string; name: string; coach_id: string | null }[]>([]);
  const [many, setMany] = useState(false);
  // Until a choice is made: the only gym there is, and the group when it is for a person one knows.
  const [withGym, setWithGym] = useState<boolean | null>(null);
  const [withGroup, setWithGroup] = useState<boolean | null>(null);
  const [gymId, setGymId] = useState("");
  const [groupId, setGroupId] = useState("");
  const { busy, error, run } = useCall();
  useEffect(() => void run(async () => setGroups((await call<{ groups: typeof groups }>("GET", "/groups")).groups)), [run]);
  const gym = gyms.find((g) => g.id === gymId) ?? gyms.find((g) => g.id === inUse?.id) ?? gyms[0];
  const group = groups.find((g) => g.id === groupId) ?? groups[0];
  const giveGym = gym !== undefined && (withGym ?? gyms.length === 1);
  const giveGroup = group !== undefined && (withGroup ?? !many);
  const submit = (e: FormEvent) => {
    e.preventDefault();
    void run(async () => {
      const made = await call<Made>("POST", "/invitations", { many, ...(giveGym && { gym_id: gym.id }), ...(giveGroup && { group_id: group.id }) });
      navigate(`${PEOPLE}/invite/${made.id}`, { replace: true });
    });
  };
  return (
    <Page title={t("invitation.make")} back={PEOPLE} narrow>
      <form className="stack" onSubmit={submit}>
        <h2 id="invitation-who">{t("invitation.who")}</h2>
        <div role="radiogroup" aria-labelledby="invitation-who" className="choices">
          {[false, true].map((v) => (
            <label key={String(v)} className="check top">
              <input type="radio" name="who" checked={many === v} onChange={() => setMany(v)} />
              <span>
                {t(v ? "invitation.many" : "invitation.one")}
                <small className="muted">{t(v ? "invitation.manyHelp" : "invitation.oneHelp")}</small>
              </span>
            </label>
          ))}
        </div>
        <h2>{t("invitation.what")}</h2>
        <p>{t("invitation.whatHelp")}</p>
        {gym ? (
          <div className="stack">
            <label className="check top">
              <input type="checkbox" checked={giveGym} onChange={(e) => setWithGym(e.target.checked)} />
              <span>
                {t("invitation.gym")}
                <small className="muted">{t("invitation.gymHelp")}</small>
              </span>
            </label>
            {giveGym && (
              <select aria-label={t("invitation.whichGym")} value={gym.id} onChange={(e) => setGymId(e.target.value)}>
                {gyms.map((g) => (
                  <option key={g.id} value={g.id}>{g.name}</option>
                ))}
              </select>
            )}
          </div>
        ) : (
          <p className="muted">{t("invitation.noGym")}</p>
        )}
        {group && (
          <div className="stack">
            <label className="check top">
              <input type="checkbox" checked={giveGroup} onChange={(e) => setWithGroup(e.target.checked)} />
              <span>
                {t("invitation.group")}
                <small className="muted">{t(many ? "invitation.groupMany" : "invitation.groupHelp")}</small>
              </span>
            </label>
            {giveGroup && (
              <select aria-label={t("invitation.whichGroup")} value={group.id} onChange={(e) => setGroupId(e.target.value)}>
                {groups.map((g) => (
                  <option key={g.id} value={g.id}>{g.name || t("groups.main")}</option>
                ))}
              </select>
            )}
          </div>
        )}
        {error && <p className="error" role="alert">{t(error)}</p>}
        <button className="primary big" disabled={busy}>{t("invitation.create")}</button>
      </form>
    </Page>
  );
}

export function InvitationPage(props: { id: string }) {
  const t = useT();
  const locale = useLocale();
  const [made, setMade] = useState<Made | null>(null);
  const [part, setPart] = useState<"people" | "limits" | null>(null);
  const { busy, error, run } = useCall();
  const path = `/invitations/${props.id}`;
  const read = useCallback(() => run(async () => setMade(await call<Made>("GET", path))), [run, path]);
  useEffect(() => void read(), [read]);
  if (!made) {
    return (
      <Page title={t("invitation.title")} back={PEOPLE} narrow>
        {error && <p className="error" role="alert">{t(error)}</p>}
      </Page>
    );
  }
  const many = isMany(made);
  const link = joinAddress(location.origin, made.secret);
  const toggle = (what: typeof part) => setPart(part === what ? null : what);
  const close = async () => {
    if (!(await ask({ text: t(many ? "invitation.closeManyAsk" : "invitation.closeAsk"), action: t("invitation.close"), danger: true }))) return;
    void run(async () => {
      await call("DELETE", path);
      goBack(PEOPLE);
    });
  };
  return (
    <Page title={t(many ? "invitation.many" : "invitation.one")} back={PEOPLE} narrow>
      <p>{t("invitation.receives", { what: gives(t, made) })}</p>
      {made.open ? (
        <>
          <p className="muted">{t("invitation.scan")}</p>
          <section className="pairing">
            <QrCode text={link} label={t("invitation.qr")} />
          </section>
          {onlyHere(location.hostname) ? <p className="error">{t("invitation.onlyHere")}</p> : <p className="muted">{t("invitation.reach", { server: location.host })}</p>}
          {many && !host() && (
            <button className="primary big" onClick={() => window.print()}>
              {t("invitation.print")}
            </button>
          )}
          <LinkButton primary={!many || Boolean(host())} link={link} label="share.link" text={t("invitation.linkText")} help="invite.linkHelp" />
          {many && host() && <p className="muted">{t("invitation.printElsewhere")}</p>}
          {!many && <p className="muted">{t("invitation.oneUntil", { day: wholeDay(made.expires_at, locale) })}</p>}
          <Poster link={link} gym={made.gym?.name ?? null} />
        </>
      ) : (
        <>
          <p>{t(many ? "invitation.closedMany" : "invitation.closedOne")}</p>
          <button className="big" onClick={() => navigate(`${PEOPLE}/invite`)}>{t("invitation.makeNew")}</button>
        </>
      )}
      {error && <p className="error" role="alert">{t(error)}</p>}
      {!many && made.people.length > 0 && <div className="rows"><Came made={made} read={read} /></div>}
      {many && (
        <div className="rows">
          <div>
            <button className="row person" aria-expanded={part === "people"} onClick={() => toggle("people")}>
              <span className="grow">
                <b>{t(made.people.length === 1 ? "invitation.usedOne" : "invitation.used", { n: made.people.length })}</b>
                <small>{t(made.gym || made.group ? "invitation.cameHelp" : "invitation.cameCode")}</small>
              </span>
              <Icon name="next" size={20} />
            </button>
            {part === "people" && <Came made={made} read={read} />}
          </div>
          <div>
            <button className="row person" aria-expanded={part === "limits"} onClick={() => toggle("limits")}>
              <span className="grow">
                <b>{t("invitation.limits", { day: wholeDay(made.expires_at, locale), n: made.max_people })}</b>
                <small>{t("invitation.limitsHelp")}</small>
              </span>
              <Icon name="next" size={20} />
            </button>
            {part === "limits" && (
              <Limits made={made} busy={busy} onSave={(limits) => run(async () => {
                setMade(await call<Made>("PATCH", path, limits));
                setPart(null);
              })} />
            )}
          </div>
        </div>
      )}
      {made.open && (
        <>
          <button className="big danger" disabled={busy} onClick={() => void close()}>
            {t("invitation.close")}
          </button>
        </>
      )}
    </Page>
  );
}

/** Who came in: a code for a new phone, and the way to take back what the invitation gave. */
function Came(props: { made: Made; read: () => Promise<void> }) {
  const t = useT();
  const locale = useLocale();
  const { made } = props;
  const [open, setOpen] = useState<string | null>(null);
  const [shown, setShown] = useState<{ code: Code; id: string; name: string } | null>(null);
  const { busy, error, run } = useCall();
  const what = [made.gym?.name, made.group && (made.group.name || t("groups.main"))].filter(Boolean).join(", ");
  const remove = made.gym && made.group ? "invitation.takeBoth" : made.gym ? "invitation.takeGym" : "invitation.takeGroup";
  const takeAway = async (id: string, name: string) => {
    if (!(await ask({ text: t("invitation.takeAwayAsk", { name, what }), action: t(remove), danger: true }))) return;
    void run(async () => {
      await call("DELETE", `/invitations/${made.id}/people/${id}`);
      await props.read();
    });
  };
  if (made.people.length === 0) return <p className="muted">{t("invitation.nobody")}</p>;
  return (
    <div>
      {error && <p className="error" role="alert">{t(error)}</p>}
      {made.people.map(({ id, name, arrived_at }) => (
        <div key={id}>
          <button className="row person" aria-expanded={open === id} onClick={() => setOpen(open === id ? null : id)}>
            <span className="grow">
              <b>{name}</b>
              <small>{wholeDay(arrived_at, locale)}</small>
            </span>
            <Icon name="next" size={20} />
          </button>
          {open === id && (
            <div className="person-more">
              <button className="big" disabled={busy} onClick={() => void run(async () => setShown({ code: await call<Code>("POST", `/people/${id}/pairings`), id, name }))}>
                {t("people.code")}
              </button>
              {shown?.id === id && <ShownCode key={shown.code.code} made={shown.code} name={name} />}
              {(made.gym || made.group) && (
                <button className="big danger" disabled={busy} onClick={() => void takeAway(id, name)}>
                  {t(remove)}
                </button>
              )}
            </div>
          )}
        </div>
      ))}
    </div>
  );
}

function Limits(props: { made: Made; busy: boolean; onSave: (limits: { max_people: number; days: number }) => Promise<void> }) {
  const t = useT();
  const [people, setPeople] = useState<number | null>(props.made.max_people);
  const [days, setDays] = useState<number | null>(Math.max(1, Math.ceil((Date.parse(props.made.expires_at) - Date.now()) / 86_400_000)));
  const good = people !== null && people >= 2 && people <= 1000 && days !== null && days >= 1 && days <= 365;
  return (
    <form
      className="person-more"
      onSubmit={(e) => {
        e.preventDefault();
        if (good) void props.onSave({ max_people: people, days });
      }}
    >
      <label className="field">
        {t("invitation.people")}
        <NumberField label={t("invitation.people")} value={people} onChange={setPeople} integer />
      </label>
      <label className="field">
        {t("invitation.days")}
        <NumberField label={t("invitation.days")} value={days} onChange={setDays} integer />
      </label>
      {!good && <p className="error">{t("invitation.limitsWrong")}</p>}
      <button className="big" disabled={props.busy || !good}>{t("invitation.save")}</button>
    </form>
  );
}

/** What goes on the wall: only on paper. */
function Poster(props: { link: string; gym: string | null }) {
  const t = useT();
  return (
    <section className="poster" aria-hidden="true">
      <h1>{props.gym ?? t("app.name")}</h1>
      <p>{t(props.gym ? "poster.gym" : "poster.help")}</p>
      <QrCode text={props.link} label={t("invitation.qr")} />
      <h2>{t("poster.scan")}</h2>
      <p>{t("poster.how")}</p>
    </section>
  );
}
