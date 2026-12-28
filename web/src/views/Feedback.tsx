// SPDX-License-Identifier: AGPL-3.0-or-later
// What people said about the app, for the administrator (docs/assistant.md, "Feedback on the app").

import { useState } from "react";
import { request } from "../lib/api";
import { dates } from "../lib/format";
import { ask } from "../lib/question";
import { getState } from "../lib/store";
import { Page, useLocale, useT } from "../ui";
import { hostOf } from "./Copy";
import { useStats } from "./Progress";

interface Said {
  id: string;
  at: string;
  name: string;
  kind: "problem" | "idea";
  text: string;
  version: string;
}
interface FeedbackList {
  feedback: Said[];
  away: { server: string; feedback: Said[] | null } | null;
}

/** Null for who is not the administrator, and until the server has answered. */
export function useFeedback(on = true): { data: FeedbackList | null; failed: boolean } {
  return useStats<FeedbackList>(on ? "/api/v1/feedback" : null);
}

export const countOf = (list: FeedbackList) => list.feedback.length + (list.away?.feedback?.length ?? 0);

export function Feedback() {
  const t = useT();
  const { data, failed } = useFeedback();
  const [gone, setGone] = useState<string[]>([]);
  const left = (items: Said[]) => items.filter((f) => !gone.includes(f.id));
  const done = async (id: string) => {
    if (!(await ask({ text: t("said.doneConfirm"), action: t("said.done"), danger: true }))) return;
    try {
      await request(getState().token, "PUT", `/api/v1/feedback/${id}`, { done: true });
      setGone((ids) => [...ids, id]);
      // The button is gone with its item: the focus goes to the title.
      const title = document.querySelector("h1");
      title?.setAttribute("tabindex", "-1");
      title?.focus({ preventScroll: true });
    } catch {
      void ask({ text: t("routines.needsServer") });
    }
  };
  /** Undefined without another server, null when it does not answer. */
  const there = data?.away?.feedback;
  const list = (items: Said[]) => left(items).map((f) => <Item key={f.id} said={f} onDone={() => void done(f.id)} />);
  return (
    <Page title={t("said.title")} back="/more" narrow>
      <p className="muted">{t("said.help")}</p>
      {failed && <p className="error" role="alert">{t("routines.needsServer")}</p>}
      {data && (
        <>
          {list(data.feedback)}
          {data.away && (!there || left(there).length > 0) && <h2>{hostOf(data.away.server)}</h2>}
          {data.away && (there ? list(there) : <p className="error">{t("said.away")}</p>)}
          {there !== null && left([...data.feedback, ...(there ?? [])]).length === 0 && <p>{t("said.none")}</p>}
        </>
      )}
    </Page>
  );
}

function Item(props: { said: Said; onDone: () => void }) {
  const t = useT();
  const locale = useLocale();
  const { said } = props;
  return (
    <section className="panel">
      <b>{t(`said.${said.kind}`)}</b>
      <small className="muted">
        {[said.name, new Date(said.at).toLocaleDateString(dates(locale), { day: "numeric", month: "short" }), t("said.version", { n: said.version })].join(" · ")}
      </small>
      <p className="said">{said.text}</p>
      <div className="tools">
        <button onClick={props.onDone}>{t("said.done")}</button>
      </div>
    </section>
  );
}
