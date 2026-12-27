"use client"

import React, { useCallback, useMemo, useRef, useState } from "react"
import {
  useEmailLists,
  useCreateEmailList,
  useDeleteEmailList,
  useAddContacts,
  useRemoveContacts,
} from "@/hooks/use-email-campaign"
import { ScrollArea } from "@/components/ui/scroll-area"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Badge } from "@/components/ui/badge"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Separator } from "@/components/ui/separator"
import { Textarea } from "@/components/ui/textarea"
import { toast } from "sonner"
import { cn } from "@/lib/utils"
import { format } from "date-fns"
import {
  Loader2,
  Plus,
  Trash2,
  Users,
  BookUser,
  FileUp,
  X,
  Mail,
  Search,
} from "lucide-react"
import type { EmailList, EmailContact } from "@/types/email-campaign"

interface EmailListManagerProps {
  orgId: string
}

interface NewContactRow {
  email: string
  name: string
}

export function EmailListManager({ orgId }: EmailListManagerProps) {
  const { data: listsData, isLoading: listsLoading } = useEmailLists(orgId)
  const createList = useCreateEmailList()
  const deleteList = useDeleteEmailList()
  const addContacts = useAddContacts()
  const removeContacts = useRemoveContacts()

  const [selectedListId, setSelectedListId] = useState<string | null>(null)
  const [isCreating, setIsCreating] = useState(false)
  const [newListName, setNewListName] = useState("")
  const [newListDescription, setNewListDescription] = useState("")
  const [searchQuery, setSearchQuery] = useState("")
  const [bulkText, setBulkText] = useState("")
  const [newContacts, setNewContacts] = useState<NewContactRow[]>([{ email: "", name: "" }])
  const fileInputRef = useRef<HTMLInputElement>(null)

  const lists = useMemo(() => listsData?.lists || [], [listsData])
  const selectedList = useMemo(
    () => lists.find((l) => l.id === selectedListId) || null,
    [lists, selectedListId],
  )

  const filteredLists = useMemo(() => {
    if (!searchQuery.trim()) return lists
    const q = searchQuery.toLowerCase()
    return lists.filter(
      (l) => l.name.toLowerCase().includes(q) || l.description.toLowerCase().includes(q),
    )
  }, [lists, searchQuery])

  const handleCreateList = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!newListName.trim()) {
      toast.error("List name is required")
      return
    }
    try {
      await createList.mutateAsync({
        orgId,
        name: newListName.trim(),
        description: newListDescription.trim(),
      })
      toast.success("List created")
      setNewListName("")
      setNewListDescription("")
      setIsCreating(false)
    } catch (error: any) {
      toast.error("Failed to create list", { description: error?.message })
    }
  }

  const handleDeleteList = async (listId: string) => {
    try {
      await deleteList.mutateAsync({
        url: `/email-campaigns/lists/${listId}`,
        data: { orgId },
      })
      toast.success("List deleted")
      if (selectedListId === listId) setSelectedListId(null)
    } catch (error: any) {
      toast.error("Failed to delete list", { description: error?.message })
    }
  }

  const addNewContactRow = () => {
    setNewContacts((prev) => [...prev, { email: "", name: "" }])
  }

  const updateNewContact = (index: number, field: keyof NewContactRow, value: string) => {
    setNewContacts((prev) => {
      const next = [...prev]
      next[index] = { ...next[index], [field]: value }
      return next
    })
  }

  const removeNewContactRow = (index: number) => {
    setNewContacts((prev) => prev.filter((_, i) => i !== index))
  }

  const parseBulkText = () => {
    const lines = bulkText.split(/\n/).map((l) => l.trim()).filter(Boolean)
    const parsed: NewContactRow[] = []
    lines.forEach((line) => {
      const parts = line.split(",").map((p) => p.trim())
      if (parts.length >= 2) {
        parsed.push({ name: parts[0], email: parts[parts.length - 1] })
      } else {
        parsed.push({ name: "", email: line })
      }
    })
    if (parsed.length > 0) {
      setNewContacts((prev) => {
        const filtered = prev.filter((r) => r.email.trim() || r.name.trim())
        return [...filtered, ...parsed]
      })
      setBulkText("")
      toast.success(`Added ${parsed.length} contact${parsed.length > 1 ? "s" : ""}`)
    }
  }

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return
    const reader = new FileReader()
    reader.onload = (event) => {
      const text = String(event.target?.result || "")
      const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean)
      const parsed: NewContactRow[] = []
      lines.forEach((line, idx) => {
        if (idx === 0 && (line.toLowerCase().includes("name") || line.toLowerCase().includes("email"))) return
        const parts = line.split(",").map((p) => p.trim())
        if (parts.length >= 2) {
          parsed.push({ name: parts[0], email: parts[parts.length - 1] })
        } else {
          parsed.push({ name: "", email: line })
        }
      })
      if (parsed.length > 0) {
        setNewContacts((prev) => {
          const filtered = prev.filter((r) => r.email.trim() || r.name.trim())
          return [...filtered, ...parsed]
        })
        toast.success(`Added ${parsed.length} contact${parsed.length > 1 ? "s" : ""} from CSV`)
      }
    }
    reader.readAsText(file)
    e.target.value = ""
  }

  const handleAddContacts = async () => {
    if (!selectedListId) return
    const contacts = newContacts
      .filter((r) => r.email.trim())
      .map((r) => ({ email: r.email.trim(), name: r.name.trim() || undefined }))
    if (contacts.length === 0) {
      toast.error("No valid contacts to add")
      return
    }
    try {
      await addContacts.mutateAsync({
        url: `/email-campaigns/lists/${selectedListId}/contacts`,
        data: { orgId, contacts },
      })
      toast.success(`Added ${contacts.length} contact${contacts.length > 1 ? "s" : ""}`)
      setNewContacts([{ email: "", name: "" }])
    } catch (error: any) {
      toast.error("Failed to add contacts", { description: error?.message })
    }
  }

  const handleRemoveContact = async (email: string) => {
    if (!selectedListId) return
    try {
      await removeContacts.mutateAsync({
        url: `/email-campaigns/lists/${selectedListId}/contacts`,
        data: { orgId, emails: [email] },
      })
      toast.success("Contact removed")
    } catch (error: any) {
      toast.error("Failed to remove contact", { description: error?.message })
    }
  }

  return (
    <div className="h-full flex flex-col bg-background">
      <div className="p-4 border-b bg-white dark:bg-zinc-900 flex items-center gap-3">
        <div>
          <h2 className="text-xl font-bold flex items-center gap-2">
            <BookUser className="h-5 w-5" />
            Email Lists
          </h2>
          <p className="text-xs text-muted-foreground">Manage contact lists for your campaigns</p>
        </div>
      </div>

      <div className="flex-1 flex flex-col md:flex-row min-h-0">
        {/* Left panel — lists */}
        <div className="w-full md:w-80 border-r border-border flex flex-col">
          <div className="p-3 border-b space-y-2">
            <div className="relative">
              <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
              <Input
                placeholder="Search lists..."
                className="!pl-9"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
              />
            </div>
            <Button
              variant="outline"
              size="sm"
              className="w-full"
              onClick={() => setIsCreating((prev) => !prev)}
            >
              <Plus className="h-3.5 w-3.5 mr-1" />
              {isCreating ? "Cancel" : "New List"}
            </Button>
          </div>

          {isCreating && (
            <div className="p-3 border-b bg-muted/30">
              <form onSubmit={handleCreateList} className="space-y-2">
                <Input
                  placeholder="List name *"
                  value={newListName}
                  onChange={(e) => setNewListName(e.target.value)}
                  required
                />
                <Input
                  placeholder="Description (optional)"
                  value={newListDescription}
                  onChange={(e) => setNewListDescription(e.target.value)}
                />
                <Button
                  type="submit"
                  size="sm"
                  className="w-full"
                  disabled={createList.isPending || !newListName.trim()}
                >
                  {createList.isPending ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin mr-1" />
                  ) : (
                    <Plus className="h-3.5 w-3.5 mr-1" />
                  )}
                  Create
                </Button>
              </form>
            </div>
          )}

          <ScrollArea className="flex-1">
            <div className="p-2 space-y-1">
              {listsLoading ? (
                <div className="p-4 text-center text-sm text-muted-foreground">Loading...</div>
              ) : filteredLists.length === 0 ? (
                <div className="p-4 text-center text-sm text-muted-foreground">No lists found.</div>
              ) : (
                filteredLists.map((list) => (
                  <button
                    key={list.id}
                    onClick={() => setSelectedListId(list.id)}
                    className={cn(
                      "w-full text-left p-3 rounded-lg border transition-all",
                      selectedListId === list.id
                        ? "border-primary bg-primary/5 ring-1 ring-primary"
                        : "border-border hover:bg-muted/50",
                    )}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex-1 min-w-0">
                        <h4 className="font-semibold text-sm truncate">{list.name}</h4>
                        {list.description && (
                          <p className="text-xs text-muted-foreground truncate">{list.description}</p>
                        )}
                        <div className="flex items-center gap-2 mt-1">
                          <Badge variant="secondary" className="text-[10px] h-4">
                            <Users className="h-2.5 w-2.5 mr-0.5" />
                            {list.contactCount}
                          </Badge>
                          <span className="text-[10px] text-muted-foreground">
                            {format(new Date(list.createdAt), "MMM d, yyyy")}
                          </span>
                        </div>
                      </div>
                      <Button
                        variant="ghost"
                        size="icon"
                        className="shrink-0 h-7 w-7"
                        onClick={(e) => {
                          e.stopPropagation()
                          handleDeleteList(list.id)
                        }}
                        disabled={deleteList.isPending}
                      >
                        <Trash2 className="h-3.5 w-3.5 text-red-500" />
                      </Button>
                    </div>
                  </button>
                ))
              )}
            </div>
          </ScrollArea>
        </div>

        {/* Right panel — list detail */}
        <div className="flex-1 flex flex-col min-h-0">
          {selectedList ? (
            <>
              <div className="p-4 border-b">
                <div className="flex items-center justify-between">
                  <div>
                    <h3 className="font-semibold text-lg">{selectedList.name}</h3>
                    {selectedList.description && (
                      <p className="text-sm text-muted-foreground">{selectedList.description}</p>
                    )}
                  </div>
                  <Badge variant="secondary">
                    <Users className="h-3 w-3 mr-1" />
                    {selectedList.contactCount} contacts
                  </Badge>
                </div>
              </div>

              <ScrollArea className="flex-1">
                <div className="p-4 space-y-6 max-w-2xl mx-auto">
                  {/* Add contacts section */}
                  <Card>
                    <CardHeader>
                      <CardTitle className="text-base flex items-center gap-2">
                        <Plus className="h-4 w-4" />
                        Add Contacts
                      </CardTitle>
                    </CardHeader>
                    <CardContent className="space-y-4">
                      <div className="space-y-2">
                        <Label>Bulk Import</Label>
                        <Textarea
                          placeholder={`Paste contacts here, one per line:\njohn@example.com\nJohn Doe, john@example.com`}
                          value={bulkText}
                          onChange={(e) => setBulkText(e.target.value)}
                          rows={3}
                        />
                        <div className="flex gap-2">
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            onClick={parseBulkText}
                            disabled={!bulkText.trim()}
                          >
                            Add from Text
                          </Button>
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            onClick={() => fileInputRef.current?.click()}
                          >
                            <FileUp className="h-3.5 w-3.5 mr-1" />
                            Upload CSV
                          </Button>
                          <input
                            ref={fileInputRef}
                            type="file"
                            accept=".csv,.txt"
                            className="hidden"
                            onChange={handleFileUpload}
                          />
                        </div>
                      </div>

                      <Separator />

                      <div className="space-y-2">
                        <div className="flex items-center justify-between">
                          <Label>Contacts</Label>
                          <Button type="button" variant="ghost" size="sm" onClick={addNewContactRow}>
                            + Add Row
                          </Button>
                        </div>
                        <div className="space-y-2">
                          {newContacts.map((row, index) => (
                            <div key={index} className="flex gap-2 items-center">
                              <Input
                                placeholder="Name (optional)"
                                value={row.name}
                                onChange={(e) => updateNewContact(index, "name", e.target.value)}
                                className="flex-1"
                              />
                              <Input
                                placeholder="Email *"
                                value={row.email}
                                onChange={(e) => updateNewContact(index, "email", e.target.value)}
                                className="flex-1"
                              />
                              {newContacts.length > 1 && (
                                <Button
                                  type="button"
                                  variant="ghost"
                                  size="icon"
                                  className="shrink-0 h-9 w-9"
                                  onClick={() => removeNewContactRow(index)}
                                >
                                  <X className="h-4 w-4 text-red-500" />
                                </Button>
                              )}
                            </div>
                          ))}
                        </div>
                      </div>

                      <Button
                        onClick={handleAddContacts}
                        disabled={
                          addContacts.isPending ||
                          newContacts.filter((r) => r.email.trim()).length === 0
                        }
                        className="w-full"
                      >
                        {addContacts.isPending ? (
                          <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                        ) : (
                          <Plus className="h-4 w-4 mr-2" />
                        )}
                        Add {newContacts.filter((r) => r.email.trim()).length} Contact
                        {newContacts.filter((r) => r.email.trim()).length !== 1 ? "s" : ""}
                      </Button>
                    </CardContent>
                  </Card>

                  {/* Existing contacts */}
                  <Card>
                    <CardHeader>
                      <CardTitle className="text-base flex items-center gap-2">
                        <Users className="h-4 w-4" />
                        Contacts ({selectedList.contactCount})
                      </CardTitle>
                    </CardHeader>
                    <CardContent>
                      {selectedList.contacts.length === 0 ? (
                        <div className="text-center py-8 text-muted-foreground text-sm">
                          No contacts in this list yet.
                        </div>
                      ) : (
                        <div className="space-y-1">
                          {selectedList.contacts.map((contact, idx) => (
                            <div
                              key={idx}
                              className="flex items-center gap-2 px-2 py-1.5 rounded-md hover:bg-muted/50"
                            >
                              <Mail className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
                              <span className="text-sm flex-1 truncate">
                                {contact.name || contact.email}
                              </span>
                              <span className="text-xs text-muted-foreground shrink-0">
                                {contact.email}
                              </span>
                              <Button
                                variant="ghost"
                                size="icon"
                                className="shrink-0 h-7 w-7"
                                onClick={() => handleRemoveContact(contact.email)}
                                disabled={removeContacts.isPending}
                              >
                                <X className="h-3.5 w-3.5 text-red-500" />
                              </Button>
                            </div>
                          ))}
                        </div>
                      )}
                    </CardContent>
                  </Card>
                </div>
              </ScrollArea>
            </>
          ) : (
            <div className="flex-1 flex items-center justify-center text-muted-foreground">
              <div className="text-center">
                <BookUser className="h-12 w-12 mx-auto mb-3 opacity-20" />
                <p>Select a list to view and manage contacts</p>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
