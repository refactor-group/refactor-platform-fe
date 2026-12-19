import {
  Building2,
  Calendar,
  CheckSquare,
  FileText,
  Handshake,
  MessageSquare,
  Sparkles,
  Target,
  User,
} from "lucide-react";

import { SearchHitType } from "@/types/search";

interface SearchHitIconProps {
  type: SearchHitType;
  className?: string;
}

/** The icon that stands for a kind of search hit. */
export function SearchHitIcon({ type, className }: SearchHitIconProps) {
  switch (type) {
    case SearchHitType.CoachingSession:
      return <Calendar className={className} aria-hidden />;
    case SearchHitType.Goal:
      return <Target className={className} aria-hidden />;
    case SearchHitType.Action:
      return <CheckSquare className={className} aria-hidden />;
    case SearchHitType.Agreement:
      return <Handshake className={className} aria-hidden />;
    case SearchHitType.Topic:
      return <MessageSquare className={className} aria-hidden />;
    case SearchHitType.TranscriptSuggestion:
      return <Sparkles className={className} aria-hidden />;
    case SearchHitType.Transcript:
      return <FileText className={className} aria-hidden />;
    case SearchHitType.User:
      return <User className={className} aria-hidden />;
    case SearchHitType.Organization:
      return <Building2 className={className} aria-hidden />;
    default: {
      const _exhaustive: never = type;
      throw new Error(`Unhandled search hit type: ${_exhaustive}`);
    }
  }
}
