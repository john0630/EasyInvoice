import { useRef, type MouseEvent } from "react";

/**
 * Props for a modal backdrop that closes only when the press both starts and ends on the
 * backdrop. A click fired after dragging out of the dialog (for example while selecting
 * text in an input) lands on the backdrop and must not close it.
 */
export function useBackdropClose(onClose: () => void) {
  const pressedOnBackdrop = useRef(false);
  return {
    onMouseDown: (event: MouseEvent<HTMLElement>) => {
      pressedOnBackdrop.current = event.target === event.currentTarget;
    },
    onClick: (event: MouseEvent<HTMLElement>) => {
      const close = pressedOnBackdrop.current && event.target === event.currentTarget;
      pressedOnBackdrop.current = false;
      if (close) onClose();
    },
  };
}
