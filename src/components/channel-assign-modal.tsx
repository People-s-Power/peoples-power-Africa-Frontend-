import React, { useState } from "react";
import { Share2, Building2, CheckCircle2, Loader2, Info } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { useApiQuery, useApiMutation } from "@/hooks/backend-api-query";
import { toast } from "sonner";
import { useRecoilValue } from "recoil";
import { UserAtom } from "@/atoms/UserAtom";

interface Organization {
  _id: string;
  name: string;
  image: string;
}

interface ChannelAssignmentModalProps {
  channelType: "email" | "whatsapp";
  trigger?: React.ReactNode;
}

export function ChannelAssignmentModal({ channelType, trigger }: ChannelAssignmentModalProps) {
  const [selectedOrg, setSelectedOrg] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  
  // Get user from Recoil
  const user = useRecoilValue(UserAtom);

  // 1. Fetch organizations with userId as a query parameter
  // Added user?.id to the query key so it refetches if the user logs out/in
  const { data: orgs, isLoading: loadingOrgs } = useApiQuery<Organization[]>(
    ["assignable-orgs", user?.id], 
    `/organization/assignable?userId=${user?.id}`,
    { enabled: open && !!user?.id }
  );

  // 2. Mutation to link the channel
  const { mutate: assignChannel, isPending: isAssigning } = useApiMutation(
    "POST",
    `/organization/assign-channels?userId=${user?.id}`,
    {
      onSuccess: () => {
        toast.success(`Access granted! Your ${channelType} is now linked to the organization.`);
        setOpen(false);
      },
      onError: (error: Error) => {
        toast.error(error.message || "Failed to assign channel");
      }
    }
  );

  const handleConfirm = () => {
    if (!selectedOrg || !user?.id) return;

    assignChannel({
      orgId: selectedOrg,
      userId: user._id, // Adding userId to payload as well for the backend check
      channels: {
        [channelType]: true 
      }
    });
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        {trigger || (
          <Button variant="outline" size="sm" className="gap-2 border-orange-200 hover:bg-orange-50 text-black">
            <Share2 className="w-4 h-4" />
            Grant {channelType === 'email' ? 'Email' : 'WhatsApp'} Access
          </Button>
        )}
      </DialogTrigger>
      
      <DialogContent className="sm:max-w-[425px]">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Building2 className="w-5 h-5 text-orange-500" />
            Assign to Organization
          </DialogTitle>
          <DialogDescription>
            Choose an organization to link your personal {channelType} credentials. 
            This allows team members to handle {channelType} communications on your behalf.
          </DialogDescription>
        </DialogHeader>

        <div className="grid gap-4 py-4">
          {!user?.id ? (
            <div className="text-center py-4 text-red-500 text-sm">
              User session not found. Please log in again.
            </div>
          ) : loadingOrgs ? (
            <div className="flex justify-center py-8">
              <Loader2 className="w-8 h-8 animate-spin text-orange-500" />
            </div>
          ) : orgs && orgs.length > 0 ? (
            <div className="max-h-[300px] overflow-y-auto space-y-2 pr-2 custom-scrollbar">
              {orgs.map((org) => (
                <div
                  key={org._id}
                  onClick={() => setSelectedOrg(org._id)}
                  className={`flex items-center gap-3 p-3 rounded-xl border-2 cursor-pointer transition-all ${
                    selectedOrg === org._id 
                      ? "border-orange-500 bg-orange-50 shadow-sm" 
                      : "hover:bg-slate-50 border-transparent bg-slate-50/50"
                  }`}
                >
                  <img src={org.image} alt={org.name} className="w-10 h-10 rounded-full object-cover border-2 border-white shadow-sm" />
                  <span className="font-semibold text-slate-700 flex-1 truncate">{org.name}</span>
                  {selectedOrg === org._id && <CheckCircle2 className="w-5 h-5 text-orange-600 fill-orange-100" />}
                </div>
              ))}
            </div>
          ) : (
            <div className="text-center py-8 bg-slate-50 rounded-xl border border-dashed">
              <p className="text-sm text-slate-500">No organizations found where you have management rights.</p>
            </div>
          )}
        </div>

        <div className="bg-amber-50 border border-amber-100 p-3 rounded-lg flex gap-2 text-[11px] text-amber-800 mb-2">
          <Info className="w-4 h-4 shrink-0 text-amber-600" />
          <p>
            <strong>Note:</strong> By clicking confirm, you are sharing your personal API grants with the selected organization.
          </p>
        </div>

        <div className="flex justify-end gap-3">
          <Button variant="ghost" onClick={() => setOpen(false)} className="text-slate-500">Cancel</Button>
          <Button 
            onClick={handleConfirm} 
            disabled={!selectedOrg || isAssigning || !user?.id}
            className="bg-orange-500 hover:bg-orange-600 text-white px-6 rounded-lg shadow-orange-200 shadow-lg transition-all active:scale-95"
          >
            {isAssigning ? <Loader2 className="w-4 h-4 animate-spin mr-2" /> : "Confirm Access"}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}