"use client";

import { useState, type ReactNode } from "react";

import { cn } from "@/lib/utils";

/** A dashed box that takes one file, dropped on it or chosen by pressing it. The file goes to `onFile` and nowhere else. */
export function FileDrop({
  accept,
  label,
  disabled = false,
  onFile,
  className,
  children,
}: {
  accept: string;
  /** The picker's name for a screen reader. */
  label: string;
  disabled?: boolean;
  onFile: (file: File) => void;
  className?: string;
  children: ReactNode;
}) {
  const [over, setOver] = useState(false);
  return (
    <div
      className={cn(
        "relative border-2 border-dashed p-8 text-center transition-colors duration-150 has-focus-visible:outline-3 has-focus-visible:outline-offset-2 has-focus-visible:outline-foreground",
        over ? "border-primary bg-tint" : "border-muted-foreground/30 hover:border-muted-foreground/50 hover:bg-muted/30",
        disabled && "pointer-events-none opacity-70",
        className,
      )}
      onDrop={(e) => {
        e.preventDefault();
        setOver(false);
        const file = e.dataTransfer.files[0];
        if (file) onFile(file);
      }}
      onDragOver={(e) => {
        e.preventDefault();
        setOver(true);
      }}
      onDragLeave={() => setOver(false)}
    >
      <input
        type="file"
        accept={accept}
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) onFile(file);
          // The same file can be chosen again.
          e.target.value = "";
        }}
        className="absolute inset-0 h-full w-full min-w-0 cursor-pointer opacity-0"
        aria-label={label}
        disabled={disabled}
      />
      {children}
    </div>
  );
}
