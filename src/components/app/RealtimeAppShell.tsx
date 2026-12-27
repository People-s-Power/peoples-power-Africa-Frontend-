import React from "react"
import { useRecoilValue } from "recoil"
import { UserAtom } from "@/atoms/UserAtom"
import { useActiveProfile } from "@/hooks/use-active-profile"
import { WebRTCProvider, useWebRTCContext } from "@/context/WebRTCContext"
import { VoiceProvider } from "@/context/VoiceContext"
import { GlobalIncomingCallModal } from "@/components/calls/globalIncomingCallModal"
import { GlobalActiveCallUI } from "@/components/calls/globalActiveCallUI"
import { GlobalFloatingPhone } from "@/components/phone/GlobalFloatingPhone"
import { RingCentralAdapter, RingCentralScreenPop } from "@/components/crm/RingCentralWidget"

export default function RealtimeAppShell({ children }: { children: React.ReactNode }) {
  const user = useRecoilValue(UserAtom)
  const { activeProfile } = useActiveProfile()
  const orgId = activeProfile?.type === "org" ? String(activeProfile.id || "") : undefined
  const userId = orgId || (user?.id ? String(user.id) : undefined)
  const displayName = activeProfile?.type === "org"
    ? (activeProfile as any)?.name || "Organization"
    : `${(user as any)?.firstName || ""} ${(user as any)?.lastName || ""}`.trim() || "User"
  const avatar = activeProfile?.type === "org" ? (activeProfile as any)?.image : (user as any)?.image

  return (
    <WebRTCProvider userId={userId} orgId={orgId} displayName={displayName} avatarImage={avatar}>
      <VoiceProvider>
        {userId ? <CallOverlays userId={userId} displayName={displayName} avatar={avatar} /> : null}
        <GlobalFloatingPhone />
        <RingCentralAdapter />
        <RingCentralScreenPop />
        {children}
      </VoiceProvider>
    </WebRTCProvider>
  )
}

function CallOverlays({ userId, displayName, avatar }: { userId: string; displayName: string; avatar?: string }) {
  const call = useWebRTCContext()
  return (
    <>
      <GlobalIncomingCallModal incomingCall={call.incomingCall} acceptCall={call.acceptCall} rejectCall={call.rejectCall} />
      <GlobalActiveCallUI
        isCalling={call.isCalling}
        inCall={call.inCall}
        currentCallType={call.currentCallType}
        activeCallUserName={call.activeCallUserName}
        endCall={call.endCall}
        toggleVideo={call.toggleVideo}
        toggleAudio={call.toggleAudio}
        toggleScreenShare={call.toggleScreenShare}
        isVideoEnabled={call.isVideoEnabled}
        isAudioEnabled={call.isAudioEnabled}
        isScreenSharing={call.isScreenSharing}
        screenShareSupported={call.screenShareSupported}
        remoteParticipants={call.remoteParticipants}
        remoteAudio={call.remoteAudio}
        localVideo={call.localVideo}
        registerParticipantVideoRef={call.registerParticipantVideoRef}
        currentUserId={userId}
        inviterName={displayName}
        inviterImage={avatar}
      />
    </>
  )
}
