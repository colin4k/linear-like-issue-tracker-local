import { type ReactNode } from "react";
import { PriorityHighIcon } from "@/icons/PriorityHighIcon";
import { PriorityMediumIcon } from "@/icons/PriorityMediumIcon";
import { PriorityLowIcon } from "@/icons/PriorityLowIcon";
import { PriorityUrgentIcon } from "@/icons/PriorityUrgentIcon";
import { DashIcon } from "@/icons/DashIcon";
import { ProgressTodoIcon } from "@/icons/ProgressTodoIcon";
import { ProgressInProgressIcon } from "@/icons/ProgressInProgressIcon";
import { ProgressInReviewIcon } from "@/icons/ProgressInReviewIcon";
import { ProgressDoneIcon } from "@/icons/ProgressDoneIcon";

export const ISSUE_PROGRESS_IDS = [
  "none",
  "todo",
  "design-draft",
  "design-review-failed",
  "designed",
  "progress",
  "coded",
  "code-review-failed",
  "reviewed",
  "test-failed",
  "tested",
  "deploy-failed",
  "done",
] as const;

export const ISSUE_PRIORITY_IDS = [
  "none",
  "urgent",
  "high",
  "medium",
  "low",
] as const;

export const ISSUE_LABEL_IDS = [
  "feature",
  "bug",
  "engineering",
  "design",
  "product",
] as const;

export type IssueProgressId = (typeof ISSUE_PROGRESS_IDS)[number];
export type IssuePriorityId = (typeof ISSUE_PRIORITY_IDS)[number];
export type IssueLabelId = (typeof ISSUE_LABEL_IDS)[number];

export const LABELS = [
  { id: "feature", text: "Feature", jsx: <>Feature</> },
  { id: "bug", text: "Bug", jsx: <>Bug</> },
  { id: "engineering", text: "Engineering", jsx: <>Engineering</> },
  { id: "design", text: "Design", jsx: <>Design</> },
  { id: "product", text: "Product", jsx: <>Product</> },
] as const satisfies readonly {
  id: IssueLabelId;
  text: string;
  jsx: ReactNode;
}[];

export const PRIORITY_STATES = [
  {
    id: "none",
    text: "No priority",
    icon: <DashIcon className="w-4 h-4 text-neutral-600" />,
    jsx: (
      <div className="flex gap-2 items-center text-neutral-600">
        No priority
      </div>
    ),
  },
  {
    id: "urgent",
    text: "Urgent",
    icon: <PriorityUrgentIcon className="w-4 h-4 text-neutral-600" />,
    jsx: (
      <div className="flex gap-2 items-center">
        <PriorityUrgentIcon className="w-4 h-4 text-neutral-600" />
        Urgent
      </div>
    ),
  },
  {
    id: "high",
    text: "High",
    icon: <PriorityHighIcon className="w-4 h-4 text-neutral-600" />,
    jsx: (
      <div className="flex gap-2 items-center">
        <PriorityHighIcon className="w-4 h-4 text-neutral-600" />
        High
      </div>
    ),
  },
  {
    id: "medium",
    text: "Medium",
    icon: <PriorityMediumIcon className="w-4 h-4 text-neutral-600" />,
    jsx: (
      <div className="flex gap-2 items-center">
        <PriorityMediumIcon className="w-4 h-4 text-neutral-600" />
        Medium
      </div>
    ),
  },
  {
    id: "low",
    text: "Low",
    icon: <PriorityLowIcon className="w-4 h-4 text-neutral-600" />,
    jsx: (
      <div className="flex gap-2 items-center">
        <PriorityLowIcon className="w-4 h-4 text-neutral-600" />
        Low
      </div>
    ),
  },
] as const satisfies readonly {
  id: IssuePriorityId;
  text: string;
  icon: ReactNode;
  jsx: ReactNode;
}[];

