import { useOrganizationBilling } from '@/hooks/use-organization-billing';
import React, { useState, useEffect } from "react"
import { Plus, Trash2, GripVertical, Copy, ExternalLink, Save, Loader2, ArrowLeft, MoreVertical } from "lucide-react"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Switch } from "@/components/ui/switch"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Textarea } from "@/components/ui/textarea"
import { useCrmForms, useCrmSaveForm, useCrmDeleteForm, useCrmPipelines } from "@/hooks/use-crm"
import { toast } from "sonner"
import type { CrmFormField, CrmForm } from "@/types/crm"
import { Reorder } from "framer-motion"
import { ConfirmDialog } from "@/components/ui/confirm-dialog"
import { cn } from "@/lib/utils"
import { Badge } from "@/components/ui/badge"
import { SmartButton, type SmartButtonStatus } from "@/components/ui/smart-button"
import CloudFilePicker from "@/components/modals/CloudFilePicker"
import { useRecoilValue } from "recoil"
import { UserAtom } from "atoms/UserAtom"

interface CrmFormBuilderProps {
  orgId: string
  orgSlug?: string
}

const FIELD_TYPES = [
  { value: "text", label: "Text" },
  { value: "email", label: "Email" },
  { value: "tel", label: "Phone / Telephone" },
  { value: "date", label: "Date Selection" },
  { value: "select", label: "Dropdown Select" },
  { value: "textarea", label: "Multi-line Text Area" },
  { value: "number", label: "Number (Price, Count, etc.)" },
  { value: "url", label: "Website / URL" },
  { value: "file", label: "File Upload (Any Resource)" },
  { value: "image", label: "Image Upload" },
  { value: "video", label: "Video Upload" },
  { value: "resource", label: "CV / Document Upload" },
]

const MAPPING_OPTIONS = [
  { value: "none", label: "Custom Field (No Mapping)" },
  { value: "name", label: "Full Name" },
  { value: "firstName", label: "First Name" },
  { value: "surname", label: "Surname" },
  { value: "email", label: "Email (Required for Email campaigns)" },
  { value: "phone", label: "Phone (Required for SMS campaigns)" },
  { value: "companyName", label: "Company Name" },
  { value: "message", label: "Note/Message" },
]

const DEFAULT_FORM: Partial<CrmForm> = {
  title: "Untitled Form",
  description: "Please fill out the form below.",
  slug: "",
  fields: [
    { id: "f1", label: "Name", type: "text", required: true, mapping: "name" },
    { id: "f2", label: "Email", type: "email", required: true, mapping: "email" },
  ],
  isActive: true,
  successMessage: "Thank you! We've received your information.",
}

