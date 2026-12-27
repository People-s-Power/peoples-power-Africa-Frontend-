import React from "react"
import { toast } from "sonner"
import { Phone, PhoneOff, Video, VideoOff, Mic, MicOff, ScreenShare, ScreenShareOff } from "lucide-react"
import type { ScreenShareResult, RemoteParticipantInfo } from "@/hooks/useWebRTC"
import { AddToCallPanel } from "./AddToCallPanel"

interface GlobalActiveCallUIProps {
  isCalling: boolean;
  inCall: boolean;
  currentCallType: 'audio' | 'video';
  activeCallUserName: string;
  endCall: () => void;
  toggleVideo: () => Promise<boolean> | boolean;
  toggleAudio: () => boolean;
  toggleScreenShare: () => Promise<ScreenShareResult>;
  isVideoEnabled: boolean;
  isAudioEnabled: boolean;
  isScreenSharing: boolean;
  screenShareSupported: boolean;
  remoteParticipants: RemoteParticipantInfo[];
  remoteAudio: React.RefObject<HTMLDivElement | null>;
  localVideo: React.RefObject<HTMLDivElement | null>;
  registerParticipantVideoRef: (participantId: string, kind: 'video' | 'screen') => (el: HTMLDivElement | null) => void;
  // Needed for the "add to call" picker.
  currentUserId?: string;
  inviterName?: string;
  inviterImage?: string;
}

// A tile that Twilio directly manages the video content of. It must never
// have React children mixed into the same node as attached video, or
// re-renders can crash trying to remove DOM nodes Twilio already ripped out
// (see the note further down for the full explanation).
const ParticipantVideoTile: React.FC<{
  participant: RemoteParticipantInfo;
  videoRef: (el: HTMLDivElement | null) => void;
  className?: string;
}> = ({ participant, videoRef, className }) => (
  <div className={`relative bg-gray-900 rounded-lg overflow-hidden ${className || ""}`}>
    <div ref={videoRef} className="w-full h-full" style={{ overflow: "hidden" }} />
    {!participant.hasVideo && (
      <div className="absolute inset-0 flex items-center justify-center bg-gray-800 pointer-events-none">
        <div className="text-center">
          <div className="w-16 h-16 rounded-full bg-gray-700 flex items-center justify-center mx-auto mb-2">
            <span className="text-2xl text-white">{participant.name.charAt(0).toUpperCase() || "?"}</span>
          </div>
        </div>
      </div>
    )}
    <div className="absolute bottom-2 left-2 bg-black/50 backdrop-blur-sm px-2 py-0.5 rounded text-white text-xs">
      {participant.name}
    </div>
  </div>
);

// Number of grid columns for N remote tiles, roughly Zoom-style (as square
// as possible, favoring slightly wider than tall).
const gridColumns = (count: number) => {
  if (count <= 1) return 1;
  if (count <= 4) return 2;
  if (count <= 9) return 3;
  return 4;
};

