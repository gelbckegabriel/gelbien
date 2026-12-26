"use client";

import { useEffect, useEffectEvent, useState } from "react";
import { receiptFromTransfer } from "./files";

/** While `active`, a receipt pasted anywhere on the page goes to `onFile`. */
export function useFilePaste(active: boolean, onFile: (file: File) => void) {
  const take = useEffectEvent((e: ClipboardEvent) => {
    const file = receiptFromTransfer(e.clipboardData);
    if (!file) return;
    e.preventDefault();
    onFile(file);
  });
  useEffect(() => {
    if (!active) return;
    const onPaste = (e: ClipboardEvent) => take(e);
    window.addEventListener("paste", onPaste);
    return () => window.removeEventListener("paste", onPaste);
  }, [active]);
}

/** While `active`, a receipt dropped anywhere on the page goes to `onFile`. Returns whether files are being dragged over it. */
export function useFileDrop(active: boolean, onFile: (file: File) => void): boolean {
  const [dragging, setDragging] = useState(false);
  const take = useEffectEvent((e: DragEvent) => {
    const file = receiptFromTransfer(e.dataTransfer);
    if (!file) return;
    e.preventDefault();
    onFile(file);
  });
  useEffect(() => {
    if (!active) return;
    // enter and leave also fire for every element inside the page: it's left once as many were left as entered
    let depth = 0;
    const over = (n: number) => {
      depth = Math.max(0, n);
      setDragging(depth > 0);
    };
    const hasFiles = (e: DragEvent) => Array.from(e.dataTransfer?.types ?? []).includes("Files");
    const onEnter = (e: DragEvent) => hasFiles(e) && over(depth + 1);
    const onLeave = (e: DragEvent) => hasFiles(e) && over(depth - 1);
    // without this the browser would open the file instead
    const onOver = (e: DragEvent) => hasFiles(e) && e.preventDefault();
    const onDrop = (e: DragEvent) => {
      over(0);
      take(e);
    };
    window.addEventListener("dragenter", onEnter);
    window.addEventListener("dragleave", onLeave);
    window.addEventListener("dragover", onOver);
    window.addEventListener("drop", onDrop);
    return () => {
      window.removeEventListener("dragenter", onEnter);
      window.removeEventListener("dragleave", onLeave);
      window.removeEventListener("dragover", onOver);
      window.removeEventListener("drop", onDrop);
      setDragging(false);
    };
  }, [active]);
  return dragging;
}
