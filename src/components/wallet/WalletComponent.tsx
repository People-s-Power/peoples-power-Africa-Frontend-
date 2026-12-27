import { GET_ORGANIZATION_BANK_DETAILS, GET_TRANSACTIONS, GET_WALLET, WiTHDRAW, FUND_WALLET, GET_WITHDRAWALS } from "@/workspace/apollo/queries/wallet"
import axios from "axios"
import React, { useEffect, useRef, useState } from "react"
import { SERVER_URL } from "utils/constants"
import { print } from "graphql"
import { usePaystackPayment } from "react-paystack"
import { PaystackProps } from "react-paystack/dist/types"
import { UserAtom } from "atoms/UserAtom"
import { useRecoilValue } from "recoil"
import { Modal } from "rsuite"
import { Eye, EyeOff, WalletIcon, Globe, Lock } from "lucide-react"

import { ToastContainer, toast } from "react-toastify"
import "react-toastify/dist/ReactToastify.css"
import Link from "next/link"
import { PAYSTACK_PUBLIC_KEY } from "@/lib/appointment-payment"
import { getCurrencySymbol, isPaystackFundingCurrency, normalizeCurrencyCode, formatWalletAmount } from "@/lib/currency"
import { useWalletAvailability, summarizeSupportedCountries } from "@/hooks/use-wallet-availability"

interface WalletComponentProps {
    userId: string;
    isOrg?: boolean;
}

