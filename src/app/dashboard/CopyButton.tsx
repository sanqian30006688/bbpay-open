"use client";

import { useState } from "react";

export function CopyButton({ text }: { text: string }) {
  const [label, setLabel] = useState("复制");
  return (
    <button
      type="button"
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(text);
          setLabel("已复制");
        } catch {
          setLabel("复制失败");
        }
        setTimeout(() => setLabel("复制"), 1600);
      }}
    >
      {label}
    </button>
  );
}
