import type {
  IssueLabelId,
  IssuePriorityId,
  IssueProgressId,
} from "@/config";

export type Attachment = {
  id: string;
  name: string;
  size: number;
  mime: string;
  /** URL path served by this app, e.g. /api/files/<issueId>/<fileId> */
  url: string;
  uploadedAt: number;
  uploadedBy: string;
};

export type IssueSummary = {
  issueId: string;
  title: string;
  progress: IssueProgressId;
  priority: IssuePriorityId;
  assignedTo: string | "none";
  labels: IssueLabelId[];
  createdAt: number;
  updatedAt: number;
  attachmentCount: number;
  commentsCount: number;
  lastCommentAuthor?: string;
  lastCommentAuthorName?: string;
  lastCommentBody?: string;
  lastCommentAt?: number;
};

export type CommentItem = {
  id: string;
  authorId: string;
  authorName?: string;
  body: string;
  createdAt: number;
  /** id of the parent comment, empty for top-level */
  parentId?: string;
  resolved?: boolean;
};

export type UserInfo = {
  id: string;
  name: string;
  color: string;
  avatar: string;
};

export const DEFAULT_SUMMARY: Omit<
  IssueSummary,
  "issueId" | "createdAt" | "updatedAt"
> = {
  title: "Untitled issue",
  progress: "none",
  priority: "none",
  assignedTo: "none",
  labels: [],
  attachmentCount: 0,
  commentsCount: 0,
};
