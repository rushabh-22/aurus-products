import type { ReactNode } from "react";
import { X } from "lucide-react";

type WorkspacePopupModalProps = {
  opened: boolean;
  onClose: () => void;
  header?: ReactNode;
  children: ReactNode;
  size?: "default" | "expanded";
};

export function WorkspacePopupModal({
  opened,
  onClose,
  header,
  children,
  size = "default",
}: WorkspacePopupModalProps) {
  if (!opened) return null;

  return (
    <div className="workspace-modal-backdrop" role="dialog" aria-modal="true" onClick={onClose}>
      <div
        className={`workspace-modal-panel ${size === "expanded" ? "expanded" : ""}`}
        onClick={(event) => event.stopPropagation()}
      >
        <div className="workspace-modal-header">
          <div className="workspace-modal-header-content">{header}</div>
          <button className="workspace-modal-close" onClick={onClose} aria-label="Close modal">
            <X size={18} />
          </button>
        </div>
        <div className="workspace-modal-body">{children}</div>
      </div>
    </div>
  );
}
