import React, { useState, useEffect } from "react";
import { Modal } from "rsuite";
import { toast } from "react-toastify";
import Link from "next/link";
import axios from "axios";
import { print } from "graphql";
import jscookie from "js-cookie";
import { ADD_TASK_COMMENT, REPLY_TASK_COMMENT, TOGGLE_SUBTASK_DONE } from "@/workspace/apollo/queries/taskQuery";
import { SERVER_URL, TOKEN_NAME } from "utils/constants";
import { getPriorityClasses } from "@/lib/task-options";
import { taskLeadTimelineHref } from "@/lib/task-links";
import { TaskGoogleActions } from "@/components/crm/TaskGoogleActions";

interface ViewTaskModalProps {
    open: boolean;
    onClose: () => void;
    task: any;
    onTaskUpdate?: (updatedTask: any) => void;
}

const ViewTaskModal: React.FC<ViewTaskModalProps> = ({ open, onClose, task, onTaskUpdate }) => {
    const [showCompleted, setShowCompleted] = useState(true);
    const [toggleLoading, setToggleLoading] = useState(false);
    const [localTask, setLocalTask] = useState(task);
    const [expandedImage, setExpandedImage] = useState<string | null>(null);
    const [collapsedSubtasks, setCollapsedSubtasks] = useState<Set<number>>(new Set());
    const [commentTextByTarget, setCommentTextByTarget] = useState<Record<string, string>>({});
    const [commentAttachmentByTarget, setCommentAttachmentByTarget] = useState<Record<string, { url: string; type: string } | null>>({});
    const [commentLoadingTarget, setCommentLoadingTarget] = useState<string | null>(null);
    const [replyTextByComment, setReplyTextByComment] = useState<Record<string, string>>({});
    const [replyAttachmentByComment, setReplyAttachmentByComment] = useState<Record<string, { url: string; type: string } | null>>({});
    const [replyLoadingCommentId, setReplyLoadingCommentId] = useState<string | null>(null);
    const [collapsedCommentSections, setCollapsedCommentSections] = useState<Set<string>>(new Set());

    // Update local task when prop changes
    useEffect(() => {
        setLocalTask(task);
    }, [task]);

    const toggleSubtaskCollapse = (index: number) => {
        setCollapsedSubtasks(prev => {
            const newSet = new Set(prev);
            if (newSet.has(index)) {
                newSet.delete(index);
            } else {
                newSet.add(index);
            }
            return newSet;
        });
    };

    if (!localTask) return null;

    const leadHref = taskLeadTimelineHref(
        localTask.opportunityId,
        localTask.organizationId || localTask._sourceOrgId || localTask.author?._id,
    );

    const toAttachmentType = (filename: string) => {
        const ext = String(filename || "").split(".").pop()?.toLowerCase() || "";
        if (["mp4", "mov", "avi", "webm", "mkv"].includes(ext)) return "video";
        if (["pdf", "doc", "docx", "xls", "xlsx", "ppt", "pptx", "txt", "csv"].includes(ext)) return "file";
        return "image";
    };

    const fileToBase64 = (file: File) =>
        new Promise<string>((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = () => resolve(String(reader.result || ""));
            reader.onerror = reject;
            reader.readAsDataURL(file);
        });

    const handleToggleSubtask = async (subtaskIndex: number, descriptionIndex: number) => {
        if (toggleLoading) return;

        try {
            setToggleLoading(true);
            const { data } = await axios.post(SERVER_URL + "/graphql", {
                query: print(TOGGLE_SUBTASK_DONE),
                variables: {
                    taskId: localTask._id,
                    subtaskIndex: subtaskIndex,
                    descriptionIndex: descriptionIndex
                }
            });

            if (data?.data?.toggleSubtaskDone) {
                // Update local task state with the response
                const updatedTask = data.data.toggleSubtaskDone;
                const mergedTask = {
                    ...localTask,
                    ...updatedTask,
                    author: localTask?.author,
                    assigne: localTask?.assigne,
                };
                setLocalTask(mergedTask);

                // Call parent update callback if provided
                if (onTaskUpdate) {
                    onTaskUpdate(mergedTask);
                }

                toast.success("Subtask status updated");
            }
        } catch (error) {
            console.error("Error toggling subtask:", error);
            toast.error("Failed to update subtask status");
        } finally {
            setToggleLoading(false);
        }
    };

    const makeTargetKey = (targetType: "TASK" | "SUBTASK" | "DESCRIPTION", subtaskIndex?: number, descriptionIndex?: number) =>
        targetType === "TASK" ? "TASK" : targetType === "SUBTASK" ? `SUBTASK:${subtaskIndex}` : `DESCRIPTION:${subtaskIndex}:${descriptionIndex}`;
    const toggleCommentSection = (targetKey: string) => {
        setCollapsedCommentSections((prev) => {
            const next = new Set(prev);
            if (next.has(targetKey)) {
                next.delete(targetKey);
            } else {
                next.add(targetKey);
            }
            return next;
        });
    };

    const parseTargetKey = (targetKey: string): { targetType: "TASK" | "SUBTASK" | "DESCRIPTION"; subtaskIndex?: number; descriptionIndex?: number } => {
        if (targetKey === "TASK") return { targetType: "TASK" };
        const [type, subIdxRaw, descIdxRaw] = targetKey.split(":");
        if (type === "SUBTASK") return { targetType: "SUBTASK", subtaskIndex: Number(subIdxRaw) };
        return { targetType: "DESCRIPTION", subtaskIndex: Number(subIdxRaw), descriptionIndex: Number(descIdxRaw) };
    };

    const getCommentsForTarget = (targetType: "TASK" | "SUBTASK" | "DESCRIPTION", subtaskIndex?: number, descriptionIndex?: number) => {
        const comments = Array.isArray(localTask?.comments) ? localTask.comments : [];
        return comments.filter((comment: any) => {
            const type = String(comment?.targetType || "TASK").toUpperCase();
            if (targetType === "TASK") return type === "TASK";
            if (targetType === "SUBTASK") return type === "SUBTASK" && Number(comment?.subtaskIndex) === subtaskIndex;
            return type === "DESCRIPTION" && Number(comment?.subtaskIndex) === subtaskIndex && Number(comment?.descriptionIndex) === descriptionIndex;
        });
    };

    const handleCommentFileChange = async (targetKey: string, e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        if (!file) return;
        try {
            const url = await fileToBase64(file);
            setCommentAttachmentByTarget((prev) => ({ ...prev, [targetKey]: { url, type: toAttachmentType(file.name) } }));
        } catch {
            toast.error("Failed to process comment attachment");
        } finally {
            e.currentTarget.value = "";
        }
    };

    const handleReplyFileChange = async (commentId: string, e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        if (!file) return;
        try {
            const url = await fileToBase64(file);
            setReplyAttachmentByComment((prev) => ({ ...prev, [commentId]: { url, type: toAttachmentType(file.name) } }));
        } catch {
            toast.error("Failed to process reply attachment");
        } finally {
            e.currentTarget.value = "";
        }
    };

    const handleAddComment = async (targetKey: string) => {
        if (commentLoadingTarget) return;
        const content = String(commentTextByTarget[targetKey] || "").trim();
        const commentAttachment = commentAttachmentByTarget[targetKey] || null;
        if (!content && !commentAttachment) {
            toast.error("Enter a comment or attach a file");
            return;
        }
        const target = parseTargetKey(targetKey);
        try {
            setCommentLoadingTarget(targetKey);
            const { data } = await axios.post(SERVER_URL + "/graphql", {
                query: print(ADD_TASK_COMMENT),
                variables: {
                    input: {
                        taskId: localTask._id,
                        content: content || "Attachment",
                        targetType: target.targetType,
                        subtaskIndex: (target as any).subtaskIndex,
                        descriptionIndex: (target as any).descriptionIndex,
                        attachment: commentAttachment || undefined,
                    },
                },
            }, { headers: { Authorization: `Bearer ${jscookie.get(TOKEN_NAME) || ""}` } });
            if (data?.errors?.length) throw new Error(data.errors[0]?.message || "Failed to add comment");
            const updatedTask = data?.data?.addTaskComment;
            if (!updatedTask) throw new Error("The comment was not saved");
            const mergedTask = { ...localTask, ...updatedTask, author: localTask?.author, assigne: localTask?.assigne };
            setLocalTask(mergedTask);
            onTaskUpdate?.(mergedTask);
            setCommentTextByTarget((prev) => ({ ...prev, [targetKey]: "" }));
            setCommentAttachmentByTarget((prev) => ({ ...prev, [targetKey]: null }));
            toast.success("Comment added");
        } catch (error) {
            toast.error(error?.response?.data?.message || "Failed to add comment");
        } finally {
            setCommentLoadingTarget(null);
        }
    };

    const handleReplyComment = async (commentId: string) => {
        if (replyLoadingCommentId) return;
        const content = String(replyTextByComment[commentId] || "").trim();
        const attachment = replyAttachmentByComment[commentId] || null;
        if (!content && !attachment) {
            toast.error("Enter a reply or attach a file");
            return;
        }
        try {
            setReplyLoadingCommentId(commentId);
            const { data } = await axios.post(SERVER_URL + "/graphql", {
                query: print(REPLY_TASK_COMMENT),
                variables: {
                    input: {
                        taskId: localTask._id,
                        commentId,
                        content: content || "Attachment",
                        attachment: attachment || undefined,
                    },
                },
            }, { headers: { Authorization: `Bearer ${jscookie.get(TOKEN_NAME) || ""}` } });
            if (data?.errors?.length) throw new Error(data.errors[0]?.message || "Failed to reply to comment");
            const updatedTask = data?.data?.replyTaskComment;
            if (!updatedTask) throw new Error("The reply was not saved");
            const mergedTask = { ...localTask, ...updatedTask, author: localTask?.author, assigne: localTask?.assigne };
            setLocalTask(mergedTask);
            onTaskUpdate?.(mergedTask);
            setReplyTextByComment((prev) => ({ ...prev, [commentId]: "" }));
            setReplyAttachmentByComment((prev) => ({ ...prev, [commentId]: null }));
            toast.success("Reply added");
        } catch (error) {
            toast.error(error?.response?.data?.message || "Failed to reply to comment");
        } finally {
            setReplyLoadingCommentId(null);
        }
    };

    // Calculate completed count based on new structure
    const getTotalDescriptionsCount = () => {
        if (!localTask.subtasks) return 0;
        return localTask.subtasks.reduce((total: number, subtask: any) => {
            return total + (subtask.description?.length || 0);
        }, 0);
    };

    const getCompletedDescriptionsCount = () => {
        if (!localTask.subtasks) return 0;
        return localTask.subtasks.reduce((total: number, subtask: any) => {
            if (!subtask.description) return total;
            return total + subtask.description.filter((desc: any) => desc.done).length;
        }, 0);
    };

    const completedCount = getCompletedDescriptionsCount();
    const totalCount = getTotalDescriptionsCount();
    const taskActions = Array.isArray(localTask.actions) ? localTask.actions : [];
    const renderCommentSection = (
        targetType: "TASK" | "SUBTASK" | "DESCRIPTION",
        subtaskIndex?: number,
        descriptionIndex?: number,
    ) => {
        const targetKey = makeTargetKey(targetType, subtaskIndex, descriptionIndex);
        const comments = getCommentsForTarget(targetType, subtaskIndex, descriptionIndex);
        const draft = String(commentTextByTarget[targetKey] || "");
        const selectedAttachment = commentAttachmentByTarget[targetKey] || null;
        const isCollapsed = !collapsedCommentSections.has(targetKey);

        return (
            <div className="mt-2 rounded-lg border border-gray-200 bg-white">
                <div className="flex items-center justify-between px-3 py-2">
                    <button
                        onClick={() => toggleCommentSection(targetKey)}
                        className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-gray-600"
                        title={isCollapsed ? "Expand comments" : "Collapse comments"}
                    >
                        <svg
                            width="14"
                            height="14"
                            viewBox="0 0 24 24"
                            fill="none"
                            stroke="currentColor"
                            strokeWidth="2"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                            className={`transition-transform ${isCollapsed ? "" : "rotate-180"}`}
                        >
                            <polyline points="6 9 12 15 18 9"></polyline>
                        </svg>
                        Discussion
                        <span className="rounded-full bg-gray-100 px-2 py-0.5 text-[10px] text-gray-600">{comments.length}</span>
                    </button>
                    <span className="inline-flex h-5 w-5 items-center justify-center rounded-full border border-gray-200 text-[10px] text-gray-500" title="Comments are linked to this exact section. Only assignor and assignee can comment.">?</span>
                </div>
                {!isCollapsed && (
                    <div className="space-y-2 border-t border-gray-100 px-3 py-2.5">
                        {comments.length === 0 ? <div className="text-xs text-gray-500">No comments yet.</div> : null}
                        {comments.map((comment: any) => (
                            <div key={comment._id} className="rounded-md border border-gray-200 bg-gray-50 p-2">
                            <div className="flex items-center gap-2">
                                <img src={comment.authorImage || "/images/user.png"} alt="" className="h-6 w-6 rounded-full" />
                                <span className="text-xs font-semibold text-gray-800">{comment.authorName || "Unknown"}</span>
                                <span className="text-[10px] text-gray-500">{comment.createdAt ? new Date(comment.createdAt).toLocaleString() : ""}</span>
                            </div>
                            <div className="mt-1 whitespace-pre-wrap text-xs text-gray-700">{comment.content}</div>
                            {comment.attachment?.url ? (
                                <a href={comment.attachment.url} target="_blank" rel="noopener noreferrer" className="mt-1 inline-block text-[11px] text-blue-600">
                                    Open attachment
                                </a>
                            ) : null}

                            <div className="mt-2 space-y-1.5 border-l border-gray-200 pl-3">
                                {Array.isArray(comment.replies) && comment.replies.map((reply: any) => (
                                    <div key={reply._id} className="rounded border border-gray-200 bg-white p-2">
                                        <div className="flex items-center gap-2">
                                            <img src={reply.authorImage || "/images/user.png"} alt="" className="h-5 w-5 rounded-full" />
                                            <span className="text-[11px] font-semibold text-gray-800">{reply.authorName || "Unknown"}</span>
                                        </div>
                                        <div className="mt-1 whitespace-pre-wrap text-[11px] text-gray-700">{reply.content}</div>
                                        {reply.attachment?.url ? (
                                            <a href={reply.attachment.url} target="_blank" rel="noopener noreferrer" className="mt-1 inline-block text-[11px] text-blue-600">
                                                Open attachment
                                            </a>
                                        ) : null}
                                    </div>
                                ))}
                            </div>

                                <div className="mt-2 space-y-1">
                                <textarea
                                    value={replyTextByComment[comment._id] || ""}
                                    onChange={(e) => setReplyTextByComment((prev) => ({ ...prev, [comment._id]: e.target.value }))}
                                    rows={2}
                                    placeholder="Reply..."
                                    className="w-full rounded border border-gray-300 p-2 text-xs"
                                />
                                <div className="flex items-center gap-2">
                                    <label
                                        className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded border border-gray-300 text-gray-600"
                                        title="Attach file to this reply"
                                    >
                                        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M21.44 11.05l-9.19 9.19a6 6 0 0 1-8.49-8.49l9.19-9.19a4 4 0 0 1 5.66 5.66l-9.2 9.19a2 2 0 0 1-2.83-2.83l8.49-8.48"/></svg>
                                        <input type="file" className="hidden" onChange={(e) => handleReplyFileChange(comment._id, e)} />
                                    </label>
                                    {replyAttachmentByComment[comment._id]?.url ? <span className="text-[11px] text-gray-500">1 file</span> : null}
                                    <button
                                        onClick={() => handleReplyComment(comment._id)}
                                        disabled={replyLoadingCommentId === comment._id}
                                        className="rounded bg-warning px-2.5 py-1 text-[11px] text-white disabled:opacity-50"
                                        title="Send reply"
                                    >
                                        {replyLoadingCommentId === comment._id ? "..." : "Reply"}
                                    </button>
                                </div>
                                </div>
                            </div>
                        ))}
                        <div className="mt-3 space-y-1.5">
                            <textarea
                                value={draft}
                                onChange={(e) => setCommentTextByTarget((prev) => ({ ...prev, [targetKey]: e.target.value }))}
                                rows={2}
                                placeholder="Add comment..."
                                className="w-full rounded border border-gray-300 p-2 text-xs"
                            />
                            <div className="flex items-center gap-2">
                                <label
                                    className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded border border-gray-300 text-gray-600"
                                    title="Attach file to this comment"
                                >
                                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M21.44 11.05l-9.19 9.19a6 6 0 0 1-8.49-8.49l9.19-9.19a4 4 0 0 1 5.66 5.66l-9.2 9.19a2 2 0 0 1-2.83-2.83l8.49-8.48"/></svg>
                                    <input type="file" className="hidden" onChange={(e) => handleCommentFileChange(targetKey, e)} />
                                </label>
                                {selectedAttachment?.url ? <span className="text-[11px] text-gray-500">1 file</span> : null}
                                <button
                                    onClick={() => handleAddComment(targetKey)}
                                    disabled={commentLoadingTarget === targetKey}
                                    className="rounded bg-warning px-2.5 py-1 text-[11px] text-white disabled:opacity-50"
                                    title="Post comment"
                                >
                                    {commentLoadingTarget === targetKey ? "..." : "Comment"}
                                </button>
                            </div>
                        </div>
                    </div>
                )}
            </div>
        );
    };

    return (
        <Modal open={open} onClose={onClose} size="sm">
            <Modal.Header>
                <div className="border-b border-gray-200 pb-2">
                    <Modal.Title className="text-lg font-semibold leading-tight">{localTask.name}</Modal.Title>
                    <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                        <span className={`inline-flex items-center px-3 py-1 rounded-full text-xs font-medium
                            ${localTask.status === 'DONE' || localTask.status === 'COMPLETE' ? 'bg-green-100 text-green-800' : ''}
                            ${localTask.status === 'ONGOING' || localTask.status === 'UNDER_REVIEW' ? 'bg-blue-100 text-blue-800' : ''}
                            ${localTask.status === 'OPEN' ? 'bg-yellow-100 text-yellow-800' : ''}
                            ${localTask.status === 'OVERDUE' || localTask.status === 'ABANDONED' || localTask.status === 'CANCELLED' ? 'bg-red-100 text-red-800' : ''}
                        `}>
                            {localTask.status}
                        </span>
                        <span className="text-xs text-gray-500">
                            Due: {new Date(localTask.dueDate).toLocaleDateString()} {localTask.dueTime && `at ${localTask.dueTime}`}
                        </span>
                        <span className={`inline-flex items-center px-3 py-1 rounded-full text-xs font-semibold ${getPriorityClasses(localTask.priority)}`}>
                            {localTask.priority || "MEDIUM"} priority
                        </span>
                    </div>
                </div>
            </Modal.Header>
            <Modal.Body>
                <div className="space-y-4">
                    <div className="flex flex-wrap gap-2">
                        {leadHref && (
                            <Link href={leadHref} className="rounded-md border border-gray-200 px-3 py-1.5 text-xs font-medium text-[#00401C] hover:bg-gray-50">
                                View lead timeline
                            </Link>
                        )}
                        <TaskGoogleActions key={localTask._id} taskId={localTask._id} />
                    </div>
                    {taskActions.length > 0 && (
                        <div className="flex flex-wrap gap-2">
                            {taskActions.map((action: string) => (
                                <span key={action} className="inline-flex items-center rounded-full bg-[#e3f5e9] px-3 py-1 text-xs font-medium text-[#095a41]">
                                    {action}
                                </span>
                            ))}
                        </div>
                    )}
                    {renderCommentSection("TASK")}

                    {/* Instructions */}
                    {localTask.instruction && (
                        <div className="rounded-lg bg-gray-50 p-3">
                            <p className="text-sm text-gray-700">{localTask.instruction}</p>
                        </div>
                    )}

                    {/* Assigned To & Author */}
                    <div className="flex flex-wrap gap-4">
                        <div className="flex items-center gap-3">
                            <div className="flex items-center">
                                <img
                                    src={localTask.assigne?.[0]?.image || "/images/user.png"}
                                    alt=""
                                    className="h-9 w-9 rounded-full border-2 border-gray-200"
                                />
                            </div>
                            <div>
                                <p className="text-xs text-gray-500">Assigned to</p>
                                <p className="text-sm font-medium">{localTask.assigne?.[0]?.name || "Unassigned"}</p>
                            </div>
                        </div>

                        <div className="flex items-center gap-3 border-l pl-4">
                            <div className="flex items-center">
                                <img
                                    src={localTask.author?.image || "/images/user.png"}
                                    alt=""
                                    className="h-9 w-9 rounded-full border-2 border-gray-200"
                                />
                            </div>
                            <div>
                                <p className="text-xs text-gray-500">Created by</p>
                                <p className="text-sm font-medium">{localTask.author?.name}</p>
                            </div>
                        </div>
                    </div>

                    {/* Subtasks */}
                    {localTask.subtasks && localTask.subtasks.length > 0 && (
                        <div>
                            <div className="flex items-center justify-between mb-3">
                                <h4 className="font-semibold text-gray-900 flex items-center gap-2">
                                    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                                        <path d="M9 11l3 3L22 4"></path>
                                        <path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11"></path>
                                    </svg>
                                    Tasks ({completedCount}/{totalCount} completed)
                                </h4>
                                {completedCount > 0 && (
                                    <button
                                        onClick={() => setShowCompleted(!showCompleted)}
                                        className="text-xs px-3 py-1 rounded-full bg-gray-100 hover:bg-gray-200 transition-colors flex items-center gap-1"
                                    >
                                        {showCompleted ? (
                                            <>
                                                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                                                    <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"></path>
                                                    <circle cx="12" cy="12" r="3"></circle>
                                                </svg>
                                                Hide Completed Tasks
                                            </>
                                        ) : (
                                            <>
                                                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                                                    <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"></path>
                                                    <circle cx="12" cy="12" r="3"></circle>
                                                </svg>
                                                Show Completed Tasks
                                            </>
                                        )}
                                    </button>
                                )}
                            </div>
                            <div className="space-y-4">
                                {localTask.subtasks.map((subtask: any, subtaskIdx: number) => {
                                    const isCollapsed = collapsedSubtasks.has(subtaskIdx);

                                    return (
                                        <div key={subtaskIdx} className="rounded-lg border border-gray-300 bg-gray-50 p-3">
                                            {/* Task Title with Collapse Toggle */}
                                            <div className="mb-2 flex items-center gap-3">
                                                <button
                                                    onClick={() => toggleSubtaskCollapse(subtaskIdx)}
                                                    className="p-1 hover:bg-gray-200 rounded transition-colors"
                                                >
                                                    <svg
                                                        width="20"
                                                        height="20"
                                                        viewBox="0 0 24 24"
                                                        fill="none"
                                                        stroke="currentColor"
                                                        strokeWidth="2"
                                                        strokeLinecap="round"
                                                        strokeLinejoin="round"
                                                        className={`transition-transform ${isCollapsed ? '' : 'rotate-180'}`}
                                                    >
                                                        <polyline points="6 9 12 15 18 9"></polyline>
                                                    </svg>
                                                </button>
                                                {subtask.title && (
                                                    <h5 className="font-semibold text-gray-900">{subtask.title}</h5>
                                                )}
                                                <span className={`inline-flex items-center rounded-full px-2.5 py-1 text-[11px] font-semibold ${getPriorityClasses(subtask.priority)}`}>
                                                    {subtask.priority || "MEDIUM"}
                                                </span>
                                            </div>
                                            {Array.isArray(subtask.actions) && subtask.actions.length > 0 && !isCollapsed && (
                                                <div className="mb-3 flex flex-wrap gap-2 pl-12">
                                                    {subtask.actions.map((action: string) => (
                                                        <span key={action} className="inline-flex items-center rounded-full bg-white px-2.5 py-1 text-[11px] font-medium text-[#095a41] border border-[#f1d48b]">
                                                            {action}
                                                        </span>
                                                    ))}
                                                </div>
                                            )}

                                            {/* Subtask-level images & attachment */}
                                            {!isCollapsed && ((subtask.images && subtask.images.length > 0) || subtask.attachment) && (
                                                <div className="flex flex-wrap gap-2 mb-3 pl-12">
                                                    {subtask.images?.map((imgUrl: string, imgIdx: number) => (
                                                        <img
                                                            key={`img-${imgIdx}`}
                                                            src={imgUrl}
                                                            alt={`Subtask image ${imgIdx + 1}`}
                                                            onClick={() => setExpandedImage(imgUrl)}
                                                            className="w-16 h-16 object-cover rounded-lg border border-gray-200 hover:border-blue-400 transition-colors cursor-pointer"
                                                        />
                                                    ))}
                                                    {subtask.attachment && (
                                                        <div className="relative inline-block w-16 h-16">
                                                            {subtask.attachment.type === 'video' ? (
                                                                <video
                                                                    src={subtask.attachment.url}
                                                                    className="w-full h-full object-cover rounded-lg border border-gray-200"
                                                                    controls
                                                                />
                                                            ) : (
                                                                <a
                                                                    href={subtask.attachment.url}
                                                                    target="_blank"
                                                                    rel="noopener noreferrer"
                                                                    className="flex items-center justify-center w-full h-full bg-gray-100 rounded-lg border border-gray-200 hover:border-blue-400 transition-colors"
                                                                >
                                                                    <div className="text-center">
                                                                        <svg className="w-5 h-5 mx-auto text-red-500" fill="currentColor" viewBox="0 0 20 20">
                                                                            <path fillRule="evenodd" d="M4 4a2 2 0 012-2h4.586A2 2 0 0112 2.586L15.414 6A2 2 0 0116 7.414V16a2 2 0 01-2 2H6a2 2 0 01-2-2V4z" clipRule="evenodd" />
                                                                        </svg>
                                                                        <span className="text-xs text-gray-600">File</span>
                                                                    </div>
                                                                </a>
                                                            )}
                                                        </div>
                                                    )}
                                                </div>
                                            )}

                                            {/* Subtask Descriptions - Collapsible */}
                                            {!isCollapsed && subtask.description && subtask.description.length > 0 && (
                                                <div className="space-y-2 pl-6">
                                                    {subtask.description.map((desc: any, descIdx: number) => {
                                                        // Filter based on showCompleted
                                                        if (!showCompleted && desc.done) return null;

                                                        return (
                                                            <div
                                                                key={descIdx}
                                                                className={`border rounded-lg p-3 bg-white transition-all ${desc.done
                                                                    ? 'border-green-200 bg-green-50 opacity-75'
                                                                    : 'border-gray-200 hover:shadow-sm'
                                                                    }`}
                                                            >
                                                                <div className="flex items-start gap-3">
                                                                    <button
                                                                        onClick={() => handleToggleSubtask(subtaskIdx, descIdx)}
                                                                        disabled={toggleLoading}
                                                                        className="flex-shrink-0 mt-1 cursor-pointer"
                                                                    >
                                                                        <div
                                                                            className={`w-5 h-5 rounded border-2 flex items-center justify-center transition-all ${desc.done
                                                                                ? 'bg-green-500 border-green-500'
                                                                                : 'border-gray-300 hover:border-green-400'
                                                                                }`}
                                                                        >
                                                                            {desc.done && (
                                                                                <svg
                                                                                    width="14"
                                                                                    height="14"
                                                                                    viewBox="0 0 24 24"
                                                                                    fill="none"
                                                                                    stroke="white"
                                                                                    strokeWidth="3"
                                                                                    strokeLinecap="round"
                                                                                    strokeLinejoin="round"
                                                                                >
                                                                                    <polyline points="20 6 9 17 4 12"></polyline>
                                                                                </svg>
                                                                            )}
                                                                        </div>
                                                                    </button>
                                                                    <div className="flex-1">
                                                                        {desc.title && (
                                                                            <p
                                                                                className={`text-sm mb-2 ${desc.done
                                                                                    ? 'text-gray-400 line-through'
                                                                                    : 'text-gray-700'
                                                                                    }`}
                                                                            >
                                                                                {desc.title}
                                                                            </p>
                                                                        )}
                                                                        <div className="mb-2 flex flex-wrap gap-2">
                                                                            <span className={`inline-flex items-center rounded-full px-2.5 py-1 text-[11px] font-semibold ${getPriorityClasses(desc.priority)}`}>
                                                                                {desc.priority || "MEDIUM"}
                                                                            </span>
                                                                            {Array.isArray(desc.actions) && desc.actions.map((action: string) => (
                                                                                <span key={action} className="inline-flex items-center rounded-full bg-[#e3f5e9] px-2.5 py-1 text-[11px] font-medium text-[#095a41]">
                                                                                    {action}
                                                                                </span>
                                                                            ))}
                                                                        </div>

                                                                        {/* Description Images & Attachment */}
                                                                        {((desc.images && desc.images.length > 0) || desc.attachment) && (
                                                                            <div className="mt-2 flex flex-wrap gap-2">
                                                                                {desc.images?.map((imgUrl: string, imgIdx: number) => (
                                                                                    <img
                                                                                        key={`desc-img-${imgIdx}`}
                                                                                        src={imgUrl}
                                                                                        alt={`Image ${imgIdx + 1}`}
                                                                                        onClick={() => setExpandedImage(imgUrl)}
                                                                                        className="w-14 h-14 object-cover rounded-lg border border-gray-200 hover:border-blue-400 transition-colors cursor-pointer"
                                                                                    />
                                                                                ))}
                                                                                {desc.attachment && (
                                                                                    <div className="relative inline-block w-14 h-14">
                                                                                        {desc.attachment.type === 'video' ? (
                                                                                            <video
                                                                                                src={desc.attachment.url}
                                                                                                className="w-full h-full object-cover rounded-lg border border-gray-200"
                                                                                                controls
                                                                                            />
                                                                                        ) : (
                                                                                            <a
                                                                                                href={desc.attachment.url}
                                                                                                target="_blank"
                                                                                                rel="noopener noreferrer"
                                                                                                className="flex items-center justify-center w-full h-full bg-gray-100 rounded-lg border border-gray-200 hover:border-blue-400 transition-colors"
                                                                                            >
                                                                                                <div className="text-center">
                                                                                                    <svg className="w-5 h-5 mx-auto text-red-500" fill="currentColor" viewBox="0 0 20 20">
                                                                                                        <path fillRule="evenodd" d="M4 4a2 2 0 012-2h4.586A2 2 0 0112 2.586L15.414 6A2 2 0 0116 7.414V16a2 2 0 01-2 2H6a2 2 0 01-2-2V4z" clipRule="evenodd" />
                                                                                                    </svg>
                                                                                                    <span className="text-xs text-gray-600">File</span>
                                                                                                </div>
                                                                                            </a>
                                                                                        )}
                                                                                    </div>
                                                                                )}
                                                                            </div>
                                                                        )}
                                                                    </div>
                                                                </div>
                                                                {renderCommentSection("DESCRIPTION", subtaskIdx, descIdx)}
                                                            </div>
                                                        );
                                                    })}
                                                </div>
                                            )}
                                            {!isCollapsed && renderCommentSection("SUBTASK", subtaskIdx)}
                                        </div>
                                    );
                                })}
                            </div>
                        </div>
                    )}

                    {/* Main Task Images & Attachments */}
                    {/* {((localTask.images && localTask.images.length > 0) || localTask.asset) && (
                        <div>
                            <h4 className="font-semibold text-gray-900 mb-3 flex items-center gap-2">
                                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                                    <path d="M21.44 11.05l-9.19 9.19a6 6 0 0 1-8.49-8.49l9.19-9.19a4 4 0 0 1 5.66 5.66l-9.2 9.19a2 2 0 0 1-2.83-2.83l8.49-8.48"></path>
                                </svg>
                                Attachments ({(localTask.images?.length || 0) + (localTask.asset ? 1 : 0)})
                            </h4>
                            <div className="flex flex-wrap gap-3">
                                {localTask.images?.map((imgUrl: string, idx: number) => (
                                    <div key={`img-${idx}`} className="relative">
                                        <img
                                            src={imgUrl}
                                            alt={`Image ${idx + 1}`}
                                            onClick={() => setExpandedImage(imgUrl)}
                                            className="w-24 h-24 object-cover rounded-lg border border-gray-200 hover:border-blue-400 transition-colors cursor-pointer"
                                        />
                                    </div>
                                ))}
                                {localTask.asset && (
                                    <div className="relative">
                                        {localTask.asset.type === "video" ? (
                                            <video
                                                src={localTask.asset.url}
                                                className="w-24 h-24 object-cover rounded-lg border border-gray-200"
                                                controls
                                            />
                                        ) : (
                                            <a
                                                href={localTask.asset.url}
                                                target="_blank"
                                                rel="noopener noreferrer"
                                                className="flex items-center justify-center w-24 h-24 bg-gray-100 rounded-lg border border-gray-200 hover:border-blue-400 transition-colors"
                                            >
                                                <span className="text-blue-600 text-sm font-medium">View File</span>
                                            </a>
                                        )}
                                    </div>
                                )}
                            </div>
                        </div>
                    )} */}

                    {/* Timeline */}
                    <div className="bg-gray-50 rounded-lg p-4">
                        <div className="flex items-center justify-between text-sm">
                            <div>
                                <p className="text-gray-500">Created</p>
                                <p className="font-medium text-gray-900">{new Date(localTask.createdAt).toLocaleDateString()}</p>
                            </div>
                            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                                <polyline points="9 18 15 12 9 6"></polyline>
                            </svg>
                            <div>
                                <p className="text-gray-500">Due</p>
                                <p className="font-medium text-gray-900">{new Date(localTask.dueDate).toLocaleDateString()}</p>
                            </div>
                        </div>
                    </div>
                </div>
            </Modal.Body>

            {/* Image Expansion Modal */}
            {expandedImage && (
                <div
                    className="fixed inset-0 z-50 flex items-center justify-center bg-black bg-opacity-75 p-4"
                    onClick={() => setExpandedImage(null)}
                >
                    <div className="relative max-w-7xl max-h-full">
                        <button
                            onClick={() => setExpandedImage(null)}
                            className="absolute -top-10 right-0 text-white hover:text-gray-300 text-2xl font-bold"
                        >
                            ×
                        </button>
                        <img
                            src={expandedImage}
                            alt="Expanded view"
                            className="max-w-full max-h-[90vh] object-contain rounded-lg"
                            onClick={(e) => e.stopPropagation()}
                        />
                    </div>
                </div>
            )}
        </Modal>
    );
};

export default ViewTaskModal;
