// SPDX-License-Identifier: AGPL-3.0-or-later
import { useEffect, useRef, useSyncExternalStore } from "react";
import { answer, onQuestion, openQuestion, type Question, splitQuestion } from "../lib/question";
import { useFocusBack, useT } from "../ui";

/** Shows the question that is open, over any page (lib/question.ts). */
export function Questions() {
  const question = useSyncExternalStore(onQuestion, openQuestion);
  return question && <Box question={question} />;
}

function Box(props: { question: Question }) {
  const t = useT();
  const { text, action, danger } = props.question;
  const [title, meaning] = splitQuestion(text);
  const dialog = useRef<HTMLDialogElement>(null);
  const shownAt = useRef(0);
  const yes = useRef(false);
  const safe = useRef<HTMLButtonElement>(null);
  useFocusBack();
  useEffect(() => {
    dialog.current?.showModal();
    // The browser chooses the first button: Enter pressed twice must not delete.
    if (danger) safe.current?.focus();
    shownAt.current = Date.now();
    // A step to go back from, so that the phone's back closes the question and not the page. Every answer
    // goes through it: the page behind is again the current one when the answer is acted on.
    history.pushState(history.state, "");
    const back = () => answer(yes.current);
    addEventListener("popstate", back);
    return () => removeEventListener("popstate", back);
  }, []);
  const close = (go: boolean) => {
    // The second tap of a double tap is not an answer.
    if (Date.now() - shownAt.current < 350) return;
    shownAt.current = Infinity;
    yes.current = go;
    history.back();
  };
  return (
    <dialog
      ref={dialog}
      className="sheet peek question"
      aria-labelledby="question"
      onCancel={(e) => {
        e.preventDefault();
        close(false);
      }}
      onClick={(e) => e.target === dialog.current && close(false)}
    >
      <div className="question-body">
        <h2 id="question">{title}</h2>
        {meaning && <p className="muted">{meaning}</p>}
        {action && (
          <button className={`big ${danger ? "destroy" : "primary"}`} onClick={() => close(true)}>
            {action}
          </button>
        )}
        <button ref={safe} className={`big ${action ? "" : "primary"}`} onClick={() => close(false)}>
          {t(action ? "common.back" : "common.ok")}
        </button>
      </div>
    </dialog>
  );
}
