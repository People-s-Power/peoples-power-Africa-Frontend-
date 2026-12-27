import React, { useEffect, useMemo, useState } from "react"
import { useQueryClient } from "@tanstack/react-query"
import { toast } from "sonner"
import { X } from "lucide-react"
import type { CrmContactType, CrmTag } from "@/types/crm"
import { ProxyRequestError } from "@/crm/crm-api"
import { useCrmContactMeta, useCrmCreateContactType, useCrmCreatePipeline, useCrmCreateTag, useCrmDeleteTag, useCrmPipelines } from "@/hooks/use-crm"
import type { PriorityTaskLevel, PriorityTaskSettings } from "@/hooks/use-priority-task-settings"
import { usePriorityTaskSettings, useSavePriorityTaskSettings } from "@/hooks/use-priority-task-settings"
import { useSaveTaskActionSettings, useTaskActionSettings } from "@/hooks/use-task-action-settings"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Separator } from "@/components/ui/separator"
import { Switch } from "@/components/ui/switch"
import { Textarea } from "@/components/ui/textarea"
import { ConfirmDialog } from "@/components/ui/confirm-dialog"
import { SmartButton, type SmartButtonStatus } from "@/components/ui/smart-button"
import { cn } from "@/lib/utils"

function byName(a: { name?: string }, b: { name?: string }) {
  return String(a?.name || "").localeCompare(String(b?.name || ""))
}

