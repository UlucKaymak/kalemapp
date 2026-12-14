import React from 'react';
import {
  Database,
  FileText,
  Globe,
  ListTree,
  Mail,
  Paperclip,
} from 'lucide-react';
import { classifyHrefKind, type LinkKind } from '@shared/linkKind';

interface LinkTypeIconProps {
  kind?: LinkKind;
  href?: string | null;
  size?: number;
  className?: string;
}

/**
 * Renders the canonical icon for a link type:
 * - web  -> Globe (world icon for browser links)
 * - page -> FileText (page icon for internal page links)
 * - toc  -> ListTree (Table of Contents / in-page heading anchor icon)
 * - base -> Database
 * - mail -> Mail
 * - file -> Paperclip
 */
export const LinkTypeIcon: React.FC<LinkTypeIconProps> = ({
  kind,
  href,
  size = 13,
  className,
}) => {
  const resolvedKind = kind ?? classifyHrefKind(href);
  switch (resolvedKind) {
    case 'toc':
      return <ListTree size={size} className={className} />;
    case 'page':
      return <FileText size={size} className={className} />;
    case 'base':
      return <Database size={size} className={className} />;
    case 'mail':
      return <Mail size={size} className={className} />;
    case 'file':
      return <Paperclip size={size} className={className} />;
    case 'web':
    default:
      return <Globe size={size} className={className} />;
  }
};
