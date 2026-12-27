import React from 'react';
import { Phone, PhoneOff, Video } from 'lucide-react';
import { useWebRTCContext } from '@/context/WebRTCContext';

interface CallInitiatorProps {
  targetUserId: string;
  targetUserName: string;
  callInitiatorName: string;
  callInitiatorImage?: string;
}

export const CallInitiator: React.FC<CallInitiatorProps> = ({
  targetUserId,
  targetUserName,
  callInitiatorName,
  callInitiatorImage,
}) => {
  const { isCalling, currentCallType, startCall, endCall } = useWebRTCContext();

  const handleStartAudioCall = () => {
    startCall(targetUserId, targetUserName, callInitiatorName, 'audio', callInitiatorImage);
  };

  const handleStartVideoCall = () => {
    startCall(targetUserId, targetUserName, callInitiatorName, 'video', callInitiatorImage);
  };

  return (
    <div className="h-fit">
      {!isCalling && (
        <div className="flex items-center gap-2">
          <button
            onClick={handleStartAudioCall}
            disabled={!targetUserId || isCalling}
            className="inline-flex h-10 items-center justify-center gap-2 rounded-xl border border-[#b6dcc4] bg-[#ebf8ef] px-3 text-sm font-medium text-[#146c43] transition-all duration-200 hover:border-[#8fcaab] hover:bg-[#ddf2e5] disabled:cursor-not-allowed disabled:border-slate-200 disabled:bg-slate-100 disabled:text-slate-400"
            title={`Start audio call with ${targetUserName}`}
          >
            <Phone className="h-4 w-4" />
            <span className="hidden sm:inline">Audio</span>
          </button>

          <button
            onClick={handleStartVideoCall}
            disabled={!targetUserId || isCalling}
            className="inline-flex h-10 items-center justify-center gap-2 rounded-xl border border-[#bfd3f8] bg-[#ecf8f0] px-3 text-sm font-medium text-[#2454c5] transition-all duration-200 hover:border-[#9cbaf4] hover:bg-[#e2ecff] disabled:cursor-not-allowed disabled:border-slate-200 disabled:bg-slate-100 disabled:text-slate-400"
            title={`Start video call with ${targetUserName}`}
          >
            <Video className="h-4 w-4" />
            <span className="hidden sm:inline">Video</span>
          </button>
        </div>
      )}

      {isCalling && (
        <div className="flex items-center gap-3 rounded-xl border border-[#d8e3db] bg-[#f8fbf9] px-3 py-2">
          <div className="relative shrink-0">
            <div className="flex h-9 w-9 items-center justify-center rounded-full bg-gradient-to-br from-blue-400 to-blue-600 shadow-lg">
              {currentCallType === 'video' ? (
                <Video className="h-4 w-4 text-white" />
              ) : (
                <Phone className="h-4 w-4 text-white" />
              )}
            </div>
            <div className="absolute inset-0 rounded-full bg-blue-400 animate-ping opacity-20" />
            <div
              className="absolute inset-0 rounded-full bg-blue-400 animate-ping opacity-20"
              style={{ animationDelay: '0.5s' }}
            />
          </div>

          <span className="text-sm text-slate-600">
            {currentCallType === 'video' ? 'Video calling...' : 'Calling...'}
          </span>

          <button
            onClick={endCall}
            className="inline-flex h-10 items-center justify-center gap-2 rounded-xl bg-red-500 px-3 text-sm font-medium text-white transition-all duration-200 hover:bg-red-600"
          >
            <PhoneOff className="h-4 w-4" />
            <span className="hidden sm:inline">Cancel</span>
          </button>
        </div>
      )}
    </div>
  );
};
