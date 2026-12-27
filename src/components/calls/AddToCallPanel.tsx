import React, { useEffect, useState } from "react"
import axios from "axios"
import { toast } from "sonner"
import { UserPlus, X, Search, Loader2, Check } from "lucide-react"
import { HTTP_URI } from "utils/constants"
import { useWebRTCContext } from "@/context/WebRTCContext"

interface FollowingUser {
  id: string;
  firstName?: string;
  lastName?: string;
  name?: string;
  image?: string;
}

interface AddToCallPanelProps {
  currentUserId: string;
  inviterName: string;
  inviterImage?: string;
  // Ids already on the call (or already invited this session), so they
  // don't show up as invitable again.
  excludeUserIds: string[];
}

const displayName = (user: FollowingUser) =>
  user.name || `${user.firstName || ""} ${user.lastName || ""}`.trim() || "Unknown";

export const AddToCallPanel: React.FC<AddToCallPanelProps> = ({
  currentUserId,
  inviterName,
  inviterImage,
  excludeUserIds,
}) => {
  const { inviteToCall } = useWebRTCContext();
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [following, setFollowing] = useState<FollowingUser[]>([]);
  const [search, setSearch] = useState("");
  const [invitingId, setInvitingId] = useState<string | null>(null);
  const [invitedIds, setInvitedIds] = useState<Set<string>>(new Set());

  useEffect(() => {
    if (!open || !currentUserId) return;

    let cancelled = false;
    setLoading(true);

    axios
      .get(`${HTTP_URI}/user/follow/following`, { params: { userId: currentUserId } })
      .then(({ data }) => {
        if (!cancelled) setFollowing(Array.isArray(data) ? data : []);
      })
      .catch((error) => {
        console.error("✗ Error fetching following list:", error);
        if (!cancelled) toast.error("Couldn't load your following list.");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [open, currentUserId]);

  const handleInvite = async (user: FollowingUser) => {
    setInvitingId(user.id);
    const result = await inviteToCall(
      user.id,
      displayName(user),
      inviterName,
      user.image,
      inviterImage
    );
    setInvitingId(null);

    if (result.ok) {
      setInvitedIds((prev) => new Set(prev).add(user.id));
      toast.success(`Ringing ${displayName(user)}…`);
    } else {
      toast.error(result.error || "Couldn't add them to the call.");
    }
  };

  const excludeSet = new Set(excludeUserIds);
  const visibleFollowing = following.filter((user) => {
    if (excludeSet.has(user.id) || invitedIds.has(user.id)) return false;
    if (!search.trim()) return true;
    return displayName(user).toLowerCase().includes(search.trim().toLowerCase());
  });

  return (
    <>
      <button
        onClick={() => setOpen(true)}
        className="w-14 h-14 rounded-full bg-gray-700 hover:bg-gray-600 flex items-center justify-center transition-all shadow-lg"
        title="Add to call"
      >
        <UserPlus className="w-6 h-6 text-white" color="white" />
      </button>

      {open && (
        <div className="fixed inset-0 z-[10000] flex items-end sm:items-center justify-center bg-black/60" onClick={() => setOpen(false)}>
          <div
            className="w-full sm:w-96 max-h-[70vh] bg-gray-900 rounded-t-2xl sm:rounded-2xl border border-white/10 shadow-2xl flex flex-col overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between px-4 py-3 border-b border-white/10">
              <h3 className="text-white font-semibold">Add to call</h3>
              <button onClick={() => setOpen(false)} className="text-white/60 hover:text-white">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="px-4 py-3 border-b border-white/10">
              <div className="relative">
                <Search className="w-4 h-4 text-white/40 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search people you follow"
                  className="w-full bg-white/5 text-white placeholder-white/40 text-sm rounded-lg pl-9 pr-3 py-2 outline-none focus:bg-white/10"
                />
              </div>
            </div>

            <div className="flex-1 overflow-y-auto">
              {loading && (
                <div className="flex items-center justify-center py-10 text-white/50">
                  <Loader2 className="w-5 h-5 animate-spin" />
                </div>
              )}

              {!loading && visibleFollowing.length === 0 && (
                <p className="text-center text-white/40 text-sm py-10 px-4">
                  {following.length === 0
                    ? "You're not following anyone yet."
                    : "No matches."}
                </p>
              )}

              {!loading &&
                visibleFollowing.map((user) => (
                  <div key={user.id} className="flex items-center gap-3 px-4 py-3 hover:bg-white/5">
                    <div className="w-10 h-10 rounded-full bg-gray-700 overflow-hidden shrink-0">
                      {user.image && (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={user.image} alt="" className="w-full h-full object-cover" />
                      )}
                    </div>
                    <span className="flex-1 text-white text-sm truncate">{displayName(user)}</span>
                    <button
                      onClick={() => handleInvite(user)}
                      disabled={invitingId === user.id}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-amber-500 hover:bg-amber-600 disabled:opacity-60 px-3 py-1.5 text-xs font-medium text-white"
                    >
                      {invitingId === user.id ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <UserPlus className="w-3.5 h-3.5" />}
                      Add
                    </button>
                  </div>
                ))}

              {!loading &&
                Array.from(invitedIds).length > 0 &&
                following
                  .filter((u) => invitedIds.has(u.id))
                  .map((user) => (
                    <div key={user.id} className="flex items-center gap-3 px-4 py-3 opacity-50">
                      <div className="w-10 h-10 rounded-full bg-gray-700 overflow-hidden shrink-0">
                        {user.image && (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img src={user.image} alt="" className="w-full h-full object-cover" />
                        )}
                      </div>
                      <span className="flex-1 text-white text-sm truncate">{displayName(user)}</span>
                      <span className="inline-flex items-center gap-1 text-xs text-white/50">
                        <Check className="w-3.5 h-3.5" /> Ringing
                      </span>
                    </div>
                  ))}
            </div>
          </div>
        </div>
      )}
    </>
  );
};
