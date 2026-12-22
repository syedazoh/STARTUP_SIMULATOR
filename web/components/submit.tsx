"use client";
import { useFormStatus } from "react-dom";
import { MagneticButton } from "../../frontend/src/appearance/TactileUI";

export function Submit({ children }: { children: React.ReactNode }) {
  const { pending } = useFormStatus();
  return (
    <MagneticButton
      type="submit"
      disabled={pending}
      className="ux-progress-btn"
      data-pending={pending ? "true" : "false"}
    >
      {pending ? (
        <>
          <span className="ux-progress-spinner" aria-hidden="true" />
          <span>Please wait…</span>
        </>
      ) : (
        children
      )}
    </MagneticButton>
  );
}