export function CrmContactMetaSettings({ orgId }: { orgId: string }) {
  const queryClient = useQueryClient()
  const metaQuery = useCrmContactMeta(orgId)
  const pipelinesQuery = useCrmPipelines(orgId)
  const prioritySettingsQuery = usePriorityTaskSettings(orgId)
  const savePrioritySettings = useSavePriorityTaskSettings()
  const taskActionSettingsQuery = useTaskActionSettings(orgId)
  const saveTaskActionSettings = useSaveTaskActionSettings()

  const createTag = useCrmCreateTag(orgId)
  const deleteTag = useCrmDeleteTag(orgId)
  const createContactType = useCrmCreateContactType(orgId)
  const createPipeline = useCrmCreatePipeline(orgId)

  const tags = useMemo<CrmTag[]>(() => (Array.isArray(metaQuery.data?.tags) ? metaQuery.data!.tags.slice().sort(byName) : []), [metaQuery.data?.tags])
  const contactTypes = useMemo<CrmContactType[]>(() => {
    const list = Array.isArray(pipelinesQuery.data) ? pipelinesQuery.data : []
    return list
      .slice()
      .map((p: any) => ({ id: String(p?.id || ""), orgId, name: String(p?.name || "") } as CrmContactType))
      .filter((p: any) => Boolean(p.id) && Boolean(p.name))
      .sort(byName)
  }, [orgId, pipelinesQuery.data])

  const [tagName, setTagName] = useState("")
  const [tagColor, setTagColor] = useState<string>("#00401C")

  const [contactTypeName, setContactTypeName] = useState("")
  const [contactTypeDescription, setContactTypeDescription] = useState("")

  const [priorityTouched, setPriorityTouched] = useState(false)
  const [priorityDraft, setPriorityDraft] = useState<PriorityTaskSettings>({
    enabled: false,
    level: "HIGH",
    lockByDefault: false,
  })

  const [tagToDelete, setTagToDelete] = useState<CrmTag | null>(null)

  const [addTagStatus, setAddTagStatus] = useState<SmartButtonStatus>("idle")
  const [addContactTypeStatus, setAddContactTypeStatus] = useState<SmartButtonStatus>("idle")
  const [savePriorityStatus, setSavePriorityStatus] = useState<SmartButtonStatus>("idle")
  const [saveTaskActionsStatus, setSaveTaskActionsStatus] = useState<SmartButtonStatus>("idle")
  const [taskActionTouched, setTaskActionTouched] = useState(false)
  const [taskActionInput, setTaskActionInput] = useState("")
  const [taskActionDraft, setTaskActionDraft] = useState<string[]>([])

  const errorToMessage = (e: unknown, fallback: string) => {
    if (e instanceof ProxyRequestError) {
      if (e.status === 409) return String(e.message || fallback)
      return String(e.message || fallback)
    }
    const msg = typeof (e as any)?.message === "string" ? (e as any).message : ""
    return msg || fallback
  }

  useEffect(() => {
    if (!prioritySettingsQuery.data) return
    if (priorityTouched) return

    const raw = prioritySettingsQuery.data as any
    const levelRaw = String(raw?.level || "HIGH").toUpperCase()
    const level = (levelRaw === "LOW" || levelRaw === "MEDIUM" || levelRaw === "HIGH" ? levelRaw : "HIGH") as PriorityTaskLevel

    setPriorityDraft({
      enabled: Boolean(raw?.enabled),
      level,
      lockByDefault: Boolean(raw?.lockByDefault),
    })
  }, [prioritySettingsQuery.data, priorityTouched])

  useEffect(() => {
    if (!taskActionSettingsQuery.data) return
    if (taskActionTouched) return
    const next = Array.isArray((taskActionSettingsQuery.data as any).customActions)
      ? (taskActionSettingsQuery.data as any).customActions.map((v: any) => String(v || "").trim()).filter(Boolean)
      : []
    setTaskActionDraft(Array.from(new Set(next)))
  }, [taskActionSettingsQuery.data, taskActionTouched])

  const handleSavePrioritySettings = async () => {
    setSavePriorityStatus("loading")
    try {
      await savePrioritySettings.mutateAsync({ orgId, ...priorityDraft })
      setSavePriorityStatus("success")
      setPriorityTouched(false)
      queryClient.invalidateQueries({ queryKey: ["org", "priority-task-settings", orgId] })
      setTimeout(() => setSavePriorityStatus("idle"), 2000)
    } catch (e) {
      setSavePriorityStatus("error")
      toast.error(errorToMessage(e, "Failed to save priority task settings"))
      setTimeout(() => setSavePriorityStatus("idle"), 3000)
    }
  }

  const handleAddTaskAction = () => {
    const value = taskActionInput.trim().replace(/\s+/g, " ")
    if (!value) {
      toast.error("Task action is required")
      return
    }
    if (taskActionDraft.some((item) => item.toLowerCase() === value.toLowerCase())) {
      toast.error("Task action already exists")
      return
    }
    setTaskActionTouched(true)
    setTaskActionDraft((prev) => [...prev, value])
    setTaskActionInput("")
  }

  const handleSaveTaskActions = async () => {
    setSaveTaskActionsStatus("loading")
    try {
      await saveTaskActionSettings.mutateAsync({ orgId, customActions: taskActionDraft })
      setSaveTaskActionsStatus("success")
      setTaskActionTouched(false)
      queryClient.invalidateQueries({ queryKey: ["org", "task-action-settings", orgId] })
      setTimeout(() => setSaveTaskActionsStatus("idle"), 2000)
    } catch (e) {
      setSaveTaskActionsStatus("error")
      toast.error(errorToMessage(e, "Failed to save task actions"))
      setTimeout(() => setSaveTaskActionsStatus("idle"), 3000)
    }
  }

  const handleAddTag = async () => {
    const name = tagName.trim()
    if (!name) {
      toast.error("Tag name is required")
      return
    }
    const color = String(tagColor || "").trim() || undefined
    setAddTagStatus("loading")
    try {
      const created = await createTag.mutateAsync({ name, ...(color ? { color } : {}) })
      setAddTagStatus("success")
      if (created?.id) {
        queryClient.setQueryData(["crm", "contact-meta", orgId], (prev: any) => {
          const prevTags = Array.isArray(prev?.tags) ? prev.tags : []
          const nextTags = prevTags.some((t: any) => t?.id === created.id) ? prevTags : [...prevTags, created]
          return { ...(prev || {}), tags: nextTags, contactTypes: Array.isArray(prev?.contactTypes) ? prev.contactTypes : [] }
        })
      }
      setTagName("")
      setTimeout(() => setAddTagStatus("idle"), 2000)
    } catch (e) {
      setAddTagStatus("error")
      toast.error(errorToMessage(e, "Failed to add tag"))
      setTimeout(() => setAddTagStatus("idle"), 3000)
    }
  }

  const handleDeleteTag = (tag: CrmTag) => {
    setTagToDelete(tag)
  }

  const confirmDeleteTag = async () => {
    if (!tagToDelete) return

    try {
      await deleteTag.mutateAsync({ tagId: tagToDelete.id })
      queryClient.setQueryData(["crm", "contact-meta", orgId], (prev: any) => {
        const prevTags = Array.isArray(prev?.tags) ? prev.tags : []
        const nextTags = prevTags.filter((t: any) => t?.id !== tagToDelete.id)
        return { ...(prev || {}), tags: nextTags, contactTypes: Array.isArray(prev?.contactTypes) ? prev.contactTypes : [] }
      })
      toast.success("Tag deleted")
    } catch (e) {
      toast.error(errorToMessage(e, "Failed to delete tag"))
    } finally {
      setTagToDelete(null)
    }
  }

  const handleAddContactType = async () => {
    const name = contactTypeName.trim()
    if (!name) {
      toast.error("Contact type name is required")
      return
    }
    const description = contactTypeDescription.trim() || undefined
    setAddContactTypeStatus("loading")
    try {
      // Pipelines are the canonical "contact types". Create a pipeline first, then sync a contact type record for compatibility.
      const existing = (Array.isArray(pipelinesQuery.data) ? pipelinesQuery.data : []).find((p: any) => String(p?.name || "").trim().toLowerCase() === name.toLowerCase())
      if (!existing) {
        await createPipeline.mutateAsync({ name })
      }

      try {
        await createContactType.mutateAsync({ name, ...(description ? { description } : {}) })
      } catch (e: any) {
        if (!(e instanceof ProxyRequestError && e.status === 409)) throw e
      }

      setAddContactTypeStatus("success")
      setContactTypeName("")
      setContactTypeDescription("")
      setTimeout(() => setAddContactTypeStatus("idle"), 2000)
    } catch (e) {
      setAddContactTypeStatus("error")
      toast.error(errorToMessage(e, "Failed to add contact type"))
      setTimeout(() => setAddContactTypeStatus("idle"), 3000)
    }
  }

  return (
    <div className="space-y-4">
      <div className="rounded-2xl border border-[#d8e3db] bg-white p-4">
        <div className="text-lg font-bold text-[#00401C]">Contact Types & Tags</div>
        <div className="text-sm text-[#5f7267]">Define the dropdowns used across your CRM contacts.</div>
      </div>

      {metaQuery.isLoading ? <div className="text-sm text-[#5f7267]">Loading…</div> : null}
      {metaQuery.isError ? <div className="text-sm text-red-600">Failed to load contact meta.</div> : null}

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Card className="border-[#e5eee8] shadow-none">
          <CardHeader>
            <CardTitle className="text-[#00401C]">Tags</CardTitle>
            <CardDescription>Use tags to quickly group and filter contacts.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="crm-tag-name">New tag</Label>
              <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                <Input
                  id="crm-tag-name"
                  className="h-10"
                  value={tagName}
                  onChange={(e) => setTagName(e.target.value)}
                  placeholder="e.g., VIP"
                />
                <div className="flex items-center gap-2">
                  <input
                    aria-label="Tag color"
                    type="color"
                    value={tagColor}
                    onChange={(e) => setTagColor(e.target.value)}
                    className="h-10 w-12 rounded-md border border-input bg-background p-1"
                  />
                  <SmartButton 
                    status={addTagStatus} 
                    className="h-10" 
                    onClick={handleAddTag}
                    successText="Added"
                  >
                    Add
                  </SmartButton>
                </div>
              </div>
            </div>

            <Separator />

            {tags.length ? (
              <div className="flex flex-wrap gap-2">
                {tags.map((t) => (
                  <Badge key={t.id} variant="secondary" className="flex items-center gap-2 pr-1">
                    <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: t.color || "#94a3b8" }} />
                    <span>{t.name}</span>
                    <button
                      type="button"
                      aria-label={`Delete tag ${t.name}`}
                      className="ml-1 inline-flex h-5 w-5 items-center justify-center rounded-sm hover:bg-black/10 disabled:opacity-50"
                      onClick={(e) => {
                        e.preventDefault()
                        e.stopPropagation()
                        handleDeleteTag(t)
                      }}
                      disabled={deleteTag.isPending}
                    >
                      <X className="h-3 w-3" />
                    </button>
                  </Badge>
                ))}
              </div>
            ) : (
              <div className="text-sm text-[#5f7267]">No tags yet.</div>
            )}
          </CardContent>
        </Card>

        <Card className="border-[#e5eee8] shadow-none">
          <CardHeader>
            <CardTitle className="text-[#00401C]">Task Actions</CardTitle>
            <CardDescription>Add organization-specific actions for task creation dropdowns.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="flex flex-col gap-2 sm:flex-row">
              <Input
                className="h-10"
                value={taskActionInput}
                onChange={(e) => setTaskActionInput(e.target.value)}
                placeholder="e.g., Send invoice"
              />
              <Button type="button" variant="outline" onClick={handleAddTaskAction} className="h-10">
                Add
              </Button>
            </div>

            {taskActionDraft.length ? (
              <div className="flex flex-wrap gap-2">
                {taskActionDraft.map((action) => (
                  <Badge key={action} variant="secondary" className="flex items-center gap-2 pr-1">
                    <span>{action}</span>
                    <button
                      type="button"
                      aria-label={`Delete action ${action}`}
                      className="ml-1 inline-flex h-5 w-5 items-center justify-center rounded-sm hover:bg-black/10"
                      onClick={() => {
                        setTaskActionTouched(true)
                        setTaskActionDraft((prev) => prev.filter((item) => item !== action))
                      }}
                    >
                      <X className="h-3 w-3" />
                    </button>
                  </Badge>
                ))}
              </div>
            ) : (
              <div className="text-sm text-[#5f7267]">No custom task actions yet.</div>
            )}

            {taskActionSettingsQuery.isError ? (
              <div className="text-sm text-[#a94442]">Unable to load task action settings.</div>
            ) : null}

            <div className="flex items-center justify-end gap-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  const data = taskActionSettingsQuery.data
                  if (!data) return
                  setTaskActionTouched(false)
                  setTaskActionDraft(Array.isArray(data.customActions) ? data.customActions : [])
                }}
                disabled={!taskActionTouched || taskActionSettingsQuery.isLoading || saveTaskActionSettings.isPending}
              >
                Reset
              </Button>
              <SmartButton
                status={saveTaskActionsStatus}
                onClick={handleSaveTaskActions}
                disabled={!taskActionTouched || taskActionSettingsQuery.isLoading}
                successText="Saved"
              >
                Save
              </SmartButton>
            </div>
          </CardContent>
        </Card>

        <Card className="border-[#e5eee8] shadow-none">
          <CardHeader>
            <CardTitle className="text-[#00401C]">Priority Task</CardTitle>
            <CardDescription>Configure organization-wide defaults for priority tasks.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="flex items-center justify-between gap-3 rounded-lg border border-[#e5eee8] px-3 py-2">
              <div>
                <div className="text-sm font-semibold text-[#00401C]">Enable priority tasks</div>
                <div className="text-xs text-[#5f7267]">If disabled, creating priority tasks will be blocked.</div>
              </div>
              <Switch
                checked={priorityDraft.enabled}
                onCheckedChange={(enabled) => {
                  setPriorityTouched(true)
                  setPriorityDraft((prev) => ({ ...prev, enabled }))
                }}
                disabled={prioritySettingsQuery.isLoading || savePrioritySettings.isPending}
              />
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div className="grid gap-2">
                <Label>Priority level</Label>
                <Select
                  value={priorityDraft.level}
                  onValueChange={(level) => {
                    setPriorityTouched(true)
                    setPriorityDraft((prev) => ({ ...prev, level: level as PriorityTaskLevel }))
                  }}
                  disabled={!priorityDraft.enabled || prioritySettingsQuery.isLoading || savePrioritySettings.isPending}
                >
                  <SelectTrigger className="h-10">
                    <SelectValue placeholder="Select level" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="LOW">Low</SelectItem>
                    <SelectItem value="MEDIUM">Medium</SelectItem>
                    <SelectItem value="HIGH">High</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div className="flex items-center justify-between gap-3 rounded-lg border border-[#e5eee8] px-3 py-2">
                <div>
                  <div className="text-sm font-semibold text-[#00401C]">Lock by default</div>
                  <div className="text-xs text-[#5f7267]">New priority tasks default to locked.</div>
                </div>
                <Switch
                  checked={priorityDraft.lockByDefault}
                  onCheckedChange={(lockByDefault) => {
                    setPriorityTouched(true)
                    setPriorityDraft((prev) => ({ ...prev, lockByDefault }))
                  }}
                  disabled={!priorityDraft.enabled || prioritySettingsQuery.isLoading || savePrioritySettings.isPending}
                />
              </div>
            </div>

            {prioritySettingsQuery.isError ? (
              <div className="text-sm text-[#a94442]">Unable to load priority task settings.</div>
            ) : null}

            <div className="flex items-center justify-end gap-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  const data = prioritySettingsQuery.data
                  if (!data) return
                  setPriorityTouched(false)
                  setPriorityDraft({
                    enabled: Boolean(data.enabled),
                    level: data.level,
                    lockByDefault: Boolean(data.lockByDefault),
                  })
                }}
                disabled={!priorityTouched || prioritySettingsQuery.isLoading || savePrioritySettings.isPending}
              >
                Reset
              </Button>
              <SmartButton
                status={savePriorityStatus}
                onClick={handleSavePrioritySettings}
                disabled={!priorityTouched || prioritySettingsQuery.isLoading}
                successText="Saved"
              >
                Save
              </SmartButton>
            </div>
          </CardContent>
        </Card>

        <Card className="border-[#e5eee8] shadow-none">
          <CardHeader>
            <CardTitle className="text-[#00401C]">Contact Types</CardTitle>
            <CardDescription>Contact types are sourced from your pipelines. Creating a contact type creates a new pipeline.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="crm-contact-type-name">New contact type</Label>
              <Input
                id="crm-contact-type-name"
                className="h-10"
                value={contactTypeName}
                onChange={(e) => setContactTypeName(e.target.value)}
                placeholder="e.g., Donor"
              />
              <Textarea
                value={contactTypeDescription}
                onChange={(e) => setContactTypeDescription(e.target.value)}
                placeholder="Optional description"
              />
              <div className="flex justify-end">
                <SmartButton 
                  status={addContactTypeStatus} 
                  className="h-10" 
                  onClick={handleAddContactType}
                  successText="Type Added"
                >
                  Add
                </SmartButton>
              </div>
            </div>

            <Separator />

            {contactTypes.length ? (
              <div className="space-y-2">
                {contactTypes.map((t) => (
                  <div key={t.id} className="rounded-lg border border-[#e5eee8] px-3 py-2">
                    <div className="text-sm font-semibold text-[#00401C]">{t.name}</div>
                    {t.description ? <div className="mt-0.5 text-xs text-[#5f7267]">{t.description}</div> : null}
                  </div>
                ))}
              </div>
            ) : (
              <div className="text-sm text-[#5f7267]">No contact types yet.</div>
            )}
          </CardContent>
        </Card>
      </div>

      <ConfirmDialog
        isOpen={!!tagToDelete}
        onOpenChange={(open) => !open && setTagToDelete(null)}
        onConfirm={confirmDeleteTag}
        title="Delete Tag"
        description={`Are you sure you want to delete the tag "${tagToDelete?.name}"?`}
        variant="destructive"
        confirmText="Delete Tag"
      />
    </div>
  )
}
