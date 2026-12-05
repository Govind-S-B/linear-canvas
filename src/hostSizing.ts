/** Host resize acknowledgements must not trigger another resize request. */
export function hostSizing(
  setMode: (mode: string) => void,
  sendInlineSize: () => void,
) {
  let previousMode: string | undefined;
  return (mode: string = "inline") => {
    if (mode === previousMode) return;
    previousMode = mode;
    setMode(mode);
    if (mode === "inline") sendInlineSize();
  };
}
