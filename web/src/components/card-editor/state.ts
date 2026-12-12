"use client";
import { useCallback, useRef, useState } from "react";
import type { CardDoc } from "@/lib/cards/types";

interface H { past: CardDoc[]; present: CardDoc; future: CardDoc[] }
/** Document state with undo/redo. Updates with the same `key` within 700 ms become one undo step (a drag, a slider). */
export function useHistory(initial: CardDoc) {
  const [state, setState] = useState<H>({ past: [], present: initial, future: [] });
  const ref = useRef(state);
  const meta = useRef({ key: "", at: 0 });
  const put = (s: H) => { ref.current = s; setState(s); };
  const set = useCallback((fn: (d: CardDoc) => CardDoc, key?: string) => {
    const s = ref.current;
    const next = fn(s.present);
    if (next === s.present) return;
    const now = Date.now();
    const merge = Boolean(key) && meta.current.key === key && now - meta.current.at < 700;
    meta.current = { key: key ?? "", at: now };
    put({ past: merge ? s.past : [...s.past.slice(-79), s.present], present: next, future: [] });
  }, []);
  const undo = useCallback(() => { const s = ref.current; if (!s.past.length) return; meta.current = { key: "", at: 0 }; put({ past: s.past.slice(0, -1), present: s.past[s.past.length - 1], future: [s.present, ...s.future] }); }, []);
  const redo = useCallback(() => { const s = ref.current; if (!s.future.length) return; meta.current = { key: "", at: 0 }; put({ past: [...s.past, s.present], present: s.future[0], future: s.future.slice(1) }); }, []);
  const reset = useCallback((d: CardDoc) => { meta.current = { key: "", at: 0 }; put({ past: [], present: d, future: [] }); }, []);
  return { doc: state.present, set, undo, redo, reset, canUndo: state.past.length > 0, canRedo: state.future.length > 0 };
}