export const GlobalActiveCallUI: React.FC<GlobalActiveCallUIProps> = ({
  isCalling,
  inCall,
  currentCallType,
  activeCallUserName,
  endCall,
  toggleVideo,
  toggleAudio,
  toggleScreenShare,
  isVideoEnabled,
  isAudioEnabled,
  isScreenSharing,
  screenShareSupported,
  remoteParticipants,
  remoteAudio,
  localVideo,
  registerParticipantVideoRef,
  currentUserId,
  inviterName,
  inviterImage,
}) => {
  if (!inCall && !isCalling) return null;

  if (isCalling && !inCall) {
    return (
      <>
        <div ref={remoteAudio} style={{ display: 'none' }} />

        <div className="fixed bottom-0 left-0 right-0 bg-gradient-to-t from-black to-black/90 backdrop-blur-lg p-6 z-[9998] shadow-2xl">
          <div className="max-w-4xl mx-auto flex items-center justify-between">
            <div className="flex items-center gap-4">
              <div className="relative">
                <div className="w-12 h-12 rounded-full bg-gradient-to-br from-amber-400 to-amber-600 flex items-center justify-center shadow-lg">
                  {currentCallType === "video" ? (
                    <Video className="w-5 h-5 text-white" />
                  ) : (
                    <Phone className="w-5 h-5 text-white" />
                  )}
                </div>
                <div className="absolute inset-0 rounded-full bg-amber-400 animate-pulse opacity-30" />
              </div>
              <div>
                <p className="text-white font-semibold text-lg">{activeCallUserName || "Unknown"}</p>
                <p className="text-amber-200 text-sm">Calling…</p>
              </div>
            </div>

            <div className="flex items-center gap-4">
              <button
                onClick={endCall}
                className="w-14 h-14 rounded-full bg-red-500 hover:bg-red-600 flex items-center justify-center shadow-lg transition-all hover:scale-105"
                title="Cancel Call"
              >
                <PhoneOff className="w-6 h-6 text-white" />
              </button>
            </div>
          </div>
        </div>
      </>
    )
  }

  const handleToggleVideo = async () => {
    await toggleVideo();
  };

  const handleToggleAudio = () => {
    toggleAudio();
  };

  const handleToggleScreenShare = async () => {
    const result = await toggleScreenShare();
    if (!result.ok) {
      switch (result.reason) {
        case 'unsupported':
          toast.error("Screen sharing isn't supported on this browser/device.");
          break;
        case 'denied':
          // User cancelled the picker or denied permission — no toast needed.
          break;
        case 'wrong-call-type':
          toast.error("Screen sharing is only available on video calls.");
          break;
        case 'not-in-call':
          break;
        default:
          toast.error("Couldn't start screen sharing. Please try again.");
      }
    }
  };

  // Audio call UI
  if (currentCallType === "audio") {
    return (
      <>
        {/* Remote audio container - Twilio will attach audio tracks here */}
        <div ref={remoteAudio} style={{ display: 'none' }} />

        <div className="fixed bottom-0 left-0 right-0 bg-gradient-to-t from-black to-black/90 backdrop-blur-lg p-6 z-[9998] shadow-2xl">
          <div className="max-w-4xl mx-auto flex items-center justify-between">
            {/* User Info */}
            <div className="flex items-center gap-4">
              <div className="relative">
                <div className="w-12 h-12 rounded-full bg-gradient-to-br from-emerald-400 to-emerald-600 flex items-center justify-center shadow-lg">
                  <Phone className="w-5 h-5 text-white" />
                </div>
                <div className="absolute inset-0 rounded-full bg-emerald-400 animate-pulse opacity-30" />
              </div>
              <div>
                <p className="text-white font-semibold text-lg">
                  {remoteParticipants.length > 1
                    ? `${activeCallUserName || "Unknown"} + ${remoteParticipants.length - 1} more`
                    : (activeCallUserName || "Unknown")}
                </p>
                <p className="text-emerald-300 text-sm">Audio Call in Progress</p>
              </div>
            </div>

            {/* Call Controls */}
            <div className="flex items-center gap-4">
              {/* Mute Button */}
              <button
                onClick={handleToggleAudio}
                className={`w-12 h-12 rounded-full flex items-center justify-center transition-all ${
                  isAudioEnabled ? "bg-white/20 hover:bg-white/30" : "bg-red-500 hover:bg-red-600"
                }`}
                title={isAudioEnabled ? "Mute" : "Unmute"}
              >
                {isAudioEnabled ? <Mic className="w-5 h-5 text-white" color="white" /> : <MicOff className="w-5 h-5 text-white" color="white"/>}
              </button>

              {/* End Call Button */}
              <button
                onClick={endCall}
                className="w-14 h-14 rounded-full bg-red-500 hover:bg-red-600 flex items-center justify-center shadow-lg transition-all hover:scale-105"
                title="End Call"
              >
                <PhoneOff className="w-6 h-6 text-white" />
              </button>
            </div>
          </div>
        </div>
      </>
    )
  }

  const presenter = remoteParticipants.find((p) => p.isScreenSharing);
  const totalPeople = remoteParticipants.length + 1;

  // Video call UI
  return (
    <>
      {/* Remote audio container - Twilio will attach audio tracks here */}
      <div ref={remoteAudio} style={{ display: 'none' }} />

      <div className="fixed inset-0 bg-black z-[9998] flex flex-col overflow-hidden">
        {/* Video Container */}
        <div className="flex-1 min-h-0 relative flex flex-col p-2 gap-2 overflow-hidden">
          {/*
            IMPORTANT: every container below that gets a `registerParticipantVideoRef`
            or the `localVideo` ref is a mount point Twilio's SDK directly
            appends/removes <video> elements into (bypassing React). These
            must NEVER contain React-rendered children — mixing the two
            causes React to try to remove DOM nodes Twilio already ripped
            out, which throws and crashes the whole overlay. Placeholder UI
            (ParticipantVideoTile's "no video yet" avatar) is always an
            absolutely positioned SIBLING, gated by our own state
            (participant.hasVideo), never a child of the ref'd container.
          */}

          {/*
            Deliberately ONE persistent structure below — never a ternary
            that swaps between structurally different subtrees based on
            participant count or presenter state. That branching was the
            actual cause of a previous bug: switching from a "single
            full-stage" JSX block to a "grid" JSX block (or back) made React
            unmount the old container and mount a brand new empty one for an
            ALREADY-CONNECTED participant. Twilio only re-attaches a track
            on trackSubscribed — since that participant's track was already
            subscribed and playing, nothing re-attached it to the new
            container, so their video went permanently blank. Below, the
            camera-tile grid and the presenter's screen stage are each a
            single, stable element for the lifetime of the call; only their
            CSS (columns, size, visibility) changes as people join/leave or
            start/stop presenting — their child tiles are added/removed
            individually via React's normal key-based reconciliation, which
            never touches unrelated already-mounted tiles.
          */}

          {/* Presenter's screen stage — always the same element/position;
              hidden via CSS (not removed from the tree) when nobody's presenting. */}
          <div
            className="relative bg-black rounded-lg overflow-hidden"
            style={{ display: presenter ? 'flex' : 'none', flex: presenter ? 1 : 0, minHeight: 0 }}
          >
            {presenter && (
              <>
                <div
                  ref={registerParticipantVideoRef(presenter.id, 'screen')}
                  className="w-full h-full"
                  style={{ overflow: 'hidden' }}
                />
                <div className="absolute top-3 left-3 bg-black/50 backdrop-blur-sm px-3 py-1.5 rounded-lg z-10">
                  <p className="text-white text-sm font-medium">{presenter.name} is presenting</p>
                </div>
              </>
            )}
          </div>

          {/* Camera tiles — same map/keys regardless of count or presenter
              state; only the wrapper's layout (grid vs horizontal strip) and
              each tile's size change via CSS. */}
          <div
            className={presenter ? "flex gap-2 overflow-x-auto pb-1 shrink-0" : "flex-1 min-h-0 grid gap-2"}
            style={
              presenter
                ? { height: '110px' }
                : {
                    gridTemplateColumns: `repeat(${gridColumns(remoteParticipants.length || 1)}, 1fr)`,
                    gridAutoRows: '1fr',
                  }
            }
          >
            {remoteParticipants.length === 0 && (
              <div className="relative rounded-lg overflow-hidden bg-gray-800 flex items-center justify-center">
                <div className="text-center">
                  <div className="w-24 h-24 rounded-full bg-gray-700 flex items-center justify-center mx-auto mb-4">
                    <span className="text-4xl text-white">{activeCallUserName?.charAt(0)?.toUpperCase() || "?"}</span>
                  </div>
                  <p className="text-white text-lg">{activeCallUserName || "Connecting..."}</p>
                </div>
              </div>
            )}

            {remoteParticipants.map((p) => (
              <ParticipantVideoTile
                key={p.id}
                participant={p}
                videoRef={registerParticipantVideoRef(p.id, 'video')}
                className={presenter ? "shrink-0 w-40 h-full" : "h-full w-full"}
              />
            ))}
          </div>

          {/* Local video container (picture-in-picture) - Twilio will attach local video here */}
          <div className="absolute top-4 right-4 w-48 h-36 bg-gray-800 rounded-lg overflow-hidden shadow-2xl border-2 border-white/20 z-10">
            <div
              ref={localVideo}
              className="w-full h-full relative"
              style={{
                transform: "scaleX(-1)", // Mirror local video
                overflow: 'hidden'
              }}
            />
            {/* Local camera placeholder — sibling overlay, not a child of localVideo */}
            {!isVideoEnabled && (
              <div className="absolute inset-0 flex items-center justify-center bg-gray-700 pointer-events-none">
                <Video className="w-8 h-8 text-white/50" />
              </div>
            )}
          </div>

          {/* Header: name (1:1) or people count (group) */}
          <div className="absolute top-4 left-4 bg-black/50 backdrop-blur-sm px-4 py-2 rounded-lg z-10">
            <p className="text-white font-medium">
              {totalPeople > 2 ? `${totalPeople} people` : (activeCallUserName || "Unknown")}
            </p>
          </div>

          {/* Local "you're sharing" indicator */}
          {isScreenSharing && (
            <div className="absolute bottom-28 left-4 bg-amber-500/90 backdrop-blur-sm px-4 py-2 rounded-lg z-10 flex items-center gap-2">
              <ScreenShare className="w-4 h-4 text-white" />
              <span className="text-white text-sm font-medium">You're sharing your screen</span>
            </div>
          )}
        </div>

        {/* Call controls bar */}
        <div className="bg-gradient-to-t from-black to-transparent p-6 shrink-0">
          <div className="flex items-center justify-center gap-6">
            {/* Mute Audio Button */}
            <button
              onClick={handleToggleAudio}
              className={`w-14 h-14 rounded-full flex items-center justify-center transition-all shadow-lg ${
                isAudioEnabled ? "bg-gray-700 hover:bg-gray-600" : "bg-red-500 hover:bg-red-600"
              }`}
              title={isAudioEnabled ? "Mute" : "Unmute"}
            >
              {isAudioEnabled ? <Mic className="w-6 h-6 text-white" color="white" /> : <MicOff className="w-6 h-6 text-white" color="white" />}
            </button>

            {/* Toggle Screen Share Button — hidden entirely where getDisplayMedia isn't supported (most mobile browsers) */}
            {screenShareSupported && (
              <button
                onClick={handleToggleScreenShare}
                className={`w-14 h-14 rounded-full flex items-center justify-center transition-all shadow-lg ${
                  isScreenSharing ? "bg-amber-500 hover:bg-amber-600" : "bg-gray-700 hover:bg-gray-600"
                }`}
                title={isScreenSharing ? "Stop Sharing" : "Share Screen"}
              >
                {isScreenSharing ? <ScreenShareOff className="w-6 h-6 text-white" color="white" /> : <ScreenShare className="w-6 h-6 text-white" color="white" />}
              </button>
            )}

            {/* Add to call — opens the follow/following picker */}
            {currentUserId && (
              <AddToCallPanel
                currentUserId={currentUserId}
                inviterName={inviterName || "Someone"}
                inviterImage={inviterImage}
                excludeUserIds={[currentUserId, ...remoteParticipants.map((p) => p.id)]}
              />
            )}

            {/* End Call Button */}
            <button
              onClick={endCall}
              className="w-16 h-16 rounded-full bg-red-500 hover:bg-red-600 flex items-center justify-center shadow-lg transition-all hover:scale-110"
              title="End Call"
            >
              <PhoneOff className="w-7 h-7 text-white" />
            </button>

            {/* Toggle Video Button */}
            <button
              onClick={handleToggleVideo}
              className={`w-14 h-14 rounded-full flex items-center justify-center transition-all shadow-lg ${
                isVideoEnabled ? "bg-gray-700 hover:bg-gray-600" : "bg-red-500 hover:bg-red-600"
              }`}
              title={isVideoEnabled ? "Turn Off Camera" : "Turn On Camera"}
            >
              {isVideoEnabled ? <Video className="w-6 h-6 text-white" color="white" /> : <VideoOff className="w-6 h-6 text-white" color="white" />}
            </button>
          </div>
        </div>
      </div>
    </>
  )
}
