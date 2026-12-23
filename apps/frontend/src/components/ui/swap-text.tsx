/** Shows one of `options` in a box as wide as the widest, so switching moves nothing around it. */
export function SwapText<T extends string>({ value, options }: { value: T; options: readonly T[] }) {
  return (
    <span className="inline-grid">
      {options.map((option) => (
        <span key={option} className={`col-start-1 row-start-1 ${option === value ? "" : "invisible"}`}>
          {option}
        </span>
      ))}
    </span>
  );
}
