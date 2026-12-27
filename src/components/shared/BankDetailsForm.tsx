"use client"

import React, { useEffect, useState } from "react"
import axios from "axios"
import { print } from "graphql"
import { toast } from "react-toastify"

import { GET_AVAILABLE_BANKS, GET_ORGANIZATION_AVAILABLE_BANKS, VERIFY_BANK_ACCOUNT } from "@/workspace/apollo/queries/wallet"
import { SERVER_URL } from "utils/constants"

export interface BankDetailsValue {
    bankName: string
    accountName: string
    accountNumber: string
    bankCode: string
    isVerified?: boolean
}

interface Bank {
    name: string
    code: string
    slug?: string
}

interface BankDetailsFormProps {
    title: string
    description: string
    country?: string
    orgId?: string
    isOrganization?: boolean
    initialValue: BankDetailsValue
    onSave: (value: BankDetailsValue) => Promise<void>
    saveLabel?: string
    saving?: boolean
}

const emptyBankValue: BankDetailsValue = {
    bankName: "",
    accountName: "",
    accountNumber: "",
    bankCode: "",
    isVerified: false,
}

export default function BankDetailsForm({
    title,
    description,
    country = "",
    orgId = "",
    isOrganization = false,
    initialValue,
    onSave,
    saveLabel = "Save",
    saving = false,
}: BankDetailsFormProps) {
    const [banksLoading, setBanksLoading] = useState(false)
    const [banks, setBanks] = useState<Bank[]>([])
    const [verifying, setVerifying] = useState(false)
    const [bankForm, setBankForm] = useState<BankDetailsValue>(initialValue)

    useEffect(() => {
        setBankForm(initialValue)
    }, [initialValue])

    useEffect(() => {
        const fetchBanks = async () => {
            if (!country?.trim()) {
                setBanks([])
                return
            }
            setBanksLoading(true)
            try {
                const query = isOrganization ? GET_ORGANIZATION_AVAILABLE_BANKS : GET_AVAILABLE_BANKS
                const variables = isOrganization ? { orgId, country } : { country }
                const { data } = await axios.post(SERVER_URL + "/graphql", {
                    query: print(query),
                    variables,
                })
                if (Array.isArray(data?.errors) && data.errors.length > 0) {
                    throw new Error(data.errors[0]?.message || "Failed to fetch banks")
                }
                const result = isOrganization ? data?.data?.getOrganizationAvailableBanks : data?.data?.getAvailableBanks
                setBanks(result || [])
            } catch (error: any) {
                const message =
                    error?.message ||
                    error?.response?.data?.errors?.[0]?.message ||
                    error?.response?.data?.message ||
                    "Failed to fetch banks"
                toast.error(message)
                setBanks([])
            } finally {
                setBanksLoading(false)
            }
        }

        fetchBanks()
    }, [country, isOrganization, orgId])

    useEffect(() => {
        setBankForm((prev) => ({
            ...prev,
            bankName: "",
            bankCode: "",
            accountName: "",
            accountNumber: "",
            isVerified: false,
        }))
    }, [country])

    const handleVerifyBankAccount = async () => {
        if (!bankForm.accountNumber || !bankForm.bankCode) {
            toast.error("Please select a bank and enter account number")
            return
        }

        setVerifying(true)
        try {
            const { data } = await axios.post(SERVER_URL + "/graphql", {
                query: print(VERIFY_BANK_ACCOUNT),
                variables: {
                    account_number: bankForm.accountNumber,
                    code: bankForm.bankCode,
                    // Route resolution to the right provider for the account's country
                    // (Paystack where it operates, else Flutterwave).
                    country: country || undefined,
                },
            })

            const result = data?.data?.verifyBankAccount
            if (result?.account_number && result?.account_name) {
                setBankForm((prev) => ({
                    ...prev,
                    accountName: result.account_name,
                    isVerified: true,
                }))
                toast.success(`Account verified: ${result.account_name}`)
            } else {
                toast.error("Account verification failed")
            }
        } catch (error: any) {
            toast.error(error?.response?.data?.message || "Failed to verify account")
        } finally {
            setVerifying(false)
        }
    }

    const handleSave = async () => {
        if (!bankForm.isVerified) {
            toast.error("Please verify the account first")
            return
        }
        if (!country?.trim()) {
            toast.error("Please select country first")
            return
        }

        await onSave(bankForm)
    }

    const handleReset = () => {
        setBankForm(emptyBankValue)
    }

    const hasSavedBankDetails = Boolean(initialValue.bankName || initialValue.accountNumber || initialValue.accountName)

    return (
        <div className="space-y-6">
            <div>
                <h2 className="text-2xl font-bold text-gray-900 mb-2">{title}</h2>
                <p className="text-gray-600">{description}</p>
            </div>

            <div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div>
                        <label className="block text-sm font-medium text-gray-700 mb-2">Bank Name *</label>
                        <select
                            value={bankForm.bankCode}
                            onChange={(e) => {
                                const selected = banks.find((bank) => bank.code === e.target.value)
                                if (!selected) return
                                setBankForm((prev) => ({
                                    ...prev,
                                    bankCode: selected.code,
                                    bankName: selected.name,
                                    accountName: "",
                                    isVerified: false,
                                }))
                            }}
                            className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                            disabled={banksLoading}
                        >
                            <option value="">Select a bank</option>
                            {banks.map((bank) => (
                                <option key={bank.code} value={bank.code}>
                                    {bank.name}
                                </option>
                            ))}
                        </select>
                        {banksLoading ? <p className="text-xs text-gray-500 mt-1">Loading banks...</p> : null}
                        {!banksLoading && !country?.trim() ? <p className="text-xs text-gray-500 mt-1">Select country first</p> : null}
                    </div>

                    <div>
                        <label className="block text-sm font-medium text-gray-700 mb-2">Account Name *</label>
                        <input
                            type="text"
                            value={bankForm.accountName}
                            disabled
                            placeholder="Account name will appear after verification"
                            className="w-full px-3 py-2 border border-gray-300 rounded-lg bg-gray-100 text-gray-500 cursor-not-allowed"
                        />
                    </div>

                    <div className="md:col-span-2">
                        <label className="block text-sm font-medium text-gray-700 mb-2">Account Number *</label>
                        <input
                            type="text"
                            value={bankForm.accountNumber}
                            onChange={(e) =>
                                setBankForm((prev) => ({
                                    ...prev,
                                    accountNumber: e.target.value,
                                    accountName: "",
                                    isVerified: false,
                                }))
                            }
                            placeholder="Your account number"
                            disabled={!bankForm.bankCode}
                            className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 disabled:bg-gray-100 disabled:text-gray-500 disabled:cursor-not-allowed"
                        />
                    </div>
                </div>

                <div className="flex gap-3 mt-6">
                    <button
                        type="button"
                        onClick={handleVerifyBankAccount}
                        disabled={!bankForm.bankCode || !bankForm.accountNumber || bankForm.isVerified || verifying}
                        className="px-6 py-2.5 bg-blue-600 text-white font-semibold rounded-lg hover:bg-blue-700 disabled:bg-gray-300 disabled:cursor-not-allowed"
                    >
                        {verifying ? "Verifying..." : "Verify Account"}
                    </button>

                    <button
                        type="button"
                        onClick={handleSave}
                        disabled={!bankForm.isVerified || !bankForm.bankCode || !bankForm.accountNumber || !bankForm.accountName || saving}
                        className="px-6 py-2.5 bg-green-600 text-white font-semibold rounded-lg hover:bg-green-700 disabled:bg-gray-300 disabled:cursor-not-allowed"
                    >
                        {saving ? "Saving..." : saveLabel}
                    </button>

                    {hasSavedBankDetails ? (
                        <button
                            type="button"
                            onClick={handleReset}
                            className="px-6 py-2.5 bg-gray-600 text-white font-semibold rounded-lg hover:bg-gray-700"
                        >
                            Clear
                        </button>
                    ) : null}
                </div>
            </div>
        </div>
    )
}
