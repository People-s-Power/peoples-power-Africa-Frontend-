import { useCompatQuery } from "@/apollo/use-compat-query"
/* eslint-disable react/no-unescaped-entities */
import React, { useState, useEffect } from "react"
import axios from "axios"
import { useRouter } from "next/router"
import { IOrg, IUser } from "types/Applicant.types"
import { ADD_OPERATOR, GET_ORGANIZATION, DELETE_OPERATOR, EDIT_OPERATOR, GET_ORGANIZATIONS } from "@/workspace/apollo/queries/orgQuery"
import { CREATE_REVIEW } from "apollo/queries/reviews"
import { apollo } from "apollo"
import { useQuery } from "@apollo/client"
import { print } from "graphql"
import { SERVER_URL } from "utils/constants"
import { toast } from "react-toastify"
import "react-toastify/dist/ReactToastify.css"
import { useRecoilValue } from "recoil"
import { UserAtom } from "atoms/UserAtom"
import Link from "next/link"
import Reviews from "components/modals/NewReview"
import AccessSelectionModal from "components/modals/AccessSelectionModal"
import { checkAccess } from "@/utils/checkAccess"
import { Avatar, AvatarImage, AvatarFallback } from "@/components/ui/avatar"
import { Badge } from "@/components/ui/badge"
import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuItem,
    DropdownMenuSeparator,
    DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import {
    Dialog,
    DialogContent,
    DialogHeader,
    DialogTitle,
    DialogDescription,
    DialogFooter,
} from "@/components/ui/dialog"
import {
    MoreVertical,
    Pencil,
    Shield,
    Trash2,
    Star,
    UserPlus,
    Search,
    Users,
} from "lucide-react"

export interface Operator {
    userId: string
    role: string
}