const WalletComponent = ({ userId, isOrg = false }: WalletComponentProps) => {
    const [balance, setBalance] = useState(0)
    const [walletCurrency, setWalletCurrency] = useState('USD')
    const [accounts, setAccounts] = useState<Array<{ provider: string; currency: string; balance: number; withdrawable: boolean }>>([])
    const [selectedProvider, setSelectedProvider] = useState('')
    const [withdrawals, setWithdrawals] = useState<any[]>([])
    const [reconciliationRequired, setReconciliationRequired] = useState(false)
    const [bankVerified, setBankVerified] = useState(false)
    const [toggle, setToggle] = useState(false)
    const [transactions, setTransactions] = useState([])
    const [filter, setFilter] = useState("All")
    const user = useRecoilValue(UserAtom)
    const [amount, setAmount] = useState<any>()
    const [open, setOpen] = useState(false)
    const [withdraw, setWithdraw] = useState(false)
    const [loading, setLoading] = useState(false)
    const [payoutStatus, setPayoutStatus] = useState<any>(null)
    const [preview, setPreview] = useState<any>(null)
    const [previewLoading, setPreviewLoading] = useState(false)
    const previewRequest = useRef(0)
    const currentPreviewKey = useRef('')
    currentPreviewKey.current = JSON.stringify([userId, selectedProvider, amount])
    const currentOwner = useRef(userId)
    currentOwner.current = userId
    // Stable reference shared by the Paystack charge and the FUND_WALLET credit,
    // so the client callback and the Paystack webhook dedupe to a single credit
    // (the backend enforces this via a unique reference index).
    const [fundReference, setFundReference] = useState("")
    const [orgBankAccount, setOrgBankAccount] = useState({
        bankName: "",
        accountName: "",
        accountNumber: "",
        bankCode: "",
        country: "",
    })

    // Region gate — the single source of truth for whether this account may use
    // the wallet, and on what terms (currency, payout rail). Mirrors the backend
    // so we never render a money-moving control the server would reject.
    const {
        availability,
        supportedCountries,
        payoutProvider,
        isAvailable,
        isEnforced,
        message: availabilityMessage,
        resolved: availabilityResolved,
        isLoading: availabilityLoading,
    } = useWalletAvailability({ ownerId: userId })

    const displayCurrency = normalizeCurrencyCode(walletCurrency)
    const currencySymbol = getCurrencySymbol(displayCurrency)
    const canFundOnline = availability?.country === 'ng' && isPaystackFundingCurrency(displayCurrency) && !!PAYSTACK_PUBLIC_KEY && !reconciliationRequired

    // Actions (fund / withdraw / bank details) are allowed when the region is
    // supported, or when enforcement is off (soft rollout). Until we have a
    // definitive answer we keep actions closed. Blocked state only shows once we
    // know the region is genuinely unsupported and enforcement is on.
    const actionsEnabled = availabilityResolved && (isAvailable || !isEnforced)
    const showBlockedNotice = availabilityResolved && !isAvailable && isEnforced

    const getWallet = async () => {
        try {
            const { data } = await axios.post(SERVER_URL + "/graphql", {
                query: print(GET_WALLET),
                variables: { id: userId },
            })
            if (data.errors) throw new Error(data.errors[0].message)
            const wallet = data.data.wallet
            setBalance(wallet.balance)
            setWalletCurrency(wallet.currency || (availability?.country === 'ng' ? 'NGN' : 'USD'))
            setAccounts(wallet.accounts || [])
            setReconciliationRequired(!!wallet.reconciliationRequired)
            setSelectedProvider((current) => wallet.accounts?.some((account: any) => account.provider === current && account.withdrawable) ? current : wallet.accounts?.find((account: any) => account.withdrawable)?.provider || '')
        } catch (e) {
            console.log(e)
        }
    }

    const getTransactions = async () => {
        try {
            const { data } = await axios.post(SERVER_URL + "/graphql", {
                query: print(GET_TRANSACTIONS),
                variables: { userId: userId, page: 1, limit: 50 },
            })
            setTransactions(data.data.walletTx.tx)
        } catch (e) {
            console.log(e)
        }
    }

    const getWithdrawals = async () => {
        try {
            const { data } = await axios.post(SERVER_URL + '/graphql', { query: print(GET_WITHDRAWALS), variables: { userId, page: 1, limit: 50 } })
            if (data.errors) throw new Error(data.errors[0].message)
            setWithdrawals(data.data.getWithdrawals.withdrawals || [])
        } catch (error: any) { toast.error(error.message || 'Unable to load withdrawal history') }
    }

    const getOrganizationBankDetails = async () => {
        if (!isOrg || !userId) return
        try {
            const { data } = await axios.post(SERVER_URL + "/graphql", {
                query: print(GET_ORGANIZATION_BANK_DETAILS),
                variables: { orgId: userId },
            })
            const org = data?.data?.getOrganizationBankDetails
            setBankVerified(!!org?.bankDetailsVerified)
            setOrgBankAccount({
                bankName: org?.bankName || "",
                accountName: org?.accountName || "",
                accountNumber: org?.accountNumber || "",
                bankCode: org?.bankCode || "",
                country: org?.country || "",
            })
        } catch (e) {
            console.log(e)
        }
    }

    const paystack_config: PaystackProps = {
        reference: fundReference || new Date().getTime().toString(),
        email: user?.email,
        amount: Math.round(Number(amount || 0) * 100),
        currency: displayCurrency as PaystackProps["currency"],
        publicKey: PAYSTACK_PUBLIC_KEY,
        metadata: {
            purpose: "Fund wallet",
            key: userId,
            name: user?.name,
            custom_fields: [],
        },
    }

    const initializePayment = usePaystackPayment(paystack_config)

    const openFundModal = () => {
        // Fresh idempotency key per funding attempt.
        setFundReference(`fund-${String(userId).slice(-8)}-${Date.now()}`)
        setAmount("")
        setOpen(true)
    }

    const onSuccess = async () => {
        try {
            const { data } = await axios.post(SERVER_URL + "/graphql", {
                query: print(FUND_WALLET),
                variables: {
                    userId: userId,
                    amount: parseFloat(amount),
                    provider: "paystack",
                    reference: fundReference,
                    country: availability?.country || undefined,
                },
            })
            if (data.errors) {
                toast.error(data.errors[0].message)
            } else {
                toast.success("Wallet funded successfully!")
                setAmount("")
                setOpen(false)
                getWallet()
                getTransactions()
            }
        } catch (e) {
            console.log(e)
            toast.error("Failed to fund wallet")
        }
    }

    const onClose = () => {
        console.log("")
    }

    const withdrawFunds = async () => {
        const selectedAccount = accounts.find((account) => account.provider === selectedProvider)
        if (!selectedAccount?.withdrawable || !Number.isFinite(Number(amount)) || Number(amount) <= 0 || Number(amount) > selectedAccount.balance) { toast.warn('Enter a valid amount within the selected withdrawable balance'); return }
        if (!preview || new Date(preview.expiresAt).getTime() <= Date.now()) { setPreview(null); toast.warn('Preview expired. Refresh it before confirming.'); return }
        if (preview.ownerId !== userId || preview.amount !== Number(amount) || preview.currency !== selectedAccount.currency) { setPreview(null); toast.warn('Your selection changed. Get a new preview.'); return }
        setLoading(true)
        try {
            // The payout rail and country are resolved by the backend region
            // policy; we pass the canonical country and the region's payout
            // provider (a hint) rather than guessing the rail on the client.
            const withdrawalCountry =
                availability?.country ||
                (isOrg ? orgBankAccount.country : user?.country) ||
                ""
            const { data } = await axios.post(SERVER_URL + "/graphql", {
                query: print(WiTHDRAW),
                variables: {
                    userId: isOrg ? null : userId,
                    orgId: isOrg ? userId : null,
                    amount: parseFloat(amount),
                    country: withdrawalCountry || undefined,
                    provider: selectedProvider,
                    quoteToken: preview.token,
                },
            })
            if (data.errors) {
                toast.warn(data.errors[0].message)
                setPreview(null)
            } else {
                toast.success("Withdrawal request submitted successfully")
                setAmount('')
                setPreview(null)
                void getWallet()
                void getTransactions()
                void getWithdrawals()
                setWithdraw(false)
            }
            setLoading(false)
        } catch (error: any) {
            toast.error(error?.response?.data?.message || 'Unable to submit withdrawal. Please try again.')
            setLoading(false)
        }
    }

    useEffect(() => {
        if (userId) {
            getTransactions()
            getWallet()
            getOrganizationBankDetails()
            getWithdrawals()
            void loadPayoutStatus()
            const interval = window.setInterval(() => { void getWallet(); void getWithdrawals(); void getTransactions(); void loadPayoutStatus() }, 30000)
            return () => window.clearInterval(interval)
        }
    }, [isOrg, userId])

    useEffect(() => { previewRequest.current += 1; setPreview(null); setPreviewLoading(false) }, [amount, selectedProvider, userId])

    const loadPayoutStatus = async () => {
        const ownerId = userId
        try {
            const { data } = await axios.get(`${SERVER_URL}/api/v5/wallet/${encodeURIComponent(userId)}/payout-status`)
            if (currentOwner.current === ownerId) setPayoutStatus(data)
        } catch (error: any) {
            if (currentOwner.current === ownerId) setPayoutStatus({ ready: false, message: error?.response?.data?.message || 'Unable to check payout setup. Please refresh.' })
        }
    }

    const connectPayoutBank = async () => {
        setLoading(true)
        try {
            const { data } = await axios.post(`${SERVER_URL}/api/v5/wallet/${encodeURIComponent(userId)}/payout-onboarding`)
            if (!data?.url) throw new Error('Payout onboarding link is unavailable')
            window.location.assign(data.url)
        } catch (error: any) {
            toast.error(error?.response?.data?.message || error.message || 'Unable to connect payout bank')
        } finally { setLoading(false) }
    }

    const selectPayoutBank = async (payoutMethodId: string) => {
        const ownerId = userId
        setLoading(true)
        previewRequest.current += 1
        setPreview(null)
        try {
            const { data } = await axios.post(`${SERVER_URL}/api/v5/wallet/${encodeURIComponent(ownerId)}/payout-bank`, { payoutMethodId })
            if (currentOwner.current === ownerId) { setPayoutStatus(data); void getWallet() }
        } catch (error: any) { toast.error(error?.response?.data?.message || 'Unable to select payout bank') }
        finally { setLoading(false) }
    }

    const previewWithdrawal = async () => {
        const requestId = ++previewRequest.current
        const requestKey = currentPreviewKey.current
        setPreviewLoading(true)
        setPreview(null)
        try {
            const { data } = await axios.post(`${SERVER_URL}/api/v5/wallet/${encodeURIComponent(userId)}/withdrawal-preview`, { amount: Number(amount), provider: selectedProvider })
            if (requestId === previewRequest.current && requestKey === currentPreviewKey.current) setPreview({ ...data, ownerId: userId })
        } catch (error: any) { if (requestId === previewRequest.current && requestKey === currentPreviewKey.current) toast.error(error?.response?.data?.message || 'Unable to preview withdrawal') }
        finally { if (requestId === previewRequest.current) setPreviewLoading(false) }
    }

    const bankAccount = isOrg ? orgBankAccount : {
        bankName: user?.bankName || "",
        accountName: user?.accountName || "",
        accountNumber: user?.accountNumber || "",
        bankCode: "",
    }

    const hasBankDetails = Boolean(bankAccount.bankName && bankAccount.accountName && bankAccount.accountNumber)
    const bankSettingsHref = isOrg ? `/mycamp?page=${userId}&tab=settings` : "/mycamp/profile"

    const payoutBankReady = payoutStatus?.onboardingRequired ? !!payoutStatus.ready : hasBankDetails && (isOrg ? bankVerified : !!user?.bankDetailsVerified)
    const canWithdraw = actionsEnabled && !reconciliationRequired && payoutBankReady && accounts.some((account) => account.withdrawable && account.balance > 0)
    const sourceCurrency = accounts.find((account) => account.provider === selectedProvider)?.currency || displayCurrency

    return (
        <div className="w-full">
            {/* Header */}
            <div className="mb-10">
                <h1 className="text-4xl font-bold text-dark mb-2">{isOrg ? "Organization Wallet" : "My Wallet"}</h1>
                <p className="text-muted">Manage your funds and transactions</p>
            </div>

            <div className="lg:flex gap-8 mt-8">
                {/* Left Section - Balance & Account */}
                <div className="lg:w-[60%] space-y-6">
                    {payoutStatus && <div className="rounded-lg border bg-white p-4 text-sm"><p>{payoutStatus.message}</p>{payoutStatus.bankLast4 && <p>Verified bank ending in {payoutStatus.bankLast4}</p>}{payoutStatus.onboardingRequired && <button type="button" disabled={loading} className="mt-3 rounded bg-[#18C73E] px-4 py-2 text-black disabled:opacity-50" onClick={() => void connectPayoutBank()}>{payoutStatus.ready ? 'Manage payout bank' : 'Connect and verify payout bank'}</button>}<button type="button" className="ml-3 underline" onClick={() => { void loadPayoutStatus(); void getWallet() }}>Refresh payout status</button></div>}
                    {payoutStatus?.provider === 'stripe_global' && payoutStatus.banks?.length > 1 && <div className="rounded border bg-white p-4 text-sm"><p className="mb-2">Choose your payout bank:</p>{payoutStatus.banks.map((bank: any) => <button key={bank.id} type="button" disabled={loading} className="mr-2 mb-2 rounded border px-3 py-2 disabled:opacity-50" onClick={() => void selectPayoutBank(bank.id)}>{bank.name || 'Bank'} ending in {bank.last4}</button>)}</div>}
                    {reconciliationRequired && <div className="rounded-lg border border-amber-300 bg-amber-50 p-4 text-sm">Your legacy balance needs currency reconciliation. Contact support; funds are preserved and money movement is paused.</div>}
                    <div className="grid gap-3 sm:grid-cols-2">
                        {accounts.filter((account) => account.balance > 0).map((account) => <div key={account.provider} className="rounded-lg border bg-white p-4"><p className="text-sm capitalize">{account.provider} earnings</p><p className="text-xl font-semibold">{toggle ? '****' : account.currency === 'UNVERIFIED' ? `${account.balance.toLocaleString()} (currency unverified)` : formatWalletAmount(account.balance, account.currency)}</p><p className="text-xs text-muted">{account.withdrawable ? 'Available for bank withdrawal' : 'Held separately; complete bank setup or contact support if payouts are unavailable'}</p></div>)}
                    </div>
                    {/* Balance Card */}
                    <div className="bg-white border border-[#18C73E]/30 p-8 rounded-lg shadow-sm">
                        <div className="flex items-start justify-between mb-8">
                            <div className="flex items-center gap-4 flex-1">
                                <div className="p-3 bg-[#18C73E]/10 rounded-lg">
                                    <WalletIcon size={24} className="text-[#18C73E]" />
                                </div>
                                <div>
                                    <p className="text-muted text-sm font-medium uppercase tracking-wide">Wallet balance</p>
                                    <div className="flex items-center gap-3 mt-2">
                                        <p className="font-bold text-3xl text-dark">{currencySymbol}{toggle ? "•••••" : balance?.toLocaleString?.()}</p>
                                        <button
                                            onClick={() => setToggle(!toggle)}
                                            className="p-2 rounded hover:bg-gray-100 transition"
                                            title="Toggle balance visibility"
                                        >
                                            {toggle ? <EyeOff size={20} className="text-muted" /> : <Eye size={20} className="text-dark" />}
                                        </button>
                                    </div>
                                </div>
                            </div>
                        </div>

                        {/* Region gate: block money-moving actions in unsupported regions,
                            but keep the balance above visible so funds are never hidden. */}
                        {showBlockedNotice ? (
                            <div className="rounded-lg border border-[#18C73E]/40 bg-[#18C73E]/5 p-5">
                                <div className="flex items-start gap-3">
                                    <div className="p-2 bg-[#18C73E]/10 rounded-lg mt-0.5">
                                        <Lock size={18} className="text-[#18C73E]" />
                                    </div>
                                    <div className="flex-1">
                                        <p className="font-semibold text-dark mb-1">Wallet not available in your region</p>
                                        <p className="text-sm text-muted mb-3">
                                            {availabilityMessage ||
                                                "Bank withdrawals are available only in approved payout countries."}
                                        </p>
                                        {supportedCountries.length > 0 && (
                                            <div className="flex items-start gap-2 text-xs text-muted">
                                                <Globe size={14} className="mt-0.5 shrink-0 text-[#18C73E]" />
                                                <span>
                                                    <span className="font-medium text-dark">Supported countries: </span>
                                                    {summarizeSupportedCountries(supportedCountries)}
                                                </span>
                                            </div>
                                        )}
                                        <Link href={bankSettingsHref}>
                                            <a className="inline-block mt-4 text-sm font-semibold text-[#18C73E] hover:opacity-80">
                                                Update your country →
                                            </a>
                                        </Link>
                                    </div>
                                </div>
                            </div>
                        ) : (
                            /* Action Buttons */
                            <div className="grid grid-cols-2 gap-4">
                                <button
                                    onClick={openFundModal}
                                    disabled={!actionsEnabled}
                                    className="py-3 px-6 rounded-lg bg-[#18C73E] text-black font-semibold hover:bg-[#18C73E]/90 transition duration-200 shadow-md disabled:opacity-50 disabled:cursor-not-allowed"
                                >
                                    {availabilityLoading ? "Checking…" : "Fund Wallet"}
                                </button>
                                <button
                                    onClick={() => setWithdraw(true)}
                                    disabled={!canWithdraw || withdrawals.some((item) => ["Pending", "Processing"].includes(item.status))}
                                    className="py-3 px-6 rounded-lg bg-white text-dark font-semibold hover:bg-gray-50 border-2 border-[#18C73E] transition duration-200 disabled:opacity-50 disabled:cursor-not-allowed disabled:hover:bg-white"
                                >
                                    Withdraw
                                </button>
                            </div>
                        )}
                    </div>

                    <div className="rounded-lg border bg-white p-5">
                        <h2 className="mb-3 font-semibold">Withdrawal history</h2>
                        {withdrawals.length === 0 ? <p className="text-sm text-muted">No withdrawals yet.</p> : withdrawals.map((item, index) => <div key={item.providerReference || index} className="border-b py-3 text-sm"><div className="flex justify-between"><span>{formatWalletAmount(item.amount, item.currency)}</span><span>{item.reversed ? 'Failed - funds restored' : item.status === 'success' ? 'Completed' : item.status === 'Sent' ? 'Sent - bank arrival pending' : item.status}</span></div><p className="text-xs text-muted">{item.providerReference || 'Queued'}{item.failureReason ? ` - ${item.failureReason}` : ''}</p>{item.payoutAmount !== undefined && item.payoutAmount !== null && <p className="mt-1 text-xs text-muted">Bank payout: {formatWalletAmount(item.payoutAmount, item.payoutCurrency || item.currency)}{item.feeAmount > 0 ? ` | ${item.payoutProvider === 'stripe_global' || item.payoutCurrency === 'NGN' ? 'Platform-paid provider fee' : 'Provider conversion fee'}: ${formatWalletAmount(item.feeAmount, item.feeCurrency || item.payoutCurrency)}` : ''}{item.payoutRoundingAmount > 0 ? ` | Remainder in Stripe balance: ${formatWalletAmount(item.payoutRoundingAmount, item.payoutCurrency)}` : ''}</p>}</div>)}
                    </div>
                    {/* Info Cards */}
                    <div className="grid grid-cols-2 gap-4">
                        <div className="bg-white border-l-4 border-[#18C73E] p-4 rounded-lg shadow-sm">
                            <p className="text-[#18C73E] text-xs font-bold uppercase tracking-wider mb-2">Funding</p>
                            <p className="text-dark text-sm">Only verified payments are credited</p>
                        </div>
                        <div className="bg-white border-l-4 border-[#18C73E] p-4 rounded-lg shadow-sm">
                            <p className="text-[#18C73E] text-xs font-bold uppercase tracking-wider mb-2">Withdrawal</p>
                            <p className="text-dark text-sm">Track payout status and any restored funds</p>
                        </div>
                    </div>

                    {/* Bank Account Section — hidden in unsupported regions (bank
                        details are region-gated on the backend too). */}
                    {!showBlockedNotice && !payoutStatus?.onboardingRequired && (
                        <Link href={bankSettingsHref} className="block">
                            {hasBankDetails ? (
                                <div className="bg-white border-l-4 border-[#18C73E] p-6 rounded-lg hover:shadow-md transition duration-200 cursor-pointer group shadow-sm">
                                    <p className="text-[#18C73E] uppercase text-xs font-bold tracking-wider mb-3">Connected Bank</p>
                                    <div className="space-y-2 mb-4">
                                        <p className="text-dark font-semibold text-lg">{bankAccount.accountName}</p>
                                        <p className="text-muted font-mono text-sm">{bankAccount.accountNumber}</p>
                                        <p className="text-[#18C73E] font-medium text-sm">{bankAccount.bankName}</p>
                                    </div>
                                    <p className="text-[#18C73E] text-xs font-semibold group-hover:opacity-80">CLICK TO CHANGE</p>
                                </div>
                            ) : (
                                <button className="w-full py-4 rounded-lg border-2 border-[#18C73E] text-[#18C73E] font-semibold hover:bg-[#18C73E] hover:text-black transition duration-200">
                                    {isOrg ? "+ Add Organization Bank Account" : "+ Add Bank Account"}
                                </button>
                            )}
                        </Link>
                    )}
                </div>

                {/* Right Section - Transactions */}
                <div className="lg:w-[35%] mt-8 lg:mt-0">
                    <div className="bg-white rounded-lg overflow-hidden shadow-sm border border-gray-200">
                        {/* Header */}
                        <div className="bg-white border-b border-gray-200 p-6">
                            <h2 className="text-xl font-bold text-dark">Transactions</h2>
                            <p className="text-muted text-xs mt-1">Your activity history</p>
                        </div>

                        {/* Filter Tabs */}
                        <div className="flex gap-2 p-4 border-b border-gray-100 bg-gray-50">
                            {["All", "Credits", "Debits"].map((filterName) => (
                                <button
                                    key={filterName}
                                    onClick={() => setFilter(filterName)}
                                    className={`px-4 py-2 rounded font-medium text-sm transition duration-200 ${filter === filterName
                                        ? "bg-[#18C73E] text-black shadow-md"
                                        : "text-dark hover:bg-gray-100"
                                        }`}
                                >
                                    {filterName}
                                </button>
                            ))}
                        </div>

                        {/* Transaction List */}
                        <div className="h-[500px] overflow-y-auto">
                            {transactions.length >= 1 ? (
                                transactions.map((transaction: any, index: number) =>
                                    filter === "All" ||
                                        (filter === "Credits" && transaction.isInflow) ||
                                        (filter === "Debits" && !transaction.isInflow) ? (
                                        <div
                                            key={index}
                                            className="flex justify-between items-center p-4 border-b border-gray-100 hover:bg-gray-50 transition duration-200"
                                        >
                                            <div className="flex items-center gap-3 flex-1">
                                                <div
                                                    className={`w-10 h-10 rounded-full flex items-center justify-center text-lg font-bold ${transaction.isInflow
                                                        ? "bg-[#8FBE30]/10 text-[#8FBE30]"
                                                        : "bg-[#D80808]/10 text-[#D80808]"
                                                        }`}
                                                >
                                                    {transaction.isInflow ? "+" : "−"}
                                                </div>
                                                <div>
                                                    <p className="text-dark font-medium text-sm">{transaction.paymentMethod}</p>
                                                    <p className={`text-xs ${transaction.status === "successful" ? "text-[#8FBE30]" : "text-muted"}`}>
                                                        {transaction.status}
                                                    </p>
                                                </div>
                                            </div>
                                            <p
                                                className={`font-bold text-sm whitespace-nowrap ml-4 ${transaction.isInflow ? "text-[#8FBE30]" : "text-[#D80808]"
                                                    }`}
                                            >
                                                {transaction.isInflow ? "+" : "−"} {transaction.currency} {transaction.amount?.toLocaleString?.()}
                                            </p>
                                        </div>
                                    ) : null
                                )
                            ) : (
                                <div className="flex flex-col items-center justify-center h-full p-6 text-center">
                                    <p className="text-muted font-medium">No transactions</p>
                                    <p className="text-gray-400 text-xs mt-1">Your transactions will appear here</p>
                                </div>
                            )}
                        </div>
                    </div>
                </div>
            </div>
                {/* Fund Wallet Modal */}
                <Modal open={open} onClose={() => setOpen(false)} size="sm">
                    <Modal.Header>
                        <div className="border-b border-gray-200 p-4 w-full">
                            <Modal.Title className="text-lg font-bold text-dark">Fund Your Wallet</Modal.Title>
                        </div>
                    </Modal.Header>
                    <Modal.Body>
                        <div className="space-y-4 py-4">
                            {!canFundOnline && (
                                <div className="rounded-lg border border-[#18C73E]/40 bg-[#18C73E]/5 p-3 text-sm text-muted">
                                    Online funding in <span className="font-semibold text-dark">{displayCurrency}</span> isn’t
                                    available yet. You can still receive and withdraw funds.
                                </div>
                            )}
                            <div>
                                <label className="block text-sm font-semibold text-dark mb-2">Amount ({displayCurrency})</label>
                                <div className="relative">
                                    <span className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-600 font-semibold">{currencySymbol}</span>
                                    <input
                                        onChange={(e) => setAmount(e.target.value)}
                                        value={amount}
                                        type="number"
                                        placeholder="0.00"
                                        className="w-full pl-8 pr-4 py-3 rounded-lg border border-gray-300 focus:border-[#18C73E] focus:outline-none font-medium text-dark"
                                    />
                                </div>
                            </div>
                            <button
                                disabled={amount <= 0 || !amount || !canFundOnline || !actionsEnabled}
                                className="w-full bg-[#18C73E] text-black py-3 px-6 rounded-lg font-semibold hover:bg-[#18C73E]/90 transition duration-200 disabled:opacity-50 disabled:cursor-not-allowed"
                                onClick={() => initializePayment(onSuccess, onClose)}
                            >
                                Proceed to Payment
                            </button>
                        </div>
                    </Modal.Body>
                </Modal>

                {/* Withdraw Modal */}
                <Modal open={withdraw} onClose={() => setWithdraw(false)} size="sm">
                    <Modal.Header>
                        <div className="border-b border-gray-200 p-4 w-full">
                            <Modal.Title className="text-lg font-bold text-dark">Withdraw Funds</Modal.Title>
                        </div>
                    </Modal.Header>
                    <Modal.Body>
                        <div className="space-y-4 py-4">
                            <label className="block text-sm">Earnings account<select className="mt-2 w-full rounded border p-2" value={selectedProvider} onChange={(event) => setSelectedProvider(event.target.value)}>{accounts.filter((account) => account.withdrawable).map((account) => <option key={account.provider} value={account.provider}>{account.provider} - {formatWalletAmount(account.balance, account.currency)}</option>)}</select></label>
                            <div>
                                <label className="block text-sm font-semibold text-dark mb-2">Amount to withdraw ({sourceCurrency})</label>
                                <div className="relative">
                                    <span className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-600 font-semibold">{getCurrencySymbol(sourceCurrency)}</span>
                                    <input
                                        onChange={(e) => setAmount(e.target.value)}
                                        value={amount}
                                        type="number"
                                        placeholder="0.00"
                                        className="w-full pl-8 pr-4 py-3 rounded-lg border border-gray-300 focus:border-[#18C73E] focus:outline-none font-medium text-dark"
                                    />
                                </div>
                            </div>
                            <button type="button" disabled={previewLoading || loading || Number(amount) <= 0 || Number(amount) > (accounts.find((account) => account.provider === selectedProvider)?.balance || 0) || !canWithdraw} className="w-full rounded border px-4 py-3 disabled:opacity-50" onClick={() => void previewWithdrawal()}>{previewLoading ? 'Checking rate and payout...' : 'Preview withdrawal'}</button>
                            {preview && <div className="rounded border bg-gray-50 p-4 text-sm"><p>You withdraw: {formatWalletAmount(preview.amount, preview.currency)}</p>{preview.bankLast4 && <p>Bank ending in {preview.bankLast4}</p>}<p>Bank receives: {preview.payoutAmount !== undefined ? formatWalletAmount(preview.payoutAmount, preview.payoutCurrency) : `${preview.payoutCurrency} amount confirmed by Stripe at execution`}</p>{preview.feeAmount > 0 && <p>Platform-paid provider fee: {formatWalletAmount(preview.feeAmount, preview.feeCurrency || preview.currency)}</p>}<p className="mt-2">{preview.message}</p><p className="mt-2 text-xs">Preview expires at {new Date(preview.expiresAt).toLocaleTimeString()}. No funds move until you confirm.</p></div>}
                            <button
                                disabled={loading || !preview || Number(amount) <= 0 || !amount || Number(amount) > (accounts.find((account) => account.provider === selectedProvider)?.balance || 0) || !canWithdraw}
                                className="w-full bg-[#18C73E] text-black py-3 px-6 rounded-lg font-semibold hover:bg-[#18C73E]/90 transition duration-200 disabled:opacity-50 disabled:cursor-not-allowed"
                                onClick={() => withdrawFunds()}
                            >
                                {loading ? "Processing..." : "Confirm Withdrawal"}
                            </button>
                        </div>
                    </Modal.Body>
                </Modal>

            <ToastContainer position="bottom-right" />
        </div>
    )
}

export default WalletComponent
