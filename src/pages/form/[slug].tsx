import withWorkspaceProviders from "@/workspace/withWorkspaceProviders"
import React, { useEffect, useMemo, useState } from "react"
import { useRouter } from "next/router"
import { useQuery } from "@tanstack/react-query"
import { crmGetPublicForm, crmSubmitForm } from "@/crm/crm-api"
import { usePaystackPayment } from "react-paystack"
import axios from "axios"
import { SERVER_URL } from "@/utils/constants"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Loader2, CheckCircle2, ChevronLeft, ExternalLink } from "lucide-react"
import { toast } from "sonner"
import Head from "next/head"
import { LocationProvider, useLocation, BILLING_COUNTRIES } from "@/context/LocationContext"
import { PAYSTACK_PUBLIC_KEY } from "@/lib/appointment-payment"

function PublicContactForm(): JSX.Element {
  const { country: browserCountry, setCountry } = useLocation()
  const router = useRouter()
  const { slug } = router.query

  const { data: form, isLoading, error } = useQuery({
    queryKey: ["public-form", slug, browserCountry],
    queryFn: () => crmGetPublicForm(String(slug), browserCountry),
    enabled: !!slug,
    retry: false,
  })

  const [formData, setFormData] = useState<Record<string, any>>({})
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [submitError, setSubmitError] = useState<string | null>(null)
  const [uploadingFieldId, setUploadingFieldId] = useState<string | null>(null)
  const [submitted, setSubmitted] = useState(false)
  const [showPayment, setShowPayment] = useState(false)
  const [submissionResult, setSubmissionResult] = useState<any>(null)
  const [isFinalizingStripe, setIsFinalizingStripe] = useState(false)
  const [isStartingPayment, setIsStartingPayment] = useState(false)
  const [selectedPaymentOptionId, setSelectedPaymentOptionId] = useState("")

  const linkedOpportunityId = useMemo(() => {
    const raw = router.query.opportunityId || router.query.leadId || router.query.id || ""
    return Array.isArray(raw) ? String(raw[0] || "").trim() : String(raw || "").trim()
  }, [router.query.id, router.query.leadId, router.query.opportunityId])

  const paymentOptions = useMemo(() => {
    const options = Array.isArray(form?.paymentOptions) ? form.paymentOptions : []
    const normalized = options
      .map((option: any, index: number) => ({
        id: String(option?.id || `payment-${index + 1}`),
        amount: Number(option?.amount || 0),
        currency: String(option?.currency || form?.paymentCurrency || "USD").toUpperCase(),
        description: String(option?.description || "").trim(),
      }))
      .filter((option: any) => option.description && option.amount > 0)
    if (normalized.length > 0) return normalized
    if (Number(form?.paymentAmount || 0) <= 0) return []
    return [{
      id: "full-payment",
      amount: Number(form?.paymentAmount || 0),
      currency: String(form?.paymentCurrency || "USD").toUpperCase(),
      description: String(form?.paymentDescription || "Full payment"),
    }]
  }, [form?.paymentAmount, form?.paymentCurrency, form?.paymentDescription, form?.paymentOptions])

  useEffect(() => {
    if (!selectedPaymentOptionId && paymentOptions.length > 0) {
      setSelectedPaymentOptionId(paymentOptions[0].id)
    }
  }, [paymentOptions, selectedPaymentOptionId])

  const selectedPaymentOption = useMemo(() => {
    return paymentOptions.find((option: any) => option.id === selectedPaymentOptionId) || paymentOptions[0] || null
  }, [paymentOptions, selectedPaymentOptionId])

  const paystackConfig: any = {
    reference: new Date().getTime().toString(),
    email: formData.email || "customer@peoplespower.live",
    amount: Math.round(Number(selectedPaymentOption?.amount || 0) * 100),
    publicKey: PAYSTACK_PUBLIC_KEY,
    metadata: {
      purpose: selectedPaymentOption?.description || form?.paymentDescription || "Form Payment",
      paymentOptionId: selectedPaymentOption?.id || "",
      key: form?.orgId,
      name: formData.name || "Form Respondent",
    },
  }

  const initializePayment = usePaystackPayment(paystackConfig)

  const completePostPayment = async (params: {
    orgId: string;
    opportunityId?: string;
    amount: number;
    currency: string;
    reference: string;
    gateway: "paystack" | "stripe";
  }) => {
    void params
    toast.success("Payment successful!")
    setShowPayment(false)
    setSubmitted(true)
    /*
          `✅ Payment of ${params.amount} ${params.currency || 'NGN'} received via ${params.gateway === "stripe" ? "Stripe" : "Paystack"}. Ref: ${params.reference}`
    */
  }

  const handlePaystackSuccess = async (reference: any) => {
    if (!submissionResult) return
    try {
      const verifyRes = await axios.post(`${SERVER_URL}/api/v5/crm-forms/verify-payment`, {
        gateway: "paystack",
        reference: String(reference?.reference || ""),
        slug: String(slug || ""),
        formId: String(form?._id || ""),
        paymentOptionId: String(selectedPaymentOption?.id || ""),
        opportunityId: submissionResult.opportunityId ? String(submissionResult.opportunityId) : undefined,
        payerName: String(formData.name || "Form Respondent"),
        payerEmail: String(formData.email || "customer@peoplespower.live"),
      })
      const payload = verifyRes.data || {}
      await completePostPayment({
        orgId: String(payload.orgId || submissionResult.orgId || ""),
        opportunityId: payload.opportunityId ? String(payload.opportunityId) : undefined,
        amount: Number(payload.paymentAmount || selectedPaymentOption?.amount || 0),
        currency: String(payload.paymentCurrency || selectedPaymentOption?.currency || "NGN"),
        reference: String(payload.reference || reference?.reference || ""),
        gateway: "paystack",
      })
    } catch (e: any) {
      toast.error(String(e?.response?.data?.message || e?.message || "Paystack payment verification failed"))
    }
  }

  useEffect(() => {
    if (!router.isReady || isFinalizingStripe) return
    const paid = router.query.stripe_paid
    const sessionIdRaw = router.query.stripe_session_id
    const sessionId = typeof sessionIdRaw === "string" ? sessionIdRaw : Array.isArray(sessionIdRaw) ? sessionIdRaw[0] : ""
    if (String(paid || "") !== "1" || !sessionId) return

    const finalize = async () => {
      try {
        setIsFinalizingStripe(true)
        const verifyRes = await axios.post(`${SERVER_URL}/api/v5/crm-forms/verify-payment`, { sessionId })
        const payload = verifyRes.data || {}
        await completePostPayment({
          orgId: String(payload.orgId || ""),
          opportunityId: payload.opportunityId ? String(payload.opportunityId) : undefined,
          amount: Number(payload.paymentAmount || 0),
          currency: String(payload.paymentCurrency || "USD"),
          reference: String(payload.reference || sessionId),
          gateway: "stripe",
        })
        router.replace(`/form/${encodeURIComponent(String(slug || payload.slug || ""))}`, undefined, { shallow: true })
      } catch (e: any) {
        toast.error(String(e?.response?.data?.message || e?.message || "Stripe payment verification failed"))
      } finally {
        setIsFinalizingStripe(false)
      }
    }
    finalize()
  }, [isFinalizingStripe, router, slug])

  const handleStartPayment = async () => {
    if (!submissionResult || !selectedPaymentOption) return
    setIsStartingPayment(true)
    try {
      const init = await axios.post(`${SERVER_URL}/api/v5/crm-forms/initiate-payment`, {
        slug: String(slug),
        email: String(formData.email || "customer@peoplespower.live"),
        name: String(formData.name || "Form Respondent"),
        country: browserCountry,
        orgId: submissionResult.orgId,
        opportunityId: submissionResult.opportunityId,
        paymentOptionId: selectedPaymentOption.id,
      })
      const gateway = String(init?.data?.gateway || "paystack").toLowerCase()
      if (init?.data?.checkoutUrl) {
        window.location.href = String(init.data.checkoutUrl)
        return
      }
      initializePayment(handlePaystackSuccess)
    } catch (err: any) {
      toast.error(String(err?.response?.data?.message || err?.message || "Unable to start payment"))
    } finally {
      setIsStartingPayment(false)
    }
  }

  useEffect(() => {
    if (!router.isReady || !router.query.paystack_paid || !router.query.reference) return
    setIsFinalizingStripe(true)
    axios.post(`${SERVER_URL}/api/v5/crm-forms/verify-payment`, { gateway: 'paystack', reference: String(router.query.reference) })
      .then(() => { setSubmitted(true); setShowPayment(false); toast.success('Payment confirmed') })
      .catch((error: any) => toast.error(error?.response?.data?.message || 'Payment verification is pending. Please try again.'))
      .finally(() => setIsFinalizingStripe(false))
  }, [router.isReady, router.query.paystack_paid, router.query.reference])

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (isSubmitting) return
    setSubmitError(null)
    const formElement = e.currentTarget as HTMLFormElement
    const reportError = (message: string, fieldId?: string) => {
      setSubmitError(message)
      if (fieldId) document.getElementById(fieldId)?.focus()
    }
    if (!slug || !form) {
      reportError("This form is not ready. Please reload the page and try again.")
      return
    }
    if (form.requirePayment && (form as any).checkoutUnavailable) {
      reportError("Payment is temporarily unavailable in your currency. Please contact the organization.")
      return
    }
    if (uploadingFieldId) {
      reportError("Please wait for file upload to finish")
      return
    }

    for (const field of form.fields || []) {
      const value = formData[field.id]
      const isAttachment = ["file", "image", "video", "resource"].includes(String(field.type || ""))
      const isMissing = isAttachment
        ? !value?.url
        : value === undefined || value === null || String(value).trim() === ""
      if (field.required && isMissing) {
        reportError(`${field.label} is required`, field.id)
        return
      }
      const control = formElement.elements.namedItem(field.id) as HTMLInputElement | HTMLTextAreaElement | null
      if (!isAttachment && field.type !== "select" && control && !control.validity.valid) {
        reportError(`${field.label}: ${control.validationMessage}`, field.id)
        return
      }
    }

    const consent = formElement.elements.namedItem("consent") as HTMLInputElement | null
    if (form.requireConsent && !consent?.checked) {
      reportError("Please accept the Terms and Conditions and Privacy Policy before submitting.", "consent")
      return
    }

    setIsSubmitting(true)
    try {
      const res = await crmSubmitForm(String(slug), formData, linkedOpportunityId || undefined)
      if (res.success) {
        setSubmissionResult(res)
        
        if (form.requirePayment && paymentOptions.length > 0) {
          setShowPayment(true)
          return
        }

        if (!form.resources?.length && form.redirectUrl) {
            window.location.href = form.redirectUrl
            return
        }
        setSubmitted(true)
      } else {
        reportError(res.message || "Failed to submit form")
      }
    } catch (err: any) {
      reportError(err.message || "An error occurred")
    } finally {
      setIsSubmitting(false)
    }
  }

  const handleInputChange = (id: string, value: any) => {
    setSubmitError(null)
    setFormData((prev) => ({ ...prev, [id]: value }))
  }

  const handleFileChange = async (field: any, file?: File | null) => {
    if (!file || !slug) return
    setUploadingFieldId(field.id)
    try {
      const payload = new FormData()
      payload.append("file", file)
      payload.append("slug", String(slug))
      const res = await axios.post(`${SERVER_URL}/api/v5/crm-forms/upload`, payload, {
        headers: { "Content-Type": "multipart/form-data" },
      })
      const uploaded = res?.data?.data
      if (!uploaded?.url) throw new Error("Upload failed")
      handleInputChange(field.id, {
        url: String(uploaded.url),
        name: String(uploaded.name || file.name),
        type: String(uploaded.type || file.type || ""),
        size: Number(uploaded.size || file.size || 0),
      })
      toast.success(`${field.label} uploaded`)
    } catch (err: any) {
      toast.error(String(err?.response?.data?.message || err?.message || "File upload failed"))
    } finally {
      setUploadingFieldId(null)
    }
  }

  if (isLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50">
        <Loader2 className="w-8 h-8 animate-spin text-primary" />
      </div>
    )
  }

  if (error || !form) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 p-4">
        <Card className="max-w-md w-full">
          <CardHeader className="text-center">
            <CardTitle>Form Not Found</CardTitle>
            <CardDescription>
              This form may have been deactivated or the link is incorrect.
            </CardDescription>
          </CardHeader>
          <CardContent className="flex justify-center">
            <Button variant="outline" onClick={() => router.push("/")}>
              <ChevronLeft className="w-4 h-4 mr-2" />
              Back to Home
            </Button>
          </CardContent>
        </Card>
      </div>
    )
  }

  if (showPayment) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 p-4">
        <Card 
          className="max-w-lg w-full shadow-lg border-t-4 animate-in fade-in zoom-in duration-300"
          style={{ borderTopColor: form.ctaColor || 'hsl(var(--primary))' }}
        >
          <CardHeader className="text-center pt-10">
            <CardTitle className="text-2xl font-bold text-slate-900">Secure Payment</CardTitle>
            <CardDescription className="text-base pt-2 text-slate-600">
                Choose full payment or an installment option to complete your submission.
            </CardDescription>
          </CardHeader>
          <CardContent className="pb-12 pt-6 space-y-6">
            {paymentOptions.length > 1 && (
              <div className="space-y-2">
                <Label>Payment option</Label>
                <Select value={selectedPaymentOptionId} onValueChange={setSelectedPaymentOptionId}>
                  <SelectTrigger>
                    <SelectValue placeholder="Select payment option" />
                  </SelectTrigger>
                  <SelectContent>
                    {paymentOptions.map((option: any) => (
                      <SelectItem key={option.id} value={option.id}>
                        {option.description} — {option.currency} {option.amount.toLocaleString()}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            )}
            <div className="bg-slate-50 p-6 rounded-xl border border-slate-100 space-y-3">
                <div className="flex justify-between text-[10px] text-muted-foreground uppercase tracking-widest font-bold">
                    <span>Summary</span>
                    <span>Total Amount</span>
                </div>
                <div className="flex justify-between items-baseline pt-1">
                    <span className="text-sm font-semibold text-slate-700">
                      {selectedPaymentOption?.description || "Form payment"}
                    </span>
                    <span className="text-3xl font-black text-primary">
                        {selectedPaymentOption?.currency || "NGN"}{" "}
                        {Number(selectedPaymentOption?.amount || 0).toLocaleString()}
                    </span>
                </div>
            </div>

            <div className="space-y-3 pt-4">
                <Button
                  className="w-full h-14 text-lg font-bold shadow-lg hover:scale-[1.02] transition-transform"
                  onClick={handleStartPayment}
                  disabled={isStartingPayment || !selectedPaymentOption}
                >
                    {isStartingPayment ? <Loader2 className="w-5 h-5 animate-spin mr-2" /> : null}
                    Pay Now
                </Button>
            </div>
            <p className="text-[10px] text-center text-muted-foreground pt-4 uppercase tracking-tighter font-bold opacity-50">
                ðŸ”’ Secured by Paystack & People Power Encryption
            </p>
          </CardContent>
        </Card>
      </div>
    )
  }

  if (submitted) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 p-4">
        <Card 
          className="max-w-lg w-full shadow-lg border-t-4 animate-in fade-in zoom-in duration-300"
          style={{ borderTopColor: form.ctaColor || 'hsl(var(--primary))' }}
        >
          <CardContent className="pt-12 pb-12 space-y-4">
            <div className="flex justify-center">
              <div 
                className="rounded-full p-3"
                style={{ backgroundColor: `${form.ctaColor || 'hsl(var(--primary))'}15` }} // 15 is hex alpha for transparency
              >
                <CheckCircle2 className="w-12 h-12" style={{ color: form.ctaColor || 'hsl(var(--primary))' }} />
              </div>
            </div>
            <div className="text-center">
              <h2 className="text-2xl font-bold">Submission Received!</h2>
              <p className="text-muted-foreground whitespace-pre-wrap mt-2">
                {form.successMessage || "Thank you for reaching out. We have received your information."}
              </p>
            </div>

            {form.resources && form.resources.length > 0 && (
                <div className="pt-6 space-y-3">
                    <h3 className="font-semibold text-sm text-slate-800">Available Resources:</h3>
                    <div className="space-y-2">
                        {form.resources.map((res: any, idx: number) => (
                            <a 
                              key={idx} 
                              href={res.url} 
                              target="_blank" 
                              rel="noopener noreferrer"
                              className="flex items-center justify-between p-3 rounded-lg border border-slate-200 hover:border-primary/50 hover:bg-slate-50 transition-colors group"
                            >
                                <span className="font-medium text-sm text-slate-700 group-hover:text-primary">{res.name || "Download Resource"}</span>
                                <ExternalLink className="w-4 h-4 text-slate-400 group-hover:text-primary" />
                            </a>
                        ))}
                    </div>
                </div>
            )}

            <div className="pt-6 flex flex-col gap-3">
               {form.redirectUrl && (
                   <Button className="w-full h-11 text-base font-medium" asChild>
                       <a href={form.redirectUrl}>
                           Continue to Link
                       </a>
                   </Button>
               )}
               <Button variant={form.redirectUrl ? "outline" : "default"} className="w-full" onClick={() => setSubmitted(false)}>
                   Submit Another Response
               </Button>
            </div>
          </CardContent>
        </Card>
      </div>
    )
  }

  return (
    <div className="min-h-screen bg-slate-50 py-12 px-4 animate-in fade-in duration-500">
      <Head>
        <title>{form.title} | People Power</title>
        <meta name="description" content={form.description} />
      </Head>
      
      <div className="max-w-2xl mx-auto space-y-8">
        <div className="text-center space-y-2">
            <h1 className="text-4xl font-extrabold tracking-tight lg:text-5xl text-slate-900">
                {form.title}
            </h1>
            {form.description && (
                <p className="text-xl text-muted-foreground max-w-[600px] mx-auto">
                    {form.description}
                </p>
            )}
        </div>

        <Card className="shadow-xl border-none ring-1 ring-slate-200">
          <CardContent className="p-8">
            <form onSubmit={handleSubmit} noValidate aria-busy={isSubmitting} className="space-y-6">
              {form.requirePayment && <div className="space-y-2"><Label>Billing country</Label><select className="w-full rounded border p-2" value={browserCountry} onChange={(event) => setCountry(event.target.value)}><option value="">International (USD)</option>{BILLING_COUNTRIES.map((country) => <option key={country.code} value={country.code}>{country.name}</option>)}</select>{(form as any).checkoutUnavailable && <p className="text-sm text-amber-700">Payment is temporarily unavailable in your currency. Contact the organization before submitting.</p>}</div>}
              {form.fields.map((field) => (
                <div key={field.id} className="space-y-2">
                  <Label htmlFor={field.id} className="text-sm font-semibold flex gap-1">
                    {field.label}
                    {field.required && <span className="text-destructive">*</span>}
                  </Label>
                  
                  {field.type === "textarea" ? (
                    <Textarea
                      id={field.id}
                      name={field.id}
                      placeholder={field.placeholder}
                      required={field.required}
                      onChange={(e) => handleInputChange(field.id, e.target.value)}
                      className="resize-none min-h-[120px]"
                    />
                  ) : field.type === "select" ? (
                    <Select
                      name={field.id}
                      value={formData[field.id] ?? ""}
                      onValueChange={(val) => handleInputChange(field.id, val)}
                      required={field.required}
                    >
                      <SelectTrigger id={field.id}>
                        <SelectValue placeholder={field.placeholder || "Select an option..."} />
                      </SelectTrigger>
                      <SelectContent>
                        {field.options?.map((opt) => (
                          <SelectItem key={opt} value={opt}>
                            {opt}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  ) : ["file", "image", "video", "resource"].includes(String(field.type || "")) ? (
                    <div className="space-y-2">
                      <Input
                        id={field.id}
                        name={field.id}
                        type="file"
                        required={field.required && !formData[field.id]?.url}
                        accept={
                          field.type === "image"
                            ? "image/*"
                            : field.type === "video"
                              ? "video/*"
                              : field.type === "resource"
                                ? ".pdf,.doc,.docx,.txt,.rtf,.odt"
                                : undefined
                        }
                        onChange={(e) => handleFileChange(field, e.target.files?.[0])}
                        className="h-12"
                      />
                      {uploadingFieldId === field.id && (
                        <p className="text-xs text-muted-foreground flex items-center gap-2">
                          <Loader2 className="w-3 h-3 animate-spin" />
                          Uploading file...
                        </p>
                      )}
                      {formData[field.id]?.url && (
                        <p className="text-xs text-emerald-700">
                          Uploaded: {String(formData[field.id]?.name || "file")}
                        </p>
                      )}
                    </div>
                  ) : (
                    <Input
                      id={field.id}
                      name={field.id}
                      type={field.type}
                      placeholder={field.placeholder}
                      required={field.required}
                      min={field.validation?.min}
                      max={field.validation?.max}
                      step={field.validation?.step}
                      onChange={(e) => handleInputChange(field.id, e.target.value)}
                      className="h-12"
                    />
                  )}
                </div>
              ))}

              {form.requireConsent && (
                <div className="flex items-start space-x-3 pt-2 pb-2">
                  <input
                    type="checkbox"
                    id="consent"
                    name="consent"
                    required
                    onChange={() => setSubmitError(null)}
                    className="mt-1 flex-shrink-0 w-4 h-4 text-primary rounded border-gray-300 focus:ring-primary"
                  />
                  <Label htmlFor="consent" className="text-sm font-normal leading-tight text-muted-foreground">
                    I have read and accept the{" "}
                    {form.termsUrl ? (
                      <a href={form.termsUrl} target="_blank" rel="noopener noreferrer" className="text-primary hover:underline font-medium">Terms and Conditions</a>
                    ) : "Terms and Conditions"}
                    {" "}and{" "}
                    {form.privacyUrl ? (
                      <a href={form.privacyUrl} target="_blank" rel="noopener noreferrer" className="text-primary hover:underline font-medium">Privacy Policy</a>
                    ) : "Privacy Policy"}
                    .
                  </Label>
                </div>
              )}

              {submitError && (
                <p role="alert" className="text-sm font-medium text-destructive">
                  {submitError}
                </p>
              )}

              {form.ctaColor ? (
                <button 
                  type="submit" 
                  className="w-full h-12 text-lg font-bold transition-all hover:opacity-90 rounded-md shadow disabled:opacity-50 disabled:pointer-events-none inline-flex items-center justify-center gap-2" 
                  disabled={isSubmitting}
                  style={{ 
                    backgroundColor: form.ctaColor,
                    color: '#ffffff',
                  }}
                >
                  {isSubmitting ? (
                    <>
                      <Loader2 className="w-5 h-5 mr-2 animate-spin" />
                      Submitting...
                    </>
                  ) : (
                    form.ctaText || "Submit Form"
                  )}
                </button>
              ) : (
                <Button 
                  type="submit" 
                  className="w-full h-12 text-lg font-bold transition-all hover:opacity-90" 
                  disabled={isSubmitting}
                >
                  {isSubmitting ? (
                    <>
                      <Loader2 className="w-5 h-5 mr-2 animate-spin" />
                      Submitting...
                    </>
                  ) : (
                    form.ctaText || "Submit Form"
                  )}
                </Button>
              )}
            </form>
          </CardContent>
        </Card>
        
        <div className="text-center">
            <p className="text-sm text-muted-foreground">
                Powered by <span className="font-bold text-primary">People Power</span>
            </p>
        </div>
      </div>
    </div>
  )
}


function PublicFormPage(): JSX.Element { return <LocationProvider><PublicContactForm /></LocationProvider> }
export default withWorkspaceProviders(PublicFormPage)
