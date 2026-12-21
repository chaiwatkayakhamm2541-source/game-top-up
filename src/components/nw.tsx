import { Fragment } from "react";

/**
 * Thai has no spaces, so browsers may break a heading inside a word
 * ("แชทกับแอ|ดมิน"). Write the allowed break points as "|": each piece stays
 * whole and the line can only break between pieces.
 */
export function Nw({ children }: { children: string }) {
  if (!children.includes("|")) return <>{children}</>;
  const parts = children.split("|");
  return (
    <span className="nw-group">
      {parts.map((part, i) => (
        <Fragment key={i}>
          <span className="nw">{part}</span>
          {i < parts.length - 1 ? <wbr /> : null}
        </Fragment>
      ))}
    </span>
  );
}
