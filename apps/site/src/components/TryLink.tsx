"use client";

/** Goes to the exercise and puts the cursor in the field. Without scripts it is still a link to the exercise. */
export default function TryLink({ className, children }: { className: string; children: React.ReactNode }) {
  return (
    <a className={className} href="#try"
      // After the browser's own jump, which would take the focus away again.
      onClick={() => setTimeout(() => document.getElementById("answer")?.focus({ preventScroll: true }), 50)}>
      {children}
    </a>
  );
}