export function CrmFormBuilder({ orgId, orgSlug }: CrmFormBuilderProps): JSX.Element {
  const { currency: billingCurrency, resolved: billingResolved } = useOrganizationBilling(orgId);
  const { data: forms = [], isLoading } = useCrmForms(orgId)
  const saveFormMutation = useCrmSaveForm(orgId)
  const deleteFormMutation = useCrmDeleteForm(orgId)
  const pipelinesQuery = useCrmPipelines(orgId)

  const contactTypes = Array.isArray(pipelinesQuery.data) ? pipelinesQuery.data : []

  const [selectedFormId, setSelectedFormId] = useState<string | null>(null)
  const [formConfig, setFormConfig] = useState<Partial<CrmForm>>(DEFAULT_FORM)
  const [fieldToDelete, setFieldToDelete] = useState<string | null>(null)
  const [formToDelete, setFormToDelete] = useState<string | null>(null)

  const [saveStatus, setSaveStatus] = useState<SmartButtonStatus>("idle")
  const [lastSavedId, setLastSavedId] = useState<string | null>(null)

  const user = useRecoilValue(UserAtom)
  const [cloudPickerOpen, setCloudPickerOpen] = useState<"googleDrive" | "dropbox" | null>(null)
  const initializedFormIdRef = React.useRef<string | null>(null)

  const addResource = () => {
      setFormConfig((prev) => ({
          ...prev,
          resources: [...(prev.resources || []), { name: "", url: "" }]
      }))
  }

  const updateResource = (index: number, updates: any) => {
      setFormConfig((prev) => {
          const newRes = [...(prev.resources || [])]
          newRes[index] = { ...newRes[index], ...updates }
          return { ...prev, resources: newRes }
      })
  }

  const removeResource = (index: number) => {
      setFormConfig((prev) => ({
          ...prev,
          resources: (prev.resources || []).filter((_, i) => i !== index)
      }))
  }

  const paymentOptions = React.useMemo(() => {
    const configured = Array.isArray(formConfig.paymentOptions) ? formConfig.paymentOptions : []
    if (configured.length > 0) return configured
    if (Number(formConfig.paymentAmount || 0) > 0 || formConfig.paymentDescription) {
      return [{
        id: "full-payment",
        amount: Number(formConfig.paymentAmount || 0),
        currency: formConfig.paymentCurrency || billingCurrency,
        description: formConfig.paymentDescription || "Full payment",
      }]
    }
    return []
  }, [formConfig.paymentAmount, formConfig.paymentCurrency, formConfig.paymentDescription, formConfig.paymentOptions])

  const updatePaymentOptions = (options: NonNullable<CrmForm["paymentOptions"]>) => {
    const normalized = options.map((option, index) => ({
      id: option.id || `payment-${Date.now()}-${index}`,
      amount: Number(option.amount || 0),
      currency: (option.currency || billingCurrency).toUpperCase(),
      description: option.description || "",
    }))
    const first = normalized[0]
    setFormConfig((prev) => ({
      ...prev,
      paymentOptions: normalized,
      paymentAmount: first?.amount || 0,
      paymentCurrency: first?.currency || billingCurrency,
      paymentDescription: first?.description || "",
    }))
  }

  const addPaymentOption = () => {
    updatePaymentOptions([
      ...paymentOptions,
      {
        id: `payment-${Date.now()}`,
        amount: 0,
        currency: paymentOptions[0]?.currency || billingCurrency,
        description: paymentOptions.length === 0 ? "Full payment" : `Installment ${paymentOptions.length + 1}`,
      },
    ])
  }

  const updatePaymentOption = (index: number, updates: Partial<NonNullable<CrmForm["paymentOptions"]>[number]>) => {
    updatePaymentOptions(paymentOptions.map((option, i) => (i === index ? { ...option, ...updates } : option)))
  }

  const removePaymentOption = (index: number) => {
    updatePaymentOptions(paymentOptions.filter((_, i) => i !== index))
  }

  useEffect(() => {
    if (!selectedFormId) {
      initializedFormIdRef.current = null
      return
    }

    if (initializedFormIdRef.current === selectedFormId) {
      return // Already initialized
    }

    if (selectedFormId === "new") {
      setFormConfig({
        ...DEFAULT_FORM,
        slug: orgSlug ? `${orgSlug}-contact-${Date.now().toString().slice(-4)}` : `contact-${Date.now().toString().slice(-4)}`
      })
      initializedFormIdRef.current = "new"
    } else {
      const selected = forms.find((f: any) => f._id === selectedFormId || f.id === selectedFormId)
      if (selected) {
        setFormConfig(selected)
        initializedFormIdRef.current = selectedFormId
      }
    }
  }, [selectedFormId, forms, orgSlug])

  const handleAddField = () => {
    const newField: CrmFormField = {
      id: `f-${Date.now()}`,
      label: "New Field",
      type: "text",
      required: false,
      mapping: "message",
    }
    setFormConfig((prev) => ({
      ...prev,
      fields: [...(prev.fields || []), newField],
    }))
  }

  const handleRemoveField = (id: string) => {
    setFieldToDelete(id)
  }

  const confirmRemoveField = () => {
    if (!fieldToDelete) return
    setFormConfig((prev) => ({
      ...prev,
      fields: prev.fields?.filter((f) => f.id !== fieldToDelete),
    }))
    setFieldToDelete(null)
  }

  const handleReorder = (newFields: CrmFormField[]) => {
    setFormConfig((prev) => ({ ...prev, fields: newFields }))
  }

  const handleUpdateField = (id: string, updates: Partial<CrmFormField>) => {
    const nextUpdates = { ...updates }
    if (typeof nextUpdates.type === "string" && ["file", "image", "video", "resource"].includes(nextUpdates.type)) {
      nextUpdates.mapping = "none"
      if (!nextUpdates.placeholder) nextUpdates.placeholder = "Upload a file"
    }
    setFormConfig((prev) => ({
      ...prev,
      fields: prev.fields?.map((f) => (f.id === id ? { ...f, ...nextUpdates } : f)),
    }))
  }

  const handleSave = async () => {
    if (!orgId) return
    if (formConfig.requirePayment && !billingResolved) { toast.error("Organization billing settings are still loading"); return }
    if (formConfig.requirePayment) {
      if (paymentOptions.some((option) => option.currency !== billingCurrency)) { toast.error(`Re-price legacy payment options in ${billingCurrency} before saving; currency codes cannot be changed without reviewing the amount.`); return }
      const validOptions = paymentOptions.filter((option) => String(option.description || "").trim() && Number(option.amount || 0) > 0)
      if (validOptions.length === 0) {
        toast.error("Add at least one valid payment amount and description")
        return
      }
    }
    setSaveStatus("loading")
    try {
      const res = await saveFormMutation.mutateAsync(formConfig)
      setSaveStatus("success")
      setLastSavedId(res?._id || res?.id || null)
      
      // Revert status after delay
      setTimeout(() => {
        setSaveStatus("idle")
        // Apply halo to the dashboard card if we're exiting or already there
        setTimeout(() => setLastSavedId(null), 2000)
      }, 2000)

      const responseData = res as any;
      setSelectedFormId(responseData?._id || responseData?.id || null)
    } catch (err: any) {
      setSaveStatus("error")
      toast.error(err.message || "Failed to save form")
      setTimeout(() => setSaveStatus("idle"), 3000)
    }
  }

  const handleDeleteForm = async () => {
    if (!formToDelete) return
    try {
      await deleteFormMutation.mutateAsync(formToDelete)
      toast.success("Form deleted")
      if (selectedFormId === formToDelete) {
        setSelectedFormId(null)
      }
      setFormToDelete(null)
    } catch (err: any) {
      toast.error(err.message || "Failed to delete form")
    }
  }

  const publicUrl = typeof window !== "undefined" ? `${window.location.origin}/form/${formConfig.slug}` : ""

  const copyUrl = (slug: string) => {
    const url = typeof window !== "undefined" ? `${window.location.origin}/form/${slug}` : ""
    navigator.clipboard.writeText(url)
    toast.success("Link copied to clipboard")
  }

  if (isLoading && !forms.length) {
    return (
      <div className="flex items-center justify-center p-12">
        <Loader2 className="w-8 h-8 animate-spin text-primary" />
      </div>
    )
  }

  // Dashboard / List View
  if (!selectedFormId) {
    return (
      <div className="space-y-6">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-2xl font-bold tracking-tight">CRM Forms</h2>
            <p className="text-muted-foreground">Manage multiple contact forms for your organization.</p>
          </div>
          <Button onClick={() => setSelectedFormId("new")}>
            <Plus className="w-4 h-4 mr-2" />
            Create New Form
          </Button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {forms.map((form: any) => {
            const isJustSaved = lastSavedId === (form._id || form.id)
            return (
            <Card 
              key={form._id || form.id} 
              className={cn(
                "group overflow-hidden transition-all duration-300",
                isJustSaved ? "animate-halo-once border-green-500/50" : "hover:border-primary/50"
              )}
            >
              <CardHeader className="pb-4">
                <div className="flex justify-between items-start">
                  <div className="space-y-1">
                    <CardTitle className="text-lg">{form.title}</CardTitle>
                    <div className="flex items-center gap-2">
                        <Badge variant={form.isActive ? "default" : "secondary"} className="text-[10px] h-4">
                            {form.isActive ? "Active" : "Draft"}
                        </Badge>
                        <span className="text-[10px] text-muted-foreground">/{form.slug}</span>
                    </div>
                  </div>
                  <Button
                    variant="ghost"
                    size="icon"
                    className="h-8 w-8 text-muted-foreground hover:text-destructive"
                    onClick={() => setFormToDelete(form._id || form.id)}
                  >
                    <Trash2 className="w-4 h-4" />
                  </Button>
                </div>
              </CardHeader>
              <CardContent className="pt-0">
                <div className="flex flex-col gap-2">
                    <p className="text-xs text-muted-foreground line-clamp-1">{form.description || "No description"}</p>
                    <div className="flex gap-2 mt-2">
                        <Button variant="outline" size="sm" className="flex-1" onClick={() => setSelectedFormId(form._id || form.id)}>
                            Edit Builder
                        </Button>
                        <Button variant="secondary" size="sm" onClick={() => copyUrl(form.slug)}>
                            <Copy className="h-3 w-3" />
                        </Button>
                        <Button variant="ghost" size="sm" asChild>
                            <a href={`/form/${form.slug}`} target="_blank" rel="noopener noreferrer">
                                <ExternalLink className="h-4 w-4" />
                            </a>
                        </Button>
                    </div>
                </div>
              </CardContent>
            </Card>
          )
        })}

          {forms.length === 0 && (
            <div className="col-span-full border-2 border-dashed rounded-xl p-12 text-center space-y-4 bg-muted/30">
                <div className="mx-auto w-12 h-12 rounded-full bg-muted flex items-center justify-center">
                    <Plus className="w-6 h-6 text-muted-foreground" />
                </div>
                <div>
                   <h3 className="font-semibold">No forms yet</h3>
                   <p className="text-sm text-muted-foreground">Start by creating your first contact form.</p>
                </div>
                <Button onClick={() => setSelectedFormId("new")}>Create Form</Button>
            </div>
          )}
        </div>

        <ConfirmDialog
            isOpen={!!formToDelete}
            onOpenChange={(open) => !open && setFormToDelete(null)}
            onConfirm={handleDeleteForm}
            title="Delete Form?"
            description="Are you sure you want to delete this form? This will deactivate the public link and remove all configuration. Submitted lead data will remain in your CRM."
            variant="destructive"
            confirmText="Delete Form"
        />
      </div>
    )
  }

  // Builder View
  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-4">
          <Button variant="ghost" size="icon" onClick={() => setSelectedFormId(null)}>
            <ArrowLeft className="h-5 w-5" />
          </Button>
          <div>
            <h2 className="text-2xl font-bold tracking-tight">
                {selectedFormId === "new" ? "New Contact Form" : "Edit Form"}
            </h2>
            <p className="text-muted-foreground">
                {selectedFormId === "new" ? "Configure your new lead capture form." : `Refining "${formConfig.title}"`}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-3">
            <Button variant="ghost" onClick={() => setSelectedFormId(null)}>Cancel</Button>
            <SmartButton 
                status={saveStatus} 
                onClick={handleSave}
                successText="Form Saved"
            >
                <Save className="w-4 h-4 mr-2" />
                {selectedFormId === "new" ? "Create Form" : "Save Changes"}
            </SmartButton>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 space-y-6">
          <Card>
            <CardHeader>
              <CardTitle>Form Elements</CardTitle>
              <CardDescription>Drag and drop or add fields to your form.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <Reorder.Group axis="y" values={formConfig.fields || []} onReorder={handleReorder} className="space-y-4">
                {formConfig.fields?.map((field) => (
                  <Reorder.Item
                    key={field.id}
                    value={field}
                    className="flex gap-4 p-4 border rounded-lg bg-card group relative"
                  >
                    <div className="flex flex-col justify-center cursor-move text-muted-foreground">
                    <GripVertical className="w-5 h-5" />
                  </div>
                  <div className="flex-1 grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div className="space-y-2">
                      <Label>Field Label</Label>
                      <Input
                        value={field.label}
                        onChange={(e) => handleUpdateField(field.id, { label: e.target.value })}
                        placeholder="e.g. Your Phone Number"
                      />
                    </div>
                    <div className="space-y-2">
                      <Label>Placeholder</Label>
                      <Input
                        value={field.placeholder || ""}
                        onChange={(e) => handleUpdateField(field.id, { placeholder: e.target.value })}
                        placeholder="e.g. 0812..."
                      />
                    </div>
                    <div className="space-y-2">
                      <Label>Field Type</Label>
                      <Select
                        value={field.type}
                        onValueChange={(val: any) => handleUpdateField(field.id, { type: val })}
                      >
                        <SelectTrigger>
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {FIELD_TYPES.map((t) => (
                            <SelectItem key={t.value} value={t.value}>
                              {t.label}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>

                    {field.type === "number" && (
                      <div className="grid grid-cols-2 gap-3">
                         <div className="space-y-2">
                           <Label className="text-[10px] uppercase">Min Value</Label>
                           <Input 
                              type="number"
                              value={field.validation?.min || ""}
                              onChange={(e) => handleUpdateField(field.id, { 
                                validation: { ...field.validation, min: e.target.value ? Number(e.target.value) : undefined } 
                              })}
                              className="h-8"
                           />
                         </div>
                         <div className="space-y-2">
                           <Label className="text-[10px] uppercase">Max Value</Label>
                           <Input 
                              type="number"
                              value={field.validation?.max || ""}
                              onChange={(e) => handleUpdateField(field.id, { 
                                validation: { ...field.validation, max: e.target.value ? Number(e.target.value) : undefined } 
                              })}
                              className="h-8"
                           />
                         </div>
                      </div>
                    )}
                    <div className="space-y-2">
                      <div className="flex justify-between items-center">
                        <Label>Map to CRM Field</Label>
                        <span className="text-[10px] text-muted-foreground italic">(Recommended)</span>
                      </div>
                      <Select
                        value={field.mapping}
                        onValueChange={(val: any) => handleUpdateField(field.id, { mapping: val })}
                      >
                        <SelectTrigger>
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {MAPPING_OPTIONS.map((m) => (
                            <SelectItem key={m.value} value={m.value}>
                              {m.label}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                      <p className="text-[10px] text-muted-foreground leading-tight mt-1.5 opacity-80">
                        Mapping identity fields (Email/Phone) allows the CRM to use this data for automated SMS/Email actions. Unmapped fields will still appear as dynamic columns in your dashboard.
                      </p>
                    </div>
                    <div className="flex items-center gap-2 pt-8">
                      <Switch
                        checked={field.required}
                        onCheckedChange={(checked) => handleUpdateField(field.id, { required: checked })}
                      />
                      <Label>Required</Label>
                    </div>

                    {field.type === "select" && (
                      <div className="md:col-span-2 space-y-3 pt-4 border-t mt-2 animate-in fade-in slide-in-from-top-2 duration-300">
                        <div className="flex items-center justify-between">
                          <Label className="text-sm font-semibold">Dropdown Options</Label>
                        </div>
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                          {(field.options || []).map((opt, optIdx) => (
                            <div key={optIdx} className="flex gap-2">
                              <Input
                                value={opt}
                                onChange={(e) => {
                                  const newOpts = [...(field.options || [])]
                                  newOpts[optIdx] = e.target.value
                                  handleUpdateField(field.id, { options: newOpts })
                                }}
                                className="h-9"
                                placeholder={`Option ${optIdx + 1}`}
                              />
                              <Button
                                variant="ghost"
                                size="icon"
                                className="h-9 w-9 text-muted-foreground hover:text-destructive"
                                onClick={() => {
                                  const newOpts = (field.options || []).filter((_, i) => i !== optIdx)
                                  handleUpdateField(field.id, { options: newOpts })
                                }}
                              >
                                <Trash2 className="w-4 h-4" />
                              </Button>
                            </div>
                          ))}
                          <Button
                            variant="outline"
                            size="sm"
                            className="h-9 border-dashed"
                            onClick={() => {
                              handleUpdateField(field.id, {
                                options: [...(field.options || []), `Option ${(field.options?.length || 0) + 1}`],
                              })
                            }}
                          >
                            <Plus className="w-4 h-4 mr-2" />
                            Add Option
                          </Button>
                        </div>
                      </div>
                    )}
                  </div>
                  <Button
                    variant="ghost"
                    size="icon"
                    className="absolute top-2 right-2 text-muted-foreground hover:text-destructive hover:bg-destructive/10 transition-colors"
                    onClick={() => handleRemoveField(field.id)}
                    title="Remove field"
                  >
                    <Trash2 className="w-4 h-4" />
                  </Button>
                </Reorder.Item>
                ))}
              </Reorder.Group>
              <Button variant="outline" className="w-full border-dashed" onClick={handleAddField}>
                <Plus className="w-4 h-4 mr-2" />
                Add New Field
              </Button>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Post-Submission</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="space-y-2">
                <Label>Success Message</Label>
                <Textarea
                  value={formConfig.successMessage}
                  onChange={(e) => setFormConfig((prev) => ({ ...prev, successMessage: e.target.value }))}
                  placeholder="What should people see after submitting?"
                />
              </div>

              <div className="space-y-2">
                <Label>Redirect URL (Optional)</Label>
                <Input
                  value={formConfig.redirectUrl || ""}
                  onChange={(e) => setFormConfig((prev) => ({ ...prev, redirectUrl: e.target.value }))}
                  placeholder="https://yourwebsite.com/thank-you"
                />
                <p className="text-[10px] text-muted-foreground">
                  Automatically redirects the user to this link after they submit the form. 
                </p>
              </div>

              <div className="space-y-3 pt-2">
                <div className="flex justify-between items-center">
                    <Label>Downloadable Resources</Label>
                </div>
                <div className="space-y-2">
                  {(formConfig.resources || []).map((res, i) => (
                    <div key={i} className="flex gap-2">
                      <Input
                        value={res.name}
                        onChange={(e) => updateResource(i, { name: e.target.value })}
                        placeholder="File Name (e.g. Brochure PDF)"
                        className="flex-[2]"
                      />
                      <Input
                        value={res.url}
                        onChange={(e) => updateResource(i, { url: e.target.value })}
                        placeholder="Link URL"
                        className="flex-[3]"
                      />
                      <Button variant="ghost" size="icon" onClick={() => removeResource(i)} className="text-muted-foreground hover:text-destructive">
                          <Trash2 className="w-4 h-4" />
                      </Button>
                    </div>
                  ))}
                  <div className="flex flex-wrap gap-2">
                      <Button variant="outline" size="sm" onClick={() => addResource()} className="border-dashed h-8">
                        <Plus className="w-3.5 h-3.5 mr-2" /> Add custom Link
                      </Button>
                      <Button variant="outline" size="sm" onClick={() => setCloudPickerOpen("googleDrive")} className="border-dashed h-8">
                        Upload from Drive
                      </Button>
                      <Button variant="outline" size="sm" onClick={() => setCloudPickerOpen("dropbox")} className="border-dashed h-8">
                         Upload from Dropbox
                      </Button>
                  </div>
                  <p className="text-[10px] text-muted-foreground">
                      Resources will be shown to users immediately after they submit the form.
                  </p>
                </div>
              </div>

            </CardContent>
          </Card>
        </div>

        <div className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle>Settings & Link</CardTitle>
            </CardHeader>
            <CardContent className="space-y-6">
              <div className="flex items-center justify-between">
                <Label>Form Active</Label>
                <Switch
                  checked={formConfig.isActive}
                  onCheckedChange={(checked) => setFormConfig((prev) => ({ ...prev, isActive: checked }))}
                />
              </div>

              <div className="space-y-2">
                <Label>Form Title</Label>
                <Input
                  value={formConfig.title}
                  onChange={(e) => setFormConfig((prev) => ({ ...prev, title: e.target.value }))}
                />
              </div>

              <div className="space-y-2">
                <div className="flex justify-between items-center">
                    <Label>Contact Type (Pipeline)</Label>
                </div>
                <Select
                    value={formConfig.contactTypeId || "none"}
                    onValueChange={(val: any) => setFormConfig((prev) => ({ ...prev, contactTypeId: val === "none" ? undefined : val }))}
                >
                    <SelectTrigger>
                        <SelectValue placeholder="Default (Lead)" />
                    </SelectTrigger>
                    <SelectContent>
                        <SelectItem value="none">Default (Lead)</SelectItem>
                        {contactTypes.map((p: any) => (
                            <SelectItem key={p.id || p._id} value={p.id || p._id}>
                                {p.name}
                            </SelectItem>
                        ))}
                    </SelectContent>
                </Select>
                <p className="text-[10px] text-muted-foreground">
                  Select which contact type / pipeline submitted leads should be added to.
                </p>
              </div>

              <div className="space-y-2">
                <Label>URL Slug</Label>
                <div className="flex gap-2">
                  <Input
                    value={formConfig.slug}
                    onChange={(e) => setFormConfig((prev) => ({ ...prev, slug: e.target.value }))}
                    placeholder="contact-form"
                  />
                </div>
                <p className="text-[10px] text-muted-foreground">
                  The form will be accessible at: /form/{formConfig.slug}
                </p>
              </div>

              {selectedFormId !== "new" && (
                <div className="space-y-2 pt-2">
                    <Button variant="secondary" className="w-full" onClick={() => copyUrl(formConfig.slug!)}>
                      <Copy className="w-4 h-4 mr-2" />
                      Copy Public Link
                    </Button>
                    <Button variant="ghost" className="w-full" asChild>
                      <a href={publicUrl} target="_blank" rel="noopener noreferrer">
                        <ExternalLink className="w-4 h-4 mr-2" />
                        Preview Form
                      </a>
                    </Button>
                </div>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Legal & Consent</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="space-y-2">
                <Label>Terms & Conditions URL</Label>
                <Input
                  value={formConfig.termsUrl || ""}
                  onChange={(e) => {
                    const val = e.target.value;
                    setFormConfig((prev) => ({ 
                        ...prev, 
                        termsUrl: val,
                        // Auto-disable consent if both are empty
                        requireConsent: (!val && !prev.privacyUrl) ? false : prev.requireConsent 
                    }))
                  }}
                  placeholder="https://..."
                />
              </div>
              <div className="space-y-2">
                <Label>Privacy Policy URL</Label>
                <Input
                  value={formConfig.privacyUrl || ""}
                  onChange={(e) => {
                    const val = e.target.value;
                    setFormConfig((prev) => ({ 
                        ...prev, 
                        privacyUrl: val,
                        requireConsent: (!val && !prev.termsUrl) ? false : prev.requireConsent 
                    }))
                  }}
                  placeholder="https://..."
                />
              </div>

              <div className="flex items-center justify-between pt-2">
                <div className="space-y-0.5">
                    <Label className={(!formConfig.termsUrl && !formConfig.privacyUrl) ? "text-muted-foreground" : ""}>
                        Require Consent
                    </Label>
                    <p className="text-[10px] text-muted-foreground">
                        Forces users to agree to your terms before submitting.
                    </p>
                </div>
                <Switch
                  disabled={!formConfig.termsUrl && !formConfig.privacyUrl}
                  checked={!!formConfig.requireConsent}
                  onCheckedChange={(checked) => setFormConfig((prev) => ({ ...prev, requireConsent: checked }))}
                />
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Online Payments (Paystack)</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="flex items-center justify-between">
                <div className="space-y-0.5">
                    <Label>Enable Payment</Label>
                    <p className="text-[10px] text-muted-foreground">
                        Collect payments after form submission.
                    </p>
                </div>
                <Switch
                  checked={!!formConfig.requirePayment}
                  onCheckedChange={(checked) => {
                    setFormConfig((prev) => ({ ...prev, requirePayment: checked }))
                    if (checked && paymentOptions.length === 0) {
                      updatePaymentOptions([
                        { id: "full-payment", amount: 0, currency: billingCurrency, description: "Full payment" },
                      ])
                    }
                  }}
                />
              </div>

              {formConfig.requirePayment && (
                <div className="space-y-4 pt-2 animate-in fade-in slide-in-from-top-1 duration-200">
                  <div className="space-y-3">
                    <div className="flex items-center justify-between">
                      <Label>Payment Options</Label>
                      <Button type="button" variant="outline" size="sm" onClick={addPaymentOption} className="h-8">
                        <Plus className="w-3.5 h-3.5 mr-2" />
                        Add Amount
                      </Button>
                    </div>
                    {paymentOptions.map((option, index) => (
                      <div key={option.id || index} className="rounded-lg border p-3 space-y-2">
                        <div className="flex items-center justify-between">
                          <span className="text-xs font-semibold text-muted-foreground">
                            {index === 0 ? "Primary / Full Payment" : `Payment Option ${index + 1}`}
                          </span>
                          {paymentOptions.length > 1 && (
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon"
                              className="h-7 w-7 text-muted-foreground hover:text-destructive"
                              onClick={() => removePaymentOption(index)}
                            >
                              <Trash2 className="w-4 h-4" />
                            </Button>
                          )}
                        </div>
                        <Input
                          value={option.description || ""}
                          onChange={(e) => updatePaymentOption(index, { description: e.target.value })}
                          placeholder={index === 0 ? "Full payment" : "First installment, Deposit, Balance, etc."}
                        />
                        <div className="grid grid-cols-[1fr_90px] gap-2">
                          <Input
                            type="number"
                            min={0}
                            value={option.amount || ""}
                            onChange={(e) => updatePaymentOption(index, { amount: Number(e.target.value) })}
                            placeholder="5000"
                          />
                          <Input
                            value={option.currency || billingCurrency}
                            readOnly
                            onChange={(e) => updatePaymentOption(index, { currency: e.target.value.toUpperCase() })}
                            placeholder={billingCurrency}
                          />
                        </div>
                      </div>
                    ))}
                    {paymentOptions.length === 0 && (
                      <Button type="button" variant="outline" className="w-full border-dashed" onClick={addPaymentOption}>
                        <Plus className="w-4 h-4 mr-2" />
                        Add first payment amount
                      </Button>
                    )}
                  </div>
                  <p className="text-[10px] text-muted-foreground italic">
                    Add full-payment and installment amounts. Clients choose one payment option after submitting their details.
                  </p>
                </div>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Design & Branding</CardTitle>
              <CardDescription>Customize the look and feel of your form.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="space-y-2">
                <Label>Submit Button Text (CTA)</Label>
                <Input
                  value={formConfig.ctaText ?? ""}
                  onChange={(e) => setFormConfig((prev) => ({ ...prev, ctaText: e.target.value }))}
                  placeholder="e.g. Get Started, Join Now, Send Message"
                />
              </div>

              <div className="space-y-2">
                <Label>Button Color</Label>
                <div className="flex gap-3">
                    <Input
                        type="color"
                        value={formConfig.ctaColor || "#000000"}
                        onChange={(e) => setFormConfig((prev) => ({ ...prev, ctaColor: e.target.value }))}
                        className="w-12 h-10 p-1 cursor-pointer"
                    />
                    <Input
                        value={formConfig.ctaColor || "#000000"}
                        onChange={(e) => setFormConfig((prev) => ({ ...prev, ctaColor: e.target.value }))}
                        placeholder="#000000"
                        className="flex-1"
                    />
                </div>
                <p className="text-[10px] text-muted-foreground">
                    This color will be applied to the primary action button on your form.
                </p>
              </div>
            </CardContent>
          </Card>

          {selectedFormId !== "new" && (
            <Card className="border-destructive/20 bg-destructive/5">
                 <CardHeader className="pb-3">
                    <CardTitle className="text-sm">Danger Zone</CardTitle>
                </CardHeader>
                <CardContent>
                    <Button variant="destructive" size="sm" className="w-full" onClick={() => setFormToDelete(selectedFormId)}>
                        Delete This Form
                    </Button>
                </CardContent>
            </Card>
          )}
        </div>
      </div>
      
      <ConfirmDialog
        isOpen={!!fieldToDelete}
        onOpenChange={(open) => !open && setFieldToDelete(null)}
        onConfirm={confirmRemoveField}
        title="Delete Form Field?"
        description={
          fieldToDelete
            ? `Are you sure you want to remove the "${formConfig.fields?.find((f) => f.id === fieldToDelete)?.label || "selected"}" field? This will remove all data associated with this field.`
            : ""
        }
        variant="destructive"
        confirmText="Delete Field"
      />

      <ConfirmDialog
            isOpen={!!formToDelete}
            onOpenChange={(open) => !open && setFormToDelete(null)}
            onConfirm={handleDeleteForm}
            title="Delete Form?"
            description="Are you sure you want to delete this form? This will deactivate the public link and remove all configuration."
            variant="destructive"
            confirmText="Delete Form"
        />

        {cloudPickerOpen && (
            <CloudFilePicker
                open={!!cloudPickerOpen}
                onClose={() => setCloudPickerOpen(null)}
                provider={cloudPickerOpen}
                connectionId="dummy"
                userId={user?.id || ""}
                orgId={orgId}
                mediaType="all"
                onSelect={(file) => {
                    setFormConfig((prev) => ({
                        ...prev,
                        resources: [...(prev.resources || []), { name: file.name || "cloud-file", url: file.url }]
                    }))
                }}
            />
        )}
    </div>
  )
}