export const PROGRESS_STATES = [
  {
    id: "none",
    text: "No progress",
    icon: <DashIcon className="w-4 h-4 text-neutral-600" />,
    jsx: (
      <div className="flex gap-2 items-center text-neutral-600">
        No progress
      </div>
    ),
  },
  {
    id: "todo",
    text: "Todo",
    icon: <ProgressTodoIcon className="w-4 h-4 text-neutral-500" />,
    jsx: (
      <div className="flex gap-2 items-center">
        <ProgressTodoIcon className="w-4 h-4 text-neutral-500" />
        Todo
      </div>
    ),
  },
  {
    id: "design-draft",
    text: "Design Draft",
    icon: <ProgressInProgressIcon className="w-4 h-4 text-yellow-500" />,
    jsx: (
      <div className="flex gap-2 items-center">
        <ProgressInProgressIcon className="w-4 h-4 text-yellow-500" />
        Design Draft
      </div>
    ),
  },
  {
    id: "design-review-failed",
    text: "Design Review Failed",
    icon: <ProgressInReviewIcon className="w-4 h-4 text-red-500" />,
    jsx: (
      <div className="flex gap-2 items-center">
        <ProgressInReviewIcon className="w-4 h-4 text-red-500" />
        Design Review Failed
      </div>
    ),
  },
  {
    id: "designed",
    text: "Designed",
    icon: <ProgressInReviewIcon className="w-4 h-4 text-emerald-500" />,
    jsx: (
      <div className="flex gap-2 items-center">
        <ProgressInReviewIcon className="w-4 h-4 text-emerald-500" />
        Designed
      </div>
    ),
  },
  {
    id: "progress",
    text: "In Progress",
    icon: <ProgressInProgressIcon className="w-4 h-4 text-blue-500" />,
    jsx: (
      <div className="flex gap-2 items-center">
        <ProgressInProgressIcon className="w-4 h-4 text-blue-500" />
        In Progress
      </div>
    ),
  },
  {
    id: "coded",
    text: "Coded",
    icon: <ProgressInProgressIcon className="w-4 h-4 text-blue-500" />,
    jsx: (
      <div className="flex gap-2 items-center">
        <ProgressInProgressIcon className="w-4 h-4 text-blue-500" />
        Coded
      </div>
    ),
  },
  {
    id: "code-review-failed",
    text: "Code Review Failed",
    icon: <ProgressInReviewIcon className="w-4 h-4 text-red-500" />,
    jsx: (
      <div className="flex gap-2 items-center">
        <ProgressInReviewIcon className="w-4 h-4 text-red-500" />
        Code Review Failed
      </div>
    ),
  },
  {
    id: "reviewed",
    text: "Reviewed",
    icon: <ProgressInReviewIcon className="w-4 h-4 text-emerald-500" />,
    jsx: (
      <div className="flex gap-2 items-center">
        <ProgressInReviewIcon className="w-4 h-4 text-emerald-500" />
        Reviewed
      </div>
    ),
  },
  {
    id: "test-failed",
    text: "Test Failed",
    icon: <ProgressInReviewIcon className="w-4 h-4 text-orange-500" />,
    jsx: (
      <div className="flex gap-2 items-center">
        <ProgressInReviewIcon className="w-4 h-4 text-orange-500" />
        Test Failed
      </div>
    ),
  },
  {
    id: "tested",
    text: "Tested",
    icon: <ProgressDoneIcon className="w-4 h-4 text-teal-500" />,
    jsx: (
      <div className="flex gap-2 items-center">
        <ProgressDoneIcon className="w-4 h-4 text-teal-500" />
        Tested
      </div>
    ),
  },
  {
    id: "deploy-failed",
    text: "Deploy Failed",
    icon: <ProgressInReviewIcon className="w-4 h-4 text-rose-500" />,
    jsx: (
      <div className="flex gap-2 items-center">
        <ProgressInReviewIcon className="w-4 h-4 text-rose-500" />
        Deploy Failed
      </div>
    ),
  },
  {
    id: "done",
    text: "Done",
    icon: <ProgressDoneIcon className="w-4 h-4 text-indigo-500" />,
    jsx: (
      <div className="flex gap-2 items-center">
        <ProgressDoneIcon className="w-4 h-4 text-indigo-500" />
        Done
      </div>
    ),
  },
] as const satisfies readonly {
  id: IssueProgressId;
  text: string;
  icon: ReactNode;
  jsx: ReactNode;
}[];

export type Metadata = {
  issueId: string;
  title: string;
  progress: IssueProgressId;
  priority: IssuePriorityId;
  assignedTo: string | "none";
  labels: string[];
};

