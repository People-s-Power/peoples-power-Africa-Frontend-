import React, { useEffect, useState, useMemo } from "react"
import axios from "axios"
import { SERVER_URL } from "utils/constants"
import { toast } from "react-toastify"
import { Loader } from "rsuite"
import { Plus, Trash2, Edit2, Search, MessageSquareText, X, Zap, AlertTriangle } from "lucide-react"

interface QuickReply {
  _id: string
  shortcut: string
  content: string
}

export function QuickRepliesSettings({ orgId }: { orgId: string }) {
  const [replies, setReplies] = useState<QuickReply[]>([])
  const [loading, setLoading] = useState(false)
  const [saving, setSaving] = useState(false)
  const [searchQuery, setSearchQuery] = useState("")

  const [editingId, setEditingId] = useState<string | null>(null)
  const [shortcut, setShortcut] = useState("")
  const [content, setContent] = useState("")

  const [showForm, setShowForm] = useState(false)
  const [deleteTarget, setDeleteTarget] = useState<QuickReply | null>(null)

  const filteredReplies = useMemo(() => {
    if (!searchQuery.trim()) return replies
    const q = searchQuery.toLowerCase()
    return replies.filter(
      r => r.shortcut.toLowerCase().includes(q) || r.content.toLowerCase().includes(q)
    )
  }, [replies, searchQuery])

  const fetchReplies = async () => {
    if (!orgId) return
    try {
      setLoading(true)
      const { data } = await axios.get(`${SERVER_URL}/api/v5/omnichannel/quick-replies?orgId=${orgId}`, {
        headers: { "x-acting-as": `org:${orgId}` }
      })
      if (data.success) {
        setReplies(data.data)
      }
    } catch (err) {
      toast.error("Failed to load quick replies")
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    fetchReplies()
  }, [orgId])

  const resetForm = () => {
    setShortcut("")
    setContent("")
    setEditingId(null)
    setShowForm(false)
  }

  const handleSave = async () => {
    if (!shortcut.trim() || !content.trim()) {
      toast.warning("Both shortcut and content are required")
      return
    }

    try {
      setSaving(true)
      const payload = { orgId, shortcut, content }
      if (editingId) {
        await axios.put(`${SERVER_URL}/api/v5/omnichannel/quick-replies/${editingId}`, payload, {
          headers: { "x-acting-as": `org:${orgId}` }
        })
        toast.success("Quick reply updated")
      } else {
        await axios.post(`${SERVER_URL}/api/v5/omnichannel/quick-replies`, payload, {
          headers: { "x-acting-as": `org:${orgId}` }
        })
        toast.success("Quick reply created")
      }
      fetchReplies()
      resetForm()
    } catch (err: any) {
      toast.error(err.response?.data?.message || "Failed to save quick reply")
    } finally {
      setSaving(false)
    }
  }

  const confirmDelete = async () => {
    if (!deleteTarget) return
    try {
      await axios.delete(`${SERVER_URL}/api/v5/omnichannel/quick-replies/${deleteTarget._id}?orgId=${orgId}`, {
        headers: { "x-acting-as": `org:${orgId}` }
      })
      toast.success("Quick reply deleted")
      fetchReplies()
    } catch (err) {
      toast.error("Failed to delete quick reply")
    } finally {
      setDeleteTarget(null)
    }
  }

  const handleEdit = (reply: QuickReply) => {
    setEditingId(reply._id)
    setShortcut(reply.shortcut)
    setContent(reply.content)
    setShowForm(true)
  }

  return (
    <>
      <style>{`
        @keyframes qr-slide-down {
          from { opacity: 0; transform: translateY(-12px); }
          to { opacity: 1; transform: translateY(0); }
        }
        @keyframes qr-fade-in {
          from { opacity: 0; transform: scale(0.97); }
          to { opacity: 1; transform: scale(1); }
        }
        @keyframes qr-overlay-in {
          from { opacity: 0; }
          to { opacity: 1; }
        }
        .qr-slide-down { animation: qr-slide-down 0.25s ease-out; }
        .qr-fade-in { animation: qr-fade-in 0.2s ease-out; }
        .qr-overlay-in { animation: qr-overlay-in 0.15s ease-out; }
        .qr-card {
          transition: all 0.2s cubic-bezier(0.4, 0, 0.2, 1);
        }
        .qr-card:hover {
          border-color: #b7cebe;
          box-shadow: 0 2px 12px rgba(23, 55, 40, 0.06);
          transform: translateY(-1px);
        }
        .qr-action-btn {
          transition: all 0.15s ease;
        }
        .qr-action-btn:hover {
          transform: scale(1.1);
        }
      `}</style>

      <div className="rounded-2xl border border-[#d8e3db] bg-white overflow-hidden">
        {/* Header */}
        <div className="px-5 py-4 bg-gradient-to-r from-[#f6faf7] via-white to-[#f6faf7] border-b border-[#e8f0eb]">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="flex items-center justify-center w-10 h-10 rounded-xl bg-gradient-to-br from-[#00401C] to-[#0B6E4F] shadow-sm">
                <Zap className="h-5 w-5 text-white" />
              </div>
              <div>
                <div className="text-lg font-bold text-[#00401C] tracking-tight">Quick Replies</div>
                <div className="text-[13px] text-[#5f7267]">
                  Message templates triggered with <span className="font-mono text-[#00401C] bg-[#e8f0eb] px-1.5 py-0.5 rounded text-xs">/</span> in any composer
                </div>
              </div>
            </div>
            <div className="flex items-center gap-2">
              {replies.length > 0 && (
                <span className="px-2.5 py-1 rounded-full bg-[#e8f0eb] text-[#0B6E4F] text-xs font-semibold tabular-nums">
                  {replies.length} template{replies.length !== 1 ? "s" : ""}
                </span>
              )}
              {!showForm && (
                <button
                  onClick={() => { resetForm(); setShowForm(true) }}
                  className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-gradient-to-r from-[#e8920b] to-[#d4800a] text-white font-medium text-sm shadow-sm hover:shadow-md transition-all duration-200 hover:brightness-110 active:scale-[0.98]"
                >
                  <Plus className="h-4 w-4" />
                  New Template
                </button>
              )}
            </div>
          </div>
        </div>

        {/* Form */}
        {showForm && (
          <div className="qr-slide-down border-b border-[#e8f0eb]">
            <div className="px-5 py-4 bg-gradient-to-b from-[#f8fbf9] to-white">
              <div className="flex items-center justify-between mb-4">
                <div className="flex items-center gap-2">
                  <div className={`w-2 h-2 rounded-full ${editingId ? "bg-blue-500" : "bg-emerald-500"}`} />
                  <span className="font-semibold text-[#00401C] text-[15px]">
                    {editingId ? "Edit Template" : "New Template"}
                  </span>
                </div>
                <button
                  onClick={resetForm}
                  className="p-1.5 rounded-lg text-[#8fa398] hover:text-[#00401C] hover:bg-[#e8f0eb] transition-colors"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="space-y-4">
                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wider text-[#678173] mb-2">
                    Shortcut
                  </label>
                  <div className="relative">
                    <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[#8fa398] font-mono text-sm">/</span>
                    <input
                      type="text"
                      value={shortcut}
                      onChange={e => setShortcut(e.target.value.replace(/\s/g, '').toLowerCase())}
                      placeholder="greet"
                      className="w-full rounded-xl border border-[#cfddd3] bg-white pl-8 pr-3 py-2.5 text-sm outline-none focus:border-[#0B6E4F] focus:ring-2 focus:ring-[#0B6E4F]/10 transition-all duration-200 placeholder:text-[#b0c4b8]"
                      autoFocus
                    />
                  </div>
                  <p className="text-xs text-[#8fa398] mt-1.5">No spaces — this is what you type to insert the template</p>
                </div>

                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wider text-[#678173] mb-2">
                    Message Content
                  </label>
                  <textarea
                    value={content}
                    onChange={e => setContent(e.target.value)}
                    placeholder="Hi there! How can I help you today?"
                    rows={4}
                    className="w-full rounded-xl border border-[#cfddd3] bg-white px-3.5 py-2.5 text-sm outline-none focus:border-[#0B6E4F] focus:ring-2 focus:ring-[#0B6E4F]/10 transition-all duration-200 resize-y min-h-[100px] placeholder:text-[#b0c4b8]"
                  />
                </div>

                <div className="flex justify-end gap-2 pt-1">
                  <button
                    onClick={resetForm}
                    className="px-4 py-2.5 rounded-xl border border-[#cfddd3] text-[#5f7267] text-sm font-medium hover:bg-[#f8fbf9] transition-colors"
                  >
                    Cancel
                  </button>
                  <button
                    onClick={handleSave}
                    disabled={saving || !shortcut.trim() || !content.trim()}
                    className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-[#e8920b] to-[#d4800a] text-white text-sm font-medium hover:brightness-110 transition-all disabled:opacity-40 disabled:cursor-not-allowed shadow-sm"
                  >
                    {saving ? "Saving..." : editingId ? "Update Template" : "Create Template"}
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* List */}
        <div className="px-5 py-4">
          {loading ? (
            <div className="flex justify-center py-12"><Loader /></div>
          ) : replies.length === 0 ? (
            <div className="qr-fade-in flex flex-col items-center py-12 px-4">
              <div className="flex items-center justify-center w-16 h-16 rounded-2xl bg-gradient-to-br from-[#e8f0eb] to-[#f6faf7] mb-4">
                <MessageSquareText className="h-8 w-8 text-[#8fa398]" />
              </div>
              <div className="text-[15px] font-semibold text-[#00401C] mb-1">No templates yet</div>
              <div className="text-sm text-[#8fa398] text-center max-w-xs mb-5">
                Create your first quick reply template to speed up conversations
              </div>
              {!showForm && (
                <button
                  onClick={() => { resetForm(); setShowForm(true) }}
                  className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-gradient-to-r from-[#e8920b] to-[#d4800a] text-white font-medium text-sm shadow-sm hover:shadow-md transition-all"
                >
                  <Plus className="h-4 w-4" />
                  Create Template
                </button>
              )}
            </div>
          ) : (
            <>
              {/* Search bar */}
              {replies.length > 2 && (
                <div className="relative mb-4">
                  <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-[#8fa398]" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={e => setSearchQuery(e.target.value)}
                    placeholder="Search templates..."
                    className="w-full rounded-xl border border-[#e3ece5] bg-[#f8fbf9] pl-9 pr-3 py-2.5 text-sm outline-none focus:border-[#b7cebe] focus:bg-white focus:ring-2 focus:ring-[#c8ddcf]/20 transition-all duration-200 placeholder:text-[#b0c4b8]"
                  />
                </div>
              )}

              <div className="grid gap-2.5">
                {filteredReplies.map(reply => (
                  <div
                    key={reply._id}
                    className="qr-card group flex items-start gap-3 rounded-xl border border-[#e3ece5] p-3.5 bg-white cursor-default"
                  >
                    {/* Shortcut badge */}
                    <div className="shrink-0 mt-0.5">
                      <span className="inline-flex items-center font-mono text-xs font-semibold text-[#0B6E4F] bg-[#e8f0eb] px-2.5 py-1 rounded-lg">
                        /{reply.shortcut}
                      </span>
                    </div>

                    {/* Content */}
                    <div className="flex-1 min-w-0">
                      <div className="text-sm text-[#3d5a4a] whitespace-pre-wrap leading-relaxed line-clamp-3">
                        {reply.content}
                      </div>
                    </div>

                    {/* Action icons */}
                    <div className="flex items-center gap-1 shrink-0 transition-opacity duration-150">
                      <button
                        onClick={() => handleEdit(reply)}
                        className="qr-action-btn p-2 rounded-lg text-[#8fa398] hover:text-[#2563eb] hover:bg-blue-50 transition-colors"
                        title="Edit"
                      >
                        <Edit2 className="h-3.5 w-3.5" />
                      </button>
                      <button
                        onClick={() => setDeleteTarget(reply)}
                        className="qr-action-btn p-2 rounded-lg text-[#8fa398] hover:text-[#dc2626] hover:bg-red-50 transition-colors"
                        title="Delete"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                ))}

                {filteredReplies.length === 0 && searchQuery && (
                  <div className="text-center py-8 text-sm text-[#8fa398]">
                    No templates match &ldquo;{searchQuery}&rdquo;
                  </div>
                )}
              </div>
            </>
          )}
        </div>
      </div>

      {/* Delete confirmation modal */}
      {deleteTarget && (
        <div
          className="qr-overlay-in fixed inset-0 bg-black/40 backdrop-blur-sm flex items-center justify-center p-4 z-50"
          onClick={() => setDeleteTarget(null)}
        >
          <div
            className="qr-fade-in bg-white rounded-2xl p-5 w-full max-w-sm shadow-xl"
            onClick={e => e.stopPropagation()}
          >
            <div className="flex items-center gap-3 mb-3">
              <div className="flex items-center justify-center w-10 h-10 rounded-xl bg-red-50">
                <AlertTriangle className="h-5 w-5 text-red-500" />
              </div>
              <div>
                <div className="font-semibold text-[#00401C] text-[15px]">Delete Template</div>
                <div className="text-xs text-[#8fa398]">This action cannot be undone</div>
              </div>
            </div>
            <div className="rounded-xl bg-[#f8fbf9] border border-[#e3ece5] p-3 mb-4">
              <span className="font-mono text-xs font-semibold text-[#0B6E4F] bg-[#e8f0eb] px-2 py-0.5 rounded">
                /{deleteTarget.shortcut}
              </span>
              <div className="text-sm text-[#5f7267] mt-2 line-clamp-2">{deleteTarget.content}</div>
            </div>
            <div className="flex justify-end gap-2">
              <button
                onClick={() => setDeleteTarget(null)}
                className="px-4 py-2.5 rounded-xl border border-[#cfddd3] text-[#5f7267] text-sm font-medium hover:bg-[#f8fbf9] transition-colors"
              >
                Cancel
              </button>
              <button
                onClick={confirmDelete}
                className="px-4 py-2.5 rounded-xl bg-red-600 text-white text-sm font-medium hover:bg-red-700 transition-colors shadow-sm"
              >
                Delete
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  )
}
