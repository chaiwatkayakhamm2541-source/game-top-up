import { useState } from "react";
import { fieldProblem, fieldProblemText } from "@/lib/shop/game-fields";
import type { GameField } from "@/lib/shop/types";
import { useLang } from "@/lib/i18n";

/** One box on a UID form (game page and cart): label, input or dropdown, help line, problem line. */
export function GameFieldInput({
  field,
  value,
  onChange,
}: {
  field: GameField;
  value: string;
  onChange: (value: string) => void;
}) {
  const { tx } = useLang();
  // Say what's wrong only once the customer has left the box (or typed a letter into a number box).
  const [touched, setTouched] = useState(false);
  const problem = fieldProblem(field, value);
  const show = problem && (touched || problem === "digits");
  const problemText = show ? fieldProblemText(field, problem) : null;

  return (
    <label className={`field${problemText ? " has-error" : ""}`}>
      {field.label}
      {field.options.length ? (
        <select value={value} onChange={(e) => onChange(e.target.value)}>
          <option value="">{tx("เลือก", "Choose")}…</option>
          {field.options.map((option) => (
            <option key={option} value={option}>
              {option}
            </option>
          ))}
        </select>
      ) : (
        <input
          value={value}
          onChange={(e) => onChange(field.digits ? e.target.value.replace(/[^\d\s-]/g, "") : e.target.value)}
          onBlur={() => setTouched(true)}
          placeholder={field.placeholder}
          type={field.secret ? "password" : "text"}
          autoComplete={field.secret ? "new-password" : "off"}
          spellCheck={false}
          maxLength={field.secret ? 128 : 64}
          inputMode={field.digits ? "numeric" : undefined}
          aria-invalid={problemText ? true : undefined}
        />
      )}
      {problemText ? (
        <small className="field-error" role="alert">
          {tx(problemText[0], problemText[1])}
        </small>
      ) : field.hint ? (
        <small className="field-hint">{field.hint}</small>
      ) : null}
    </label>
  );
}