const Manageadmin = ({ adminUserAccess }: { adminUserAccess: any }) => {
    const author = useRecoilValue(UserAtom)
    const [admins, setAdmins] = useState<any[]>([])
    const { query } = useRouter()
    const [role, setRole] = useState("")
    const [loading, setLoading] = useState(false)
    const [open, setOpen] = useState(false)
    const [userId, setUserId] = useState<any>("")
    const [review, setReview] = useState(false)
    const [orgs, setOrgs] = useState<IOrg[]>([])
    const [showAccessModal, setShowAccessModal] = useState(false)
    const [selectedUser, setSelectedUser] = useState<any>(null)
    const [accessLoading, setAccessLoading] = useState(false)
    const [ratingLoading, setRatingLoading] = useState<string | null>(null)
    const [searchQuery, setSearchQuery] = useState("")
    const [deleteConfirmOpen, setDeleteConfirmOpen] = useState(false)
    const [memberToDelete, setMemberToDelete] = useState<any>(null)
    const [deleteLoading, setDeleteLoading] = useState(false)
    const [deleteReason, setDeleteReason] = useState("")
    const [deleteCustomReason, setDeleteCustomReason] = useState("")

    const DELETE_REASONS = [
        "No longer part of the organization",
        "Performance issues",
        "Role no longer required",
        "Violation of organization policy",
        "Mutual agreement",
        "Something else",
    ]

    const ratingDescriptions: Record<number, string> = {
        1: "Bad",
        2: "Good",
        3: "Very Good",
        4: "Excellent",
        5: "Outstanding",
    }

    const submitStarRating = async (adminId: string, star: number) => {
        if (ratingLoading) return
        try {
            setRatingLoading(adminId)
            await axios.post(SERVER_URL + "/graphql", {
                query: print(CREATE_REVIEW),
                variables: {
                    body: ratingDescriptions[star],
                    rating: star,
                    userId: adminId,
                    author: query?.page,
                },
            })
            toast.success(`Rated ${star} star${star > 1 ? "s" : ""} — ${ratingDescriptions[star]}`)
            setAdmins((prev) =>
                prev.map((a) =>
                    (a._id || a.id) === adminId ? { ...a, rating: star } : a
                )
            )
        } catch (error) {
            console.error(error)
            toast.error("Failed to submit rating")
        } finally {
            setRatingLoading(null)
        }
    }

    const getAdmins = async (orgId: string) => {
        try {
            const res = await axios(`/organization/${orgId}/operators`)
            setAdmins(res.data as any)
        } catch (error) {
            console.log(error)
        }
    }

    useCompatQuery(GET_ORGANIZATIONS, {
        variables: { ID: String(author?.id ?? "") },
        client: apollo,
        onCompleted: (data) => {
            setOrgs(data.getUserOrganizations)
        },
        onError: (err) => {},
    })

    const updateAdmin = async () => {
        try {
            setLoading(true)
            await axios.post(SERVER_URL + "/graphql", {
                query: print(EDIT_OPERATOR),
                variables: {
                    CreateOperator: {
                        userId: userId,
                        role: role,
                        orgId: query.page,
                    },
                },
            })
            setLoading(false)
            toast.success("Team member role updated")
            setOpen(false)
            await getAdmins(String(query.page || ""))
        } catch (error) {
            toast.warn("Oops, an error occurred")
        } finally {
            setLoading(false)
        }
    }

    const removeAdmin = async (memberId: string) => {
        const finalReason = deleteReason === "Something else" ? deleteCustomReason.trim() : deleteReason
        try {
            setDeleteLoading(true)
            await axios.post(SERVER_URL + "/graphql", {
                query: print(DELETE_OPERATOR),
                variables: {
                    DeleteOperator: {
                        operatorId: memberId,
                        orgId: query.page,
                        ...(finalReason ? { reason: finalReason } : {}),
                    },
                },
            })
            getAdmins(query.page as string)
            toast.success("Team member removed successfully")
            setAdmins((prev) => prev.filter((u) => (u.id || u._id) !== memberId))
        } catch (error) {
            toast.warn("Oops, an error occurred")
        } finally {
            setDeleteLoading(false)
            setDeleteConfirmOpen(false)
            setMemberToDelete(null)
            setDeleteReason("")
            setDeleteCustomReason("")
        }
    }

    const handleDeleteClick = (member: any) => {
        setMemberToDelete(member)
        setDeleteReason("")
        setDeleteCustomReason("")
        setDeleteConfirmOpen(true)
    }

    const handleConfirmDelete = () => {
        if (memberToDelete) {
            removeAdmin(memberToDelete.id || memberToDelete._id)
        }
    }

    const handleEditAccessSubmit = async (selectedAccess: string[]) => {
        if (!selectedUser) return
        const selectedId = String(selectedUser._id || selectedUser.id || "")
        if (selectedId && ownerUserId && selectedId === ownerUserId) {
            toast.warn("Owner access cannot be edited.")
            setShowAccessModal(false)
            setSelectedUser(null)
            return
        }

        try {
            setAccessLoading(true)
            const response = await axios.put(`${SERVER_URL}/api/v5/organization/operators/access`, {
                operatorId: selectedId,
                orgId: query.page,
                access: selectedAccess,
            })

            if (response.data) {
                toast.success("Access permissions updated successfully!")
                setShowAccessModal(false)
                setSelectedUser(null)
                getAdmins(query.page as string)
            }
        } catch (error) {
            console.error("Error updating access:", error)
            toast.error("Failed to update access permissions")
        } finally {
            setAccessLoading(false)
        }
    }

    useEffect(() => {
        const orgId =
            typeof query.page === "string"
                ? query.page
                : Array.isArray(query.page)
                    ? query.page[0]
                    : (author?.id as string)
        if (orgId) getAdmins(orgId)
    }, [query])

    const activeOrgId =
        typeof query.page === "string"
            ? query.page
            : Array.isArray(query.page)
                ? query.page[0]
                : ""
    const currentOrg = orgs.find((org) => String(org._id || org.id) === String(activeOrgId))
    const ownerUserId = currentOrg?.author ? String(currentOrg.author) : ""

    const filteredAdmins = admins.filter((admin) => {
        if (!searchQuery) return true
        const fullName = `${admin?.firstName || ""} ${admin?.lastName || ""}`.toLowerCase()
        const role = (admin?.orgRole || "").toLowerCase()
        return fullName.includes(searchQuery.toLowerCase()) || role.includes(searchQuery.toLowerCase())
    })

    const getInitials = (firstName?: string, lastName?: string) => {
        const f = firstName?.charAt(0)?.toUpperCase() || ""
        const l = lastName?.charAt(0)?.toUpperCase() || ""
        return f + l || "?"
    }

    const getStatusVariant = (status?: string): "default" | "secondary" | "destructive" | "outline" => {
        switch (status?.toLowerCase()) {
            case "accepted":
                return "default"
            case "pending":
                return "destructive"
            default:
                return "secondary"
        }
    }

    return (
        <>
            <div className="w-full">
                {/* Header Actions */}
                {/* People Power's Tailwind "sm" is max-width:700px, so phone rules are the defaults and md: is desktop. */}
                <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 md:gap-4 mb-6">
                    <div className="flex items-center gap-3 w-full md:w-auto min-w-0">
                        <div className="relative flex-1 min-w-0 md:flex-none md:w-72">
                            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-[#62756a]" />
                            <input
                                type="text"
                                placeholder="Search team members..."
                                value={searchQuery}
                                onChange={(e) => setSearchQuery(e.target.value)}
                                className="w-full pl-9 pr-4 py-2.5 text-sm rounded-xl border border-[#d8e3db] bg-white placeholder:text-[#9ba8a0] focus:outline-none focus:ring-2 focus:ring-[#00401C]/20 focus:border-[#00401C] transition-all"
                            />
                        </div>
                        <span className="text-sm text-[#62756a] whitespace-nowrap">
                            {filteredAdmins.length} member{filteredAdmins.length !== 1 ? "s" : ""}
                        </span>
                    </div>
                    <Link href={`/org/addprofessional?page=${query.page}`}>
                        <button className="inline-flex w-full md:w-auto justify-center items-center gap-2 bg-[#00401C] text-white rounded-xl px-5 py-2.5 text-sm font-medium hover:bg-[#095a41] transition-colors shadow-sm">
                            <UserPlus className="h-4 w-4 text-white" />
                            Hire a Professional
                        </button>
                    </Link>
                </div>

                {/* Team Members Grid */}
                {filteredAdmins.length > 0 ? (
                    <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
                        {filteredAdmins.map((member) => {
                            const adminId = String(member._id || member.id || "")
                            const isOwnerRow = Boolean(ownerUserId && adminId === ownerUserId)
                            const isCurrentUserRow = Boolean(author?.id && adminId === String(author.id))
                            const canEditThisAccess = !isOwnerRow && !isCurrentUserRow

                            return (
                                <div
                                    key={adminId}
                                    className="group relative bg-white border border-[#e4ebe6] rounded-2xl p-3 hover:shadow-md hover:border-[#c8d6cc] transition-all duration-200"
                                >
                                    {/* Top Row: Avatar + Info + Actions */}
                                    <div className="flex items-start gap-4">
                                        <Avatar className="h-12 w-12 ring-2 ring-[#e4ebe6] ring-offset-2">
                                            <AvatarImage src={member.image} alt={`${member.firstName} ${member.lastName}`} />
                                            <AvatarFallback className="bg-[#e6f4ea] text-[#00401C] text-sm font-semibold">
                                                {getInitials(member.firstName, member.lastName)}
                                            </AvatarFallback>
                                        </Avatar>

                                        <div className="flex-1 min-w-0">
                                            <div className="flex items-center gap-2">
                                                <h3 className="text-sm font-semibold text-[#00401C] truncate">
                                                    {member?.firstName} {member?.lastName}
                                                </h3>
                                                {isOwnerRow && (
                                                    <Badge variant="outline" className="text-[10px] px-1.5 py-0 border-amber-300 text-amber-700 bg-amber-50">
                                                        Owner
                                                    </Badge>
                                                )}
                                            </div>
                                            <p className="text-xs text-[#62756a] mt-0.5 capitalize">
                                                {member?.orgRole || "Member"}
                                            </p>
                                            <Badge
                                                variant={getStatusVariant(member?.status)}
                                                className="mt-2 text-[10px] capitalize"
                                            >
                                                {member?.status || "Unknown"}
                                            </Badge>
                                        </div>

                                        {/* Actions Dropdown */}
                                        <DropdownMenu>
                                            <DropdownMenuTrigger asChild>
                                                <button className="p-1.5 rounded-lg hover:bg-[#f0f5f1]">
                                                    <MoreVertical className="h-4 w-4 text-[#62756a]" />
                                                </button>
                                            </DropdownMenuTrigger>
                                            <DropdownMenuContent align="end" className="w-48">
                                                {checkAccess(adminUserAccess, "Edit Team Member Role") && (
                                                    <DropdownMenuItem
                                                        onClick={() => {
                                                            setOpen(true)
                                                            setRole(member.role)
                                                            setUserId(member._id || member.id)
                                                        }}
                                                    >
                                                        <Pencil className="h-4 w-4" />
                                                        Edit Role
                                                    </DropdownMenuItem>
                                                )}
                                                {canEditThisAccess && (
                                                    <DropdownMenuItem
                                                        onClick={() => {
                                                            setSelectedUser(member)
                                                            setShowAccessModal(true)
                                                        }}
                                                    >
                                                        <Shield className="h-4 w-4" />
                                                        Edit Access
                                                    </DropdownMenuItem>
                                                )}
                                                {checkAccess(adminUserAccess, "Remove Team Member") && canEditThisAccess && (
                                                    <>
                                                        <DropdownMenuSeparator />
                                                        <DropdownMenuItem
                                                            onClick={() => handleDeleteClick(member)}
                                                            className="text-red-600 focus:text-red-700 focus:bg-red-50"
                                                        >
                                                            <Trash2 className="h-4 w-4" />
                                                            Remove Member
                                                        </DropdownMenuItem>
                                                    </>
                                                )}
                                            </DropdownMenuContent>
                                        </DropdownMenu>
                                    </div>

                                    {/* Rating Section */}
                                    <div className="mt-4 pt-4 border-t border-[#f0f5f1]">
                                        <div className="flex items-center justify-between">
                                            <span className="text-xs text-[#62756a] font-medium">Performance</span>
                                            <div
                                                className={`flex items-center gap-0.5 ${ratingLoading === adminId ? "opacity-50 pointer-events-none" : ""}`}
                                            >
                                                {[1, 2, 3, 4, 5].map((star) => (
                                                    <button
                                                        key={star}
                                                        onClick={() => submitStarRating(adminId, star)}
                                                        className="p-0.5 rounded transition-transform hover:scale-110"
                                                        title={ratingDescriptions[star]}
                                                        aria-label={`Rate ${star} star${star > 1 ? "s" : ""}: ${ratingDescriptions[star]}`}
                                                    >
                                                        <Star
                                                            className={`h-4 w-4 transition-colors ${
                                                                member.rating >= star
                                                                    ? "fill-amber-400 text-amber-400"
                                                                    : "fill-transparent text-[#d1d9d4] hover:text-amber-300"
                                                            }`}
                                                        />
                                                    </button>
                                                ))}
                                            </div>
                                        </div>
                                        {member.rating > 0 && (
                                            <p className="text-[10px] text-[#9ba8a0] mt-1 text-right">
                                                {ratingDescriptions[member.rating]}
                                            </p>
                                        )}
                                    </div>
                                </div>
                            )
                        })}
                    </div>
                ) : (
                    <div className="flex flex-col items-center justify-center py-20 text-center">
                        <div className="w-16 h-16 rounded-full bg-[#f0f5f1] flex items-center justify-center mb-4">
                            <Users className="h-7 w-7 text-[#9ba8a0]" />
                        </div>
                        <h3 className="text-lg font-semibold text-[#00401C] mb-1">
                            {searchQuery ? "No members found" : "No team members yet"}
                        </h3>
                        <p className="text-sm text-[#62756a] max-w-sm">
                            {searchQuery
                                ? "Try adjusting your search query."
                                : "Add team members to collaborate and manage your organization together."}
                        </p>
                        {!searchQuery && (
                            <Link href={`/org/addprofessional?page=${query.page}`}>
                                <button className="mt-6 inline-flex items-center gap-2 bg-[#00401C] text-white rounded-xl px-5 py-2.5 text-sm font-medium hover:bg-[#095a41] transition-colors">
                                    <UserPlus className="h-4 w-4" />
                                    Hire a Professional
                                </button>
                            </Link>
                        )}
                    </div>
                )}
            </div>

            {/* Edit Role Dialog */}
            <Dialog open={open} onOpenChange={setOpen}>
                <DialogContent className="sm:max-w-md">
                    <DialogHeader>
                        <DialogTitle>Update Team Member Role</DialogTitle>
                        <DialogDescription>
                            Choose the appropriate role for this team member.
                        </DialogDescription>
                    </DialogHeader>
                    <div className="space-y-3 py-4">
                        <label
                            className={`flex items-center gap-3 p-3 rounded-xl border cursor-pointer transition-all ${
                                role === "admin"
                                    ? "border-[#00401C] bg-[#f0f7f2] ring-1 ring-[#00401C]/10"
                                    : "border-[#e4ebe6] hover:border-[#c8d6cc] hover:bg-[#fafcfa]"
                            }`}
                        >
                            <input
                                type="radio"
                                name="role"
                                value="admin"
                                checked={role === "admin"}
                                onChange={() => setRole("admin")}
                                className="h-4 w-4 accent-[#00401C]"
                            />
                            <div>
                                <p className="text-sm font-semibold text-[#00401C]">Admin</p>
                                <p className="text-xs text-[#62756a] mt-0.5">
                                    Full access to create, edit, and manage content and settings.
                                </p>
                            </div>
                        </label>
                        <label
                            className={`flex items-center gap-3 p-3 rounded-xl border cursor-pointer transition-all ${
                                role === "editor"
                                    ? "border-[#00401C] bg-[#f0f7f2] ring-1 ring-[#00401C]/10"
                                    : "border-[#e4ebe6] hover:border-[#c8d6cc] hover:bg-[#fafcfa]"
                            }`}
                        >
                            <input
                                type="radio"
                                name="role"
                                value="editor"
                                checked={role === "editor"}
                                onChange={() => setRole("editor")}
                                className="h-4 w-4 accent-[#00401C]"
                            />
                            <div>
                                <p className="text-sm font-semibold text-[#00401C]">Editor</p>
                                <p className="text-xs text-[#62756a] mt-0.5">
                                    Can edit existing content like posts, events, and profiles.
                                </p>
                            </div>
                        </label>
                    </div>
                    <DialogFooter className="gap-2 sm:gap-0">
                        <button
                            onClick={() => setOpen(false)}
                            className="px-4 py-2.5 text-sm font-medium text-[#62756a] bg-white border border-[#d8e3db] rounded-xl hover:bg-[#f8fbf9] transition-colors"
                        >
                            Cancel
                        </button>
                        <button
                            onClick={() => updateAdmin()}
                            disabled={loading}
                            className="px-4 py-2.5 text-sm font-medium text-white bg-[#00401C] rounded-xl hover:bg-[#095a41] transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                        >
                            {loading ? "Updating..." : "Update Role"}
                        </button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>

            {/* Delete Confirmation Dialog */}
            <Dialog open={deleteConfirmOpen} onOpenChange={(open) => {
                if (!deleteLoading) setDeleteConfirmOpen(open)
            }}>
                <DialogContent className="sm:max-w-md">
                    <DialogHeader>
                        <DialogTitle className="text-red-600">Remove Team Member</DialogTitle>
                        <DialogDescription>
                            {memberToDelete
                                ? `You are about to remove ${memberToDelete.firstName} ${memberToDelete.lastName} from the team. This action cannot be undone and they will lose all access to this organization.`
                                : "You are about to remove this team member."}
                        </DialogDescription>
                    </DialogHeader>
                    <div className="space-y-4 py-2">
                        <div>
                            <label className="block text-sm font-medium text-[#00401C] mb-1.5">
                                Reason for removal <span className="text-[#9ba8a0] font-normal">(optional)</span>
                            </label>
                            <select
                                value={deleteReason}
                                onChange={(e) => {
                                    setDeleteReason(e.target.value)
                                    if (e.target.value !== "Something else") setDeleteCustomReason("")
                                }}
                                className="w-full rounded-xl border border-[#d8e3db] bg-white px-3 py-2.5 text-sm text-[#00401C] focus:outline-none focus:ring-2 focus:ring-[#00401C]/20 focus:border-[#00401C] transition-all"
                            >
                                <option value="">Select a reason...</option>
                                {DELETE_REASONS.map((reason) => (
                                    <option key={reason} value={reason}>{reason}</option>
                                ))}
                            </select>
                        </div>
                        {deleteReason === "Something else" && (
                            <div>
                                <label className="block text-sm font-medium text-[#00401C] mb-1.5">
                                    Please specify
                                </label>
                                <textarea
                                    value={deleteCustomReason}
                                    onChange={(e) => setDeleteCustomReason(e.target.value)}
                                    placeholder="Describe the reason for removal..."
                                    rows={3}
                                    className="w-full rounded-xl border border-[#d8e3db] bg-white px-3 py-2.5 text-sm text-[#00401C] placeholder:text-[#9ba8a0] focus:outline-none focus:ring-2 focus:ring-[#00401C]/20 focus:border-[#00401C] transition-all resize-none"
                                />
                            </div>
                        )}
                    </div>
                    <DialogFooter className="gap-2 sm:gap-0">
                        <button
                            onClick={() => setDeleteConfirmOpen(false)}
                            disabled={deleteLoading}
                            className="px-4 py-2.5 text-sm font-medium text-[#62756a] bg-white border border-[#d8e3db] rounded-xl hover:bg-[#f8fbf9] transition-colors disabled:opacity-50"
                        >
                            Cancel
                        </button>
                        <button
                            onClick={handleConfirmDelete}
                            disabled={deleteLoading || (deleteReason === "Something else" && !deleteCustomReason.trim())}
                            className="px-4 py-2.5 text-sm font-medium text-white bg-red-600 rounded-xl hover:bg-red-700 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                        >
                            {deleteLoading ? "Removing..." : "Remove Member"}
                        </button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>

            <Reviews open={review} handelClick={() => setReview(false)} userId={userId} />

            <AccessSelectionModal
                open={showAccessModal}
                onClose={() => {
                    setShowAccessModal(false)
                    setSelectedUser(null)
                }}
                onSubmit={handleEditAccessSubmit}
                professionalName={selectedUser ? `${selectedUser.firstName} ${selectedUser.lastName}` : ""}
                loading={accessLoading}
                initialAccess={selectedUser?.access || []}
                isEditMode={true}
            />
        </>
    )
}

export default Manageadmin
