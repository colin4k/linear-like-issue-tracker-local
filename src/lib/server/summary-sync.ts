import { withCollabDoc } from "@/lib/server/collab";
import { readIssue } from "@/collab/issue";
import {
  deleteIssueFromIndex,
  getIssueRoomName,
  readSummaries,
  updateSummary,
} from "@/collab/issues";

/**
 * Mirrors one issue room into the shared index room. Used both when a client
 * edits an issue and by the backfill endpoint, so list/inbox data stays fresh
 * even for issues that were written before a summary field existed.
 */
export async function syncIssueSummary(issueId: string): Promise<void> {
  const state = await withCollabDoc(getIssueRoomName(issueId), (doc) =>
    readIssue(doc)
  );

  await withCollabDoc("index", (doc) => {
    if (!state.exists || state.deleted) {
      deleteIssueFromIndex(doc, issueId);
      return;
    }

    const comments = [...state.comments].sort(
      (a, b) => a.createdAt - b.createdAt
    );
    const last = comments[comments.length - 1];

    updateSummary(doc, issueId, {
      title: state.title,
      progress: state.progress,
      priority: state.priority,
      assignedTo: state.assignedTo,
      labels: state.labels,
      attachmentCount: state.attachments.length,
      commentsCount: comments.length,
      lastCommentAuthor: last?.authorId,
      lastCommentAuthorName: last?.authorName,
      lastCommentBody: last?.body,
      lastCommentAt: last?.createdAt,
    });
  });
}

export async function syncAllIssueSummaries(): Promise<number> {
  const issueIds = await withCollabDoc("index", (doc) =>
    readSummaries(doc).map((issue) => issue.issueId)
  );

  for (const issueId of issueIds) {
    await syncIssueSummary(issueId);
  }

  return issueIds.length;
}
