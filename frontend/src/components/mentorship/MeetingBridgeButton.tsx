import { MessageSquarePlus } from "lucide-react";
import { useState } from "react";
import type { MeetingDraft } from "../../services/studyNotesBridge";
import AddToMeetingModal from "./AddToMeetingModal";

interface MeetingBridgeButtonProps {
  // Called when the button is pressed, so the draft reflects what is on screen at that moment.
  buildDraft: () => MeetingDraft;
  label: string;
  className?: string;
}

// The "take this to my 1:1" button and the dialog it opens.
export default function MeetingBridgeButton({ buildDraft, label, className }: MeetingBridgeButtonProps) {
  const [draft, setDraft] = useState<MeetingDraft | null>(null);

  return (
    <>
      <button
        type="button"
        className={`bridge-1on1-btn${className ? ` ${className}` : ""}`}
        aria-haspopup="dialog"
        onClick={(event) => {
          event.stopPropagation();
          setDraft(buildDraft());
        }}
      >
        <MessageSquarePlus size={14} aria-hidden="true" />
        {label}
      </button>
      {draft ? <AddToMeetingModal draft={draft} onClose={() => setDraft(null)} /> : null}
    </>
  );
}
